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

async function transcribe(blob, signal) {
  if (!blob.size) throw new Error("녹음된 소리가 없어요.");
  const context = new OfflineAudioContext(1, 1, 16000);
  const decoded = await context.decodeAudioData(await blob.arrayBuffer());
  const samples = decoded.getChannelData(0);
  if (samples.length < 3200) throw new Error("조금 더 길게 말씀해 주세요.");
  const { text } = await post("transcribe", wav16k(samples), "audio/wav", signal);
  return text;
}

// Both pages use the browser's native recording format (including MP4 on Safari).
// The only way to start capture is a local tap. A disconnected peer cannot resume it.
export function microphone({ state, tick, question, error }) {
  let active;
  function release(job) {
    clearInterval(job.timer);
    job.stream?.getTracks().forEach(track => track.stop());
  }
  function cancel() {
    if (!active) return;
    const job = active;
    active = null;
    job.abort.abort();
    release(job);
    state("idle");
  }
  function fail(job, err) {
    if (job !== active) return;
    cancel();
    error(userError(err), err.name);
  }
  async function toggle() {
    if (active) {
      if (active.recorder?.state === "recording") active.recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.OfflineAudioContext) {
      return error("이 브라우저에서는 녹음할 수 없어요. Safari 또는 Chrome에서 열어 주세요.", "Unsupported");
    }
    const job = {abort:new AbortController()};
    active = job;
    state("permission");
    try {
      job.stream = await navigator.mediaDevices.getUserMedia({ audio:{channelCount:1, echoCancellation:true} });
      if (job !== active) return release(job);
      const chunks = [];
      const recorder = job.recorder = new MediaRecorder(job.stream);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => fail(job, new Error("녹음에 실패했어요. 마이크를 확인해 주세요."));
      recorder.onstop = async () => {
        if (job !== active) return;
        release(job);
        state("transcribing");
        job.timer = setTimeout(() => fail(job, new DOMException("Timeout", "TimeoutError")), 60000);
        try {
          const text = await transcribe(new Blob(chunks, {type:recorder.mimeType}), job.abort.signal);
          if (job !== active) return;
          clearTimeout(job.timer);
          active = null;
          state("idle");
          question(text);
        } catch (err) { fail(job, err); }
      };
      recorder.start();
      state("listening");
      const started = performance.now();
      tick(30);
      job.timer = setInterval(() => {
        const left = 30 - Math.floor((performance.now()-started)/1000);
        if (left > 0) tick(left);
        else if (recorder.state === "recording") recorder.stop();
      }, 250);
    } catch (err) { fail(job, err); }
  }
  return { toggle, cancel };
}
