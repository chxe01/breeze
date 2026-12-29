import { microphone, post, userError } from "./capture.js";
import { desktopPair } from "./pair.js";
import { timerPanel } from "./timer.js";
import { resultCard } from "./results.js";

const $ = (selector) => document.querySelector(selector);
const welcome = $("#welcome"), chat = $("#chat"), status = $("#status");
const input = $("#question"), mic = $("#mic"), send = $("#send"), sound = $("#sound");
const synth = window.speechSynthesis;
const history = [];
const pair = $("#pair");
let busy = false, recording = false, paired = false, reader, pending;
let readAloud = !!synth;
let phoneListening = false;
const timer = timerPanel($("#timer"), () => {
  if (readAloud && !recording && !phoneListening && !busy) speak("타이머가 끝났어요.");
});

function notice(message = "", error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
}

function update() {
  input.disabled = busy || recording;
  send.disabled = input.disabled || !input.value.trim();
  pair.disabled = !paired && (busy || recording);
  mic.disabled = busy;
  mic.classList.toggle("paired", paired);
  mic.classList.toggle("recording", recording);
  mic.title = paired ? "휴대폰 마이크 관리" : recording ? "녹음 종료 및 전송" : "녹음 시작 (최대 30초)";
  mic.setAttribute("aria-label", mic.title);
  $("#clear").disabled = busy || recording;
  for (const b of document.querySelectorAll(".examples button, .listen")) b.disabled = busy || recording;
  sound.setAttribute("aria-pressed", String(readAloud));
  sound.disabled = !synth;
}

function stopVoice() {
  reader = null;
  synth?.cancel();
}

function speak(text) {
  if (!synth) return notice("이 브라우저에서는 소리 내어 읽기를 지원하지 않아요.", true);
  stopVoice();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "ko-KR";
  const voice = synth.getVoices().find(v => /^ko\b/i.test(v.lang));
  if (voice) speech.voice = voice;
  speech.onend = () => {
    if (reader === speech) { reader = null; notice(); }
  };
  speech.onerror = () => {
    if (reader === speech) {
      reader = null;
      notice("기기의 한국어 음성을 확인하고 ‘다시 듣기’를 눌러 주세요.", true);
    }
  };
  reader = speech;
  notice("답변을 읽고 있어요");
  synth.speak(speech);
}

sound.onclick = () => {
  readAloud = !readAloud;
  if (!readAloud && reader) { stopVoice(); notice(); }
  update();
};
$("#clear").onclick = () => {
  stopVoice();
  history.length = 0;
  chat.replaceChildren();
  chat.hidden = true;
  welcome.hidden = false;
  input.value = "";
  notice();
  update();
};

function add(text, role, live) {
  welcome.hidden = true;
  chat.hidden = false;
  const message = document.createElement("div");
  message.className = role;
  const card = live && resultCard(live);
  message.append(card || text);
  if (role === "assistant" && synth) {
    const play = document.createElement("button");
    play.className = "listen";
    const icon = sound.querySelector("svg").cloneNode(true);
    icon.querySelector(".off").remove();
    play.append(icon, "다시 듣기");
    play.onclick = () => speak(text);
    message.append(play);
  }
  chat.append(message);
  $("main").scrollTop = $("main").scrollHeight;
  return message;
}

async function submit(question, remote = false) {
  if (busy || recording) return;
  stopVoice();
  busy = true;
  update();
  try {
    if (!question) return;
    if (!remote) input.value = "";
    pending = add(question, "user");
    notice("답변을 준비하고 있어요…");
    const local = timer(question);
    const { answer, live } = local ?? await post("ask", JSON.stringify({ question, history }), "application/json");
    pending = null;
    add(answer, "assistant", live);
    if (!local) {
      const context = live && {kind:live.kind, place:live.place, day:live.day};
      history.push({ question, answer: answer.slice(0, 1000), live:context });
      if (history.length > 3) history.shift();
    }
    notice();
    if (readAloud) speak(answer);
    return true;
  } catch (err) {
    if (pending) {
      pending.remove();
      pending = null;
      if (!remote || !input.value) input.value = question;
      if (!chat.childElementCount) { welcome.hidden = false; chat.hidden = true; }
    }
    notice(userError(err), true);
    return false;
  } finally {
    busy = false;
    update();
  }
}

