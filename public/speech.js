// Qwen's public Gradio API. No API credentials or microphone audio are sent.
const origin = "https://qwen-qwen3-tts.hf.space";
const api = origin + "/gradio_api";
class QuotaError extends Error {}

async function readQueue(response, eventId) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    for (;;) {
      const {value,done} = await reader.read();
      pending += decoder.decode(value,{stream:!done});
      const lines = pending.split("\n");
      pending = done ? "" : lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const event = JSON.parse(line.slice(5));
        if (event.event_id !== eventId || event.msg !== "process_completed") continue;
        const output = event.output;
        if (/quota|GPU time limit/i.test([event.title,output?.error,output?.data?.[1]].join(" "))) {
          throw new QuotaError();
        }
        if (!event.success || !output?.data?.[0]?.url) throw new Error("Synthesis failed");
        return output.data[0];
      }
      if (done) throw new Error("Missing result");
    }
  } finally { await reader.cancel().catch(()=>{}); }
}

export async function qwenVoice(text, signal, fetcher = fetch) {
  async function request(url, options={}) {
    const r = await fetcher(url,{...options,signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
    if (r.status === 429) throw new QuotaError();
    if (!r.ok) throw new Error("TTS unavailable");
    return r;
  }
  // The simplified /call endpoint drops quota errors and returns only "null".
  const config = await (await request(origin + "/config")).json();
  const fn = config.dependencies.find(d=>d.api_name==="generate_custom_voice");
  if (!Number.isInteger(fn?.id)) throw new Error("Unsupported Qwen configuration");
  const session_hash = crypto.randomUUID().replaceAll("-","");
  const job = await request(api + "/queue/join",{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({session_hash,fn_index:fn.id,
      data:[text,"Korean","Sohee","자연스럽고 다정한 말투로 또렷하게 말해 주세요.","1.7B"]})
  });
  const {event_id} = await job.json();
  if (!event_id) throw new Error("Invalid TTS job");
  const stream = await request(api+"/queue/data?session_hash="+session_hash);
  const file = await readQueue(stream,event_id);
  const url = new URL(file?.url);
  if (url.origin !== origin || !url.pathname.startsWith("/gradio_api/file=")) throw new Error("Invalid TTS file");
  const response = await request(url.href);
  if (Number(response.headers.get("content-length")) > 10000000) throw new Error("Audio too large");
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 10000000 || bytes.byteLength < 44) throw new Error("Invalid TTS audio");
  return bytes;
}

function systemVoice(text, signal) {
  return new Promise((resolve,reject) => {
    const synth = window.speechSynthesis;
    if (!synth) return reject(new Error("No device voice"));
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "ko-KR";
    const voice = synth.getVoices().find(v => /^ko\b/i.test(v.lang));
    if (voice) speech.voice = voice;
    const cancel = () => { synth.cancel(); done(); };
    const timeout = setTimeout(cancel,90000);
    function done(error) {
      clearTimeout(timeout);
      signal.removeEventListener("abort",cancel);
      if (error) reject(error);
      else resolve();
    }
    signal.addEventListener("abort",cancel,{once:true});
    speech.onend = () => done();
    speech.onerror = () => done(new Error("Device voice failed"));
    synth.speak(speech);
  });
}

function play(context, buffer, signal) {
  return new Promise((resolve,reject) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const cancel = () => { source.stop(); finish(); };
    function finish(error) {
      source.disconnect();
      signal.removeEventListener("abort",cancel);
      source.onended = null;
      if (error) reject(error);
      else resolve();
    }
    signal.addEventListener("abort",cancel,{once:true});
    source.onended = () => finish();
    try { source.start(); } catch (err) { finish(err); }
  });
}

export function voiceReader(notice, report = ()=>{}) {
  let context, current, blockedUntil = 0;
  const cache = new Map();
  function prepare() {
    if (!window.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state !== "running") context.resume().catch(()=>{});
    } catch { /* The system voice is still available. */ }
  }
  function stop() {
    const job = current;
    current = null;
    job?.abort();
  }
  async function speak(text, retry = false) {
    stop();
    prepare();
    const job = current = new AbortController();
    const {signal} = job;
    try {
      if (!context) throw new Error("Audio unavailable");
      if (context.state !== "running") {
        await Promise.race([context.resume(), new Promise(resolve=>setTimeout(resolve,1000))]);
      }
      if (signal.aborted) return;
      if (context.state !== "running") throw new Error("Audio suspended");
      let buffer = cache.get(text);
      if (!buffer) {
        if (!retry && Date.now()<blockedUntil) throw new QuotaError();
        notice("Qwen3-TTS로 음성을 만들고 있어요…");
        const bytes = await qwenVoice(text,AbortSignal.any([signal,AbortSignal.timeout(45000)]));
        buffer = await context.decodeAudioData(bytes);
        if (signal.aborted) return;
        blockedUntil = 0;
        if (cache.size >= 5) cache.delete(cache.keys().next().value);
        cache.set(text,buffer);
      }
      if (context.state !== "running") throw new Error("Audio suspended");
      report("");
      notice("Qwen3-TTS · 소희가 읽고 있어요");
      await play(context,buffer,signal);
    } catch (err) {
      if (signal.aborted) return;
      if (err instanceof QuotaError && Date.now()>=blockedUntil) blockedUntil = Date.now()+5*60000;
      const reason = err instanceof QuotaError ? "Qwen 무료 사용 한도 도달" :
        err.name === "TimeoutError" ? "Qwen 응답 지연" :
        err.message === "Audio suspended" ? "브라우저에서 재생 차단" : "Qwen 음성 생성 또는 재생 실패";
      report(reason);
      notice("기기 음성으로 읽고 있어요.");
      try { await systemVoice(text, signal); }
      catch {
        if (current === job) {
          current = null;
          notice("음성을 재생할 수 없어요. ‘다시 듣기’를 눌러 주세요.",true);
        }
      }
    } finally {
      if (current === job) { current = null; notice(); }
    }
  }
  return {prepare, speak, stop, clear(){stop(); cache.clear(); report("");}, get active(){return !!current;}};
}
