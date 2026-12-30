// Qwen's public Gradio API. No API credentials or microphone audio are sent.
const origin = "https://qwen-qwen3-tts.hf.space";
const endpoint = origin + "/gradio_api/call/generate_custom_voice";

export async function qwenVoice(text, signal, fetcher = fetch) {
  async function request(url, options={}) {
    const r = await fetcher(url,{...options,signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
    if (!r.ok) throw new Error("TTS unavailable");
    return r;
  }
  const job = await request(endpoint,{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({data:[text,"Korean","Sohee","자연스럽고 다정한 말투로 또렷하게 말해 주세요.","1.7B"]})
  });
  const {event_id} = await job.json();
  if (!/^[\da-f-]{16,64}$/i.test(event_id)) throw new Error("Invalid TTS job");
  const stream = await request(endpoint + "/" + event_id);
  const complete = (await stream.text()).match(/^event: *complete\r?\ndata: *(.+)$/m);
  if (!complete) throw new Error("No TTS result");
  const [file] = JSON.parse(complete[1]);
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

export function voiceReader(notice) {
  let context, current, last;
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
  async function speak(text) {
    stop();
    prepare();
    const job = current = new AbortController();
    const {signal} = job;
    try {
      if (!context || context.state !== "running") throw new Error("Audio suspended");
      if (last?.text !== text) {
        notice("Qwen3-TTS로 음성을 만들고 있어요…");
        const bytes = await qwenVoice(text,AbortSignal.any([signal,AbortSignal.timeout(25000)]));
        const buffer = await context.decodeAudioData(bytes);
        if (signal.aborted) return;
        last = {text,buffer};
      }
      if (context.state !== "running") throw new Error("Audio suspended");
      notice("Qwen3-TTS · 소희가 읽고 있어요");
      await play(context,last.buffer,signal);
    } catch {
      if (signal.aborted) return;
      notice("Qwen 음성을 사용할 수 없어 기기 음성으로 읽어요.");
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
  return {prepare, speak, stop, clear(){stop(); last = null;}, get active(){return !!current;}};
}
