import { wav16k } from "./wav.js";

export async function post(path, body, type, signal = AbortSignal.timeout(60000)) {
  const res = await fetch("/api/" + path, {
    method: "POST", headers: { "Content-Type": type }, body, signal
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "서비스에 연결하지 못했어요.");
  return data;
}

export function userError(err) {
  if (err.name === "NotAllowedError") return "브라우저 설정에서 마이크 접근을 허용해 주세요.";
  if (err.name === "NotFoundError") return "사용할 수 있는 마이크를 찾지 못했어요.";
  if (err.name === "NotReadableError") return "다른 앱이 마이크를 사용하고 있는지 확인해 주세요.";
  if (err.name === "EncodingError") return "녹음을 읽지 못했어요. 다시 말씀해 주세요.";
  if (err.name === "TimeoutError") return "응답이 늦어지고 있어요. 다시 시도해 주세요.";
  if (err instanceof TypeError) return "인터넷 연결을 확인하고 다시 시도해 주세요.";
  return err.message;
}

async function transcribe(samples, rate, signal) {
  const context = new OfflineAudioContext(1, Math.ceil(samples.length * 16000 / rate), 16000);
  const source = context.createBufferSource();
  source.buffer = context.createBuffer(1,samples.length,rate);
  source.buffer.copyToChannel(samples,0);
  source.connect(context.destination);
  source.start();
  const pcm = (await context.startRendering()).getChannelData(0);
  signal.throwIfAborted();
  const { text } = await post("transcribe", wav16k(pcm), "audio/wav", signal);
  return text;
}

export function listeningLabel({speaking,seconds,quiet}) {
  if (!speaking) return "말씀해 주세요 · 3초 무음 후 전송 · 빨간 버튼으로 종료";
  if (quiet) return "잠시 멈췄어요 · " + (3-quiet) + "초 뒤 전송";
  return "듣고 있어요 · " + seconds + "초 남음";
}

// A tap on this device starts the session. A remote acknowledgement can only
// finish a pending turn and cannot open a microphone by itself.
export function microphone({ state, tick, question, error }) {
  let active;
  function cancel() {
    const job = active;
    if (!job) return;
    active = null;
    clearTimeout(job.timer);
    job.abort.abort();
    job.stream?.getTracks().forEach(track => track.stop());
    job.node?.port.close();
    job.node?.disconnect();
    job.context?.close().catch(()=>{});
    state("idle");
  }
  function fail(job, err) {
    if (job !== active) return;
    cancel();
    error(userError(err), err.name);
  }
  function listen(job) {
    if (job !== active) return;
    if (document.hidden) return cancel();
    job.track.enabled = true;
    job.node.port.postMessage("listen");
    job.timer = setTimeout(() => fail(job,new Error("마이크 입력이 없어 대화를 종료했어요.")),65000);
    state("listening");
  }
  async function receive(job,data) {
    if (job !== active) return;
    if (data.type === "tick") return tick(data);
    if (data.type === "timeout") return fail(job,new Error("30초간 말소리가 없어 마이크를 껐어요."));
    clearTimeout(job.timer);
    job.track.enabled = false;
    state("transcribing");
    const {signal} = job.abort;
    try {
      job.timer = setTimeout(() => fail(job,new DOMException("Timeout","TimeoutError")),60000);
      const text = await transcribe(data.samples,job.context.sampleRate,signal);
      clearTimeout(job.timer);
      if (job !== active) return;
      state("waiting");
      const ok = await question(text,signal);
      if (job !== active) return;
      if (!ok) return cancel();
      // Let the last of the answer leave the speakers before listening again.
      job.timer = setTimeout(()=>listen(job),350);
    } catch (err) { fail(job,err); }
  }
  async function toggle() {
    if (active) return cancel();
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.OfflineAudioContext) {
      return error("최신 Safari 또는 Chrome에서 마이크를 사용해 주세요.", "Unsupported");
    }
    const job = active = {abort:new AbortController()};
    state("permission");
    try {
      const context = job.context = new AudioContext();
      await context.resume();
      if (job !== active) return;
      job.stream = await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1, echoCancellation:true, noiseSuppression:false, autoGainControl:true}
      });
      if (job !== active) return job.stream.getTracks().forEach(track=>track.stop());
      job.track = job.stream.getAudioTracks()[0];
      job.track.onended = () => fail(job,new Error("마이크 연결이 종료됐어요."));
      await context.audioWorklet.addModule("/voice-worklet.js");
      if (job !== active) return;
      const node = job.node = new AudioWorkletNode(context,"breeze-voice",{
        channelCount:1,channelCountMode:"explicit",outputChannelCount:[1]
      });
      node.onprocessorerror = () => fail(job,new Error("음성 감지에 실패했어요. 마이크를 다시 켜 주세요."));
      node.port.onmessage = ({data})=>receive(job,data);
      context.createMediaStreamSource(job.stream).connect(node);
      node.connect(context.destination);
      listen(job);
    } catch (err) { fail(job,err); }
  }
  return {toggle,cancel};
}
