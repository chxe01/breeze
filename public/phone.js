import { microphone, listeningLabel } from "./capture.js";
import { connect } from "./pair.js";

const invite = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
const $ = selector => document.querySelector(selector);
const button = $("#record"), label = $("#record-label"), status = $("#phone-status");
const connection = $("#connection"), leave = $("#leave");
let socket, timeout, finishTurn, connected = false, finished = false, active = false;

function send(type, text) {
  if (!connected || socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify({type, text}));
  return true;
}

function ready(message) {
  button.disabled = !connected || !!finishTurn;
  button.classList.remove("recording");
  label.textContent = "음성 대화 시작";
  button.setAttribute("aria-label", label.textContent);
  status.textContent = message;
}

function disconnect(message) {
  if (finished) return;
  finished = true;
  connected = false;
  clearTimeout(timeout);
  finishTurn?.(false);
  finishTurn = null;
  mic.cancel();
  socket?.close(1000);
  connection.textContent = "연결 안 됨";
  connection.classList.remove("online");
  ready(message);
  label.textContent = "연결 종료";
  $("#phone-text").textContent = "";
  leave.hidden = true;
}

const mic = microphone({
  state(stage) {
    active = stage !== "idle";
    if (!connected) return;
    button.classList.toggle("recording",active);
    button.setAttribute("aria-pressed",String(active));
    if (!active) {
      send("idle");
      ready("마이크를 껐어요. 다시 누르면 대화를 시작해요.");
      return;
    }
    label.textContent = "눌러서 대화 종료";
    button.setAttribute("aria-label","음성 대화 종료");
    if (stage === "permission") {
      $("#phone-text").textContent = "";
      status.textContent = "이 브라우저에서 마이크 사용을 허용해 주세요.";
    } else if (stage === "listening") {
      send(stage);
      status.textContent = "말씀해 주세요. 3초간 조용하면 전송해요.";
    } else if (stage === "transcribing") {
      send(stage);
      status.textContent = "말씀을 글로 옮기고 있어요…";
    }
  },
  tick(info) { status.textContent = listeningLabel(info); },
  async question(text) {
    if (text.length > 500) throw new Error("질문이 너무 길어요. 조금 더 짧게 말씀해 주세요.");
    if (!send("question",text)) {
      disconnect("PC에서 새 QR 코드를 열고 다시 연결하세요.");
      return false;
    }
    $("#phone-text").textContent = text;
    status.textContent = "PC에 질문을 보내고 있어요…";
    timeout = setTimeout(() => disconnect("PC 응답이 없어요. 새 QR 코드로 다시 연결하세요."),15000);
    return new Promise(resolve => { finishTurn = resolve; });
  },
  error(message) { ready(message); }
});
button.onclick = mic.toggle;
leave.onclick = () => disconnect("연결을 종료했어요. 이 창을 닫아도 됩니다.");
window.addEventListener("pagehide", () => disconnect("PC에서 새 QR 코드를 열고 다시 연결하세요."));
document.addEventListener("visibilitychange", () => { if (document.hidden) mic.cancel(); });

if (!/^[a-f0-9]{64}$/.test(invite)) {
  disconnect("PC에서 Breeze의 ‘휴대폰 마이크’를 누르고 QR 코드를 스캔하세요.");
} else {
  socket = connect(invite);
  timeout = setTimeout(() => disconnect("PC에 연결할 수 없어요. 새 QR 코드로 다시 시도하세요."),15000);
  socket.onmessage = event => {
    if (finished) return;
    const {type} = JSON.parse(event.data);
    if (type === "paired") {
      clearTimeout(timeout);
      connected = true;
      connection.textContent = "PC 연결됨";
      connection.classList.add("online");
      ready("한 번 누르면 말이 끝나고 3초 뒤에 전송해요. PC의 답변이 끝나면 다시 들어요.");
    } else if (finishTurn && type === "accepted") {
      clearTimeout(timeout);
      timeout = setTimeout(() => disconnect("응답이 지연돼 연결을 종료했어요. PC에서 다시 연결해 주세요."),210000);
      if (active) status.textContent = "PC에서 답변 중이에요. 끝나면 다시 들을게요.";
    } else if (finishTurn && ["done","busy","failed"].includes(type)) {
      clearTimeout(timeout);
      const resolve = finishTurn;
      finishTurn = null;
      if (!active || type !== "done") {
        mic.cancel();
        ready(type === "busy" ? "PC에서 다른 질문을 처리 중이에요." :
          type === "failed" ? "답변을 받지 못했어요. PC 화면을 확인하세요." : "마이크를 껐어요.");
      }
      resolve(active && type === "done");
    }
  };
  socket.onclose = () => disconnect(connected ?
    "PC와 연결이 끊겼어요. QR 코드를 다시 스캔하세요." :
    "이미 사용했거나 만료된 코드일 수 있어요. PC에서 새 QR 코드를 만들어 주세요.");
}
