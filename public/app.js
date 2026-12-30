import { microphone, listeningLabel, post, userError } from "./capture.js";
import { desktopPair } from "./pair.js";
import { timerPanel } from "./timer.js";
import { resultCard } from "./results.js";
import { searchQuery, webAnswer } from "./search.js";
import { voiceReader } from "./speech.js";

const $ = (selector) => document.querySelector(selector);
const welcome = $("#welcome"), chat = $("#chat"), status = $("#status");
const input = $("#question"), mic = $("#mic"), send = $("#send"), sound = $("#sound");
const search = $("#search");
const reader = voiceReader(notice, reason => {
  const note = $("#voice-status");
  note.hidden = !reason;
  note.textContent = reason ? reason + " · 기기 음성 사용 중 · ‘다시 듣기’로 Qwen 재시도" : "";
});
const welcomeHelp = $("#welcome p").textContent;
const history = [];
const pair = $("#pair");
let busy = false, recording = false, paired = false, pending;
let readAloud = true, searchNext = false, micStage = "idle";
let phoneListening = false;
const timer = timerPanel($("#timer"), () => {
  if (readAloud && !recording && !phoneListening && !busy && micStage === "idle") reader.speak("타이머가 끝났어요.");
});

function notice(message = "", error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
}

function update() {
  const session = micStage !== "idle";
  const locked = busy || session || phoneListening;
  input.disabled = locked;
  send.disabled = locked || !input.value.trim();
  pair.disabled = !paired && locked;
  mic.disabled = busy && !session;
  mic.classList.toggle("paired", paired);
  mic.classList.toggle("recording", session);
  mic.title = paired ? "휴대폰 마이크 관리" : session ? "음성 대화 종료" : "음성 대화 시작";
  mic.setAttribute("aria-label", mic.title);
  mic.setAttribute("aria-pressed", String(session));
  $("#clear").disabled = locked;
  for (const b of document.querySelectorAll(".examples button, .listen")) b.disabled = locked;
  sound.setAttribute("aria-pressed", String(readAloud));
  search.disabled = busy || micStage === "transcribing";
  search.setAttribute("aria-pressed",String(searchNext));
  input.placeholder = searchNext ? "웹 검색어를 입력하세요" : "질문을 입력하세요";
}
search.onclick = () => {
  searchNext = !searchNext;
  update();
  if (!input.disabled) input.focus();
};
sound.onclick = () => {
  readAloud = !readAloud;
  if (readAloud) reader.prepare();
  else if (reader.active) { reader.stop(); notice(); }
  update();
};
$("#clear").onclick = () => {
  reader.clear();
  searchNext = false;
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
  if (card) {
    const answer = document.createElement("p");
    answer.className = "answer";
    answer.textContent = text;
    message.append(card, answer);
  } else message.textContent = text;
  if (role === "assistant") {
    const play = document.createElement("button");
    play.className = "listen";
    const icon = sound.querySelector("svg").cloneNode(true);
    icon.querySelector(".off").remove();
    play.append(icon, "다시 듣기");
    play.onclick = () => reader.speak(text, true);
    message.append(play);
  }
  chat.append(message);
  $("main").scrollTop = $("main").scrollHeight;
  return message;
}

async function submit(question, remote = false, signal) {
  if (busy || recording) return;
  reader.stop();
  if (readAloud) reader.prepare();
  busy = true;
  update();
  try {
    if (!question) return;
    if (!remote) input.value = "";
    pending = add(question, "user");
    const query = searchQuery(question,searchNext);
    const local = query === null ? timer(question) : null;
    notice(query !== null ? "웹에서 자료를 찾고 있어요…" : "답변을 준비하고 있어요…");
    const timeout = AbortSignal.timeout(60000);
    const deadline = signal ? AbortSignal.any([timeout,signal]) : timeout;
    const ask = body => post("ask", JSON.stringify(body), "application/json", deadline);
    const {answer,live} = local ?? (query === null ? await ask({question,history}) :
      await webAnswer(query, async evidence => {
        notice("검색 자료를 요약하고 있어요…");
        return (await ask({question,search:true,evidence})).answer;
      },fetch,signal));
    searchNext = false;
    pending = null;
    add(answer, "assistant", live);
    if (!local) {
      const context = live && {kind:live.kind, place:live.place, day:live.day};
      history.push({ question, answer: answer.slice(0, 1000), live:context });
      if (history.length > 3) history.shift();
    }
    notice();
    if (readAloud && !phoneListening) {
      const playback = reader.speak(answer);
      if (remote || signal) await playback;
    }
    return true;
  } catch (err) {
    if (pending) {
      pending.remove();
      pending = null;
      if (!remote || !input.value) input.value = question;
      if (!chat.childElementCount) { welcome.hidden = false; chat.hidden = true; }
    }
    if (!signal?.aborted) notice(userError(err), true);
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
      "휴대폰에서 마이크를 누르고 말씀해 주세요." : welcomeHelp;
    update();
    if (!busy) notice(connected ? "휴대폰이 연결됐어요. 휴대폰에서 녹음을 시작하세요." : "휴대폰 연결을 종료했어요.");
  },
  progress(type) {
    phoneListening = type === "listening" || type === "transcribing";
    update();
    if (busy || recording) return;
    if (type === "listening") {
      reader.stop();
      notice("휴대폰에서 듣고 있어요…");
    } else if (type === "transcribing") notice("휴대폰 음성을 글로 옮기고 있어요…");
    else if (type === "idle") notice();
  },
  async receive(text, notify) {
    phoneListening = false;
    update();
    if (busy || recording) return notify("busy");
    notify("accepted");
    const ok = await submit(text, true);
    notify(ok ? "done" : "failed");
  }
});
pair.onclick = () => { if (readAloud) reader.prepare(); showPair(); };

const localMic = microphone({
  state(stage) {
    micStage = stage;
    recording = stage === "listening";
    if (stage === "permission") notice("마이크 사용을 허용해 주세요.");
    if (stage === "transcribing") notice("말씀을 글로 옮기고 있어요…");
    update();
  },
  tick(info) { notice(listeningLabel(info)); },
  question: (text, signal) => submit(text, false, signal),
  error(message, name) {
    notice(message, true);
    if (name === "NotFoundError") showPair(true);
  }
});
function endConversation() {
  if (micStage === "idle") return;
  reader.stop();
  localMic.cancel();
  notice("음성 대화를 종료했어요.");
}
mic.onclick = () => {
  if (paired) return showPair();
  if (micStage !== "idle") return endConversation();
  reader.stop();
  if (readAloud) reader.prepare();
  localMic.toggle();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) endConversation();
});
window.addEventListener("pagehide", () => {
  reader.clear();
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
      if (welcome.hidden || reduced.matches || micStage === "idle") return draw(0);
      draw(now / 420);
      requestAnimationFrame(frame);
    }
    if (!recording) requestAnimationFrame(frame);
  }
});
