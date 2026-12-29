import { microphone } from "./capture.js";
import { connect } from "./pair.js";

const invite = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
const $ = selector => document.querySelector(selector);
const button = $("#record"), label = $("#record-label"), status = $("#phone-status");
const connection = $("#connection"), leave = $("#leave");
let socket, timeout, connected = false, finished = false;

function send(type, text) {
  if (!connected || socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify({type, text}));
  return true;
}

function ready(message) {
  clearTimeout(timeout);
  button.disabled = !connected;
  button.classList.remove("recording");
  label.textContent = "눌러서 말하기";
  button.setAttribute("aria-label", "녹음 시작");
  status.textContent = message;
}

function disconnect(message) {
  if (finished) return;
  finished = true;
  connected = false;
  clearTimeout(timeout);
  mic.cancel();
  socket?.close(1000);
  connection.textContent = "연결 안 됨";
  connection.classList.remove("online");
  button.disabled = true;
  button.classList.remove("recording");
  label.textContent = "연결 종료";
  status.textContent = message;
  $("#phone-text").textContent = "";
  leave.hidden = true;
}

const mic = microphone({
  state(stage) {
    if (!connected || stage === "idle") return;
    button.classList.toggle("recording", stage === "listening");
    button.disabled = stage !== "listening";
    if (stage === "permission") {
      $("#phone-text").textContent = "";
      status.textContent = "이 브라우저에서 마이크 사용을 허용해 주세요.";
      label.textContent = "마이크 준비 중";
    } else if (stage === "listening") {
      send(stage);
      button.setAttribute("aria-label", "녹음 종료 및 전송");
      status.textContent = "말씀하신 뒤 정지를 누르세요. 30초가 지나면 자동으로 전송돼요.";
    } else if (stage === "transcribing") {
      send(stage);
      label.textContent = "음성 인식 중";
      status.textContent = "말씀을 글로 옮기고 있어요…";
    }
  },
  tick(seconds) { label.textContent = "정지 및 전송 · " + seconds + "초 남음"; },
  question(text) {
    if (text.length > 500) {
      send("idle");
      return ready("질문이 너무 길어요. 조금 더 짧게 말씀해 주세요.");
    }
    if (!send("question", text)) return disconnect("PC에서 새 QR 코드를 열고 다시 연결하세요.");
    $("#phone-text").textContent = text;
    status.textContent = "PC에 질문을 보내고 있어요…";
    label.textContent = "전송 중";
    timeout = setTimeout(() => disconnect("PC 응답이 없어요. 새 QR 코드로 다시 연결하세요."), 15000);
  },
  error(message) {
    send("idle");
    ready(message);
  }
});
button.onclick = mic.toggle;
leave.onclick = () => disconnect("연결을 종료했어요. 이 창을 닫아도 됩니다.");
window.addEventListener("pagehide", () => disconnect("PC에서 새 QR 코드를 열고 다시 연결하세요."));

if (!/^[a-f0-9]{64}$/.test(invite)) {
  disconnect("PC에서 Breeze의 ‘휴대폰 마이크’를 누르고 QR 코드를 스캔하세요.");
} else {
  socket = connect(invite);
  timeout = setTimeout(() => disconnect("PC에 연결할 수 없어요. 새 QR 코드로 다시 시도하세요."), 15000);
  socket.onmessage = event => {
    if (finished) return;
    const {type} = JSON.parse(event.data);
    if (type === "paired") {
      connected = true;
      connection.textContent = "PC 연결됨";
      connection.classList.add("online");
      ready("아래 마이크를 누르고 말씀하세요. 답변은 PC에서 들을 수 있어요.");
    } else if (type === "accepted") {
      clearTimeout(timeout);
      timeout = setTimeout(() => disconnect("PC 응답이 없어요. 새 QR 코드로 다시 연결하세요."), 75000);
      status.textContent = "PC에서 답변을 준비하고 있어요…";
      label.textContent = "질문 전송 완료";
    } else if (type === "done") ready("PC에서 답변을 확인하세요. 다음 질문도 할 수 있어요.");
    else if (type === "busy") ready("PC에서 다른 질문을 처리 중이에요. 잠시 후 다시 말씀해 주세요.");
    else if (type === "failed") ready("답변을 받지 못했어요. PC 화면을 확인하세요.");
  };
  socket.onclose = () => disconnect(connected ?
    "PC와 연결이 끊겼어요. QR 코드를 다시 스캔하세요." :
    "이미 사용했거나 만료된 코드일 수 있어요. PC에서 새 QR 코드를 만들어 주세요.");
}