$("form").onsubmit = (event) => {
  event.preventDefault();
  if (input.value.trim()) submit(input.value.trim());
};
input.oninput = update;
for (const button of document.querySelectorAll(".examples button")) {
  button.onclick = () => submit(button.textContent);
}

const showPair = desktopPair({
  change(connected) {
    phoneListening = false;
    paired = connected;
    pair.classList.toggle("paired", connected);
    pair.querySelector("span").textContent = connected ? "휴대폰 연결됨" : "휴대폰 마이크";
    $("#welcome p").textContent = connected ?
      "휴대폰에서 마이크를 누르고 말씀해 주세요." : "마이크를 누르고 말씀하거나 글로 질문해 보세요.";
    update();
    if (!busy) notice(connected ? "휴대폰이 연결됐어요. 휴대폰에서 녹음을 시작하세요." : "휴대폰 연결을 종료했어요.");
  },
  progress(type) {
    phoneListening = type === "listening";
    if (busy || recording) return;
    if (type === "listening") {
      stopVoice();
      notice("휴대폰에서 듣고 있어요…");
    } else if (type === "transcribing") notice("휴대폰 음성을 글로 옮기고 있어요…");
    else if (type === "idle") notice();
  },
  async receive(text, notify) {
    phoneListening = false;
    if (busy || recording) return notify("busy");
    notify("accepted");
    const ok = await submit(text, true);
    notify(ok ? "done" : "failed");
  }
});
pair.onclick = () => showPair();

const localMic = microphone({
  state(stage) {
    recording = stage === "listening";
    busy = stage === "permission" || stage === "transcribing";
    if (stage === "permission") notice("마이크 사용을 허용해 주세요.");
    if (stage === "transcribing") notice("말씀을 글로 옮기고 있어요…");
    update();
  },
  tick(left) { notice("듣고 있어요 · " + left + "초 남음 · 정지 버튼을 눌러 전송하세요"); },
  question: text => submit(text),
  error(message, name) {
    notice(message, true);
    if (name === "NotFoundError") showPair(true);
  }
});

mic.onclick = () => {
  if (paired) return showPair();
  stopVoice();
  localMic.toggle();
};
window.addEventListener("pagehide", () => {
  stopVoice();
  localMic.cancel();
});
update();

// Draw the idle voice waveform and animate it while the microphone is active.
const ctx = $("#welcome canvas").getContext("2d");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const gradient = ctx.createLinearGradient(70, 0, 1030, 0);
gradient.addColorStop(0, "#1eb7fb");
gradient.addColorStop(.45, "#365af1");
gradient.addColorStop(1, "#9a4df7");
function draw(time) {
  ctx.clearRect(0, 0, 1100, 390);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = gradient;
  for (let i = 0; i < 36; i++) {
    const t = i / 35;
    ctx.beginPath();
    ctx.globalAlpha = .26 + .36 * t;
    for (let x = 0; x <= 1100; x += 4) {
      const u = x / 1100;
      const bell = Math.sin(Math.PI * u) ** 2.4;
      const height = 139 * Math.sin(15.2*u - 3.1*t + time) + 38 * Math.sin(26*u + 3*t - time);
      ctx.lineTo(x, 195 + bell * height * (.6 + .4 * t));
    }
    ctx.stroke();
  }
}
draw(0);
mic.addEventListener("click", () => {
  if (!welcome.hidden || recording) {
    function frame(now) {
      if (welcome.hidden || reduced.matches || (!recording && !busy)) return draw(0);
      draw(now / 420);
      requestAnimationFrame(frame);
    }
    if (!recording) requestAnimationFrame(frame);
  }
});
