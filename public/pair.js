export function connect(invite) {
  const url = new URL(invite ? "/api/mic/phone" : "/api/mic", location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const protocols = ["breeze-mic-v1"];
  if (invite) protocols.push(invite);
  return new WebSocket(url, protocols);
}

function drawCode(canvas, rows) {
  const scale = 8;
  canvas.width = canvas.height = rows.length * scale;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#11182c";
  rows.forEach((row,y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "1") ctx.fillRect(x*scale, y*scale, scale, scale);
    }
  });
}

export function desktopPair({ change, receive, progress }) {
  const dialog = document.querySelector("#pair-dialog");
  const canvas = document.querySelector("#qr");
  const detail = document.querySelector("#pair-detail");
  const heading = document.querySelector("#pair-title");
  const action = document.querySelector("#pair-action");
  const renew = document.querySelector("#pair-renew");
  const countdown = document.querySelector("#countdown");
  let socket, timer, paired = false;

  function resetCode() {
    clearInterval(timer);
    canvas.hidden = true;
    canvas.width = 0;
    countdown.textContent = "";
  }
  function close() {
    const old = socket;
    socket = null;
    resetCode();
    old?.close(1000);
    if (paired) {
      paired = false;
      change(false);
    }
  }
  function start(noDevice = false) {
    if (!dialog.open) dialog.showModal();
    if (paired) return;
    close();
    heading.textContent = "휴대폰 마이크 연결";
    detail.textContent = "연결용 QR 코드를 만들고 있어요…";
    renew.hidden = true;
    action.textContent = "취소";
    const current = socket = connect();
    current.onmessage = async event => {
      if (current !== socket) return;
      const {type, rows, seconds, text} = JSON.parse(event.data);
      if (type === "invite") {
        drawCode(canvas, rows);
        canvas.hidden = false;
        detail.textContent = (noDevice ? "PC 마이크가 없어요. " : "") +
          "휴대폰 카메라로 QR 코드를 스캔하고 링크를 여세요. 한 대만 연결할 수 있어요.";
        const limit = Date.now() + seconds * 1000;
        const count = () => {
          const left = Math.max(0, Math.ceil((limit - Date.now()) / 1000));
          countdown.textContent = Math.floor(left/60) + ":" + String(left%60).padStart(2,"0") + " 후 만료 · QR 공유 금지";
          if (!left) expired(true);
        };
        count();
        timer = setInterval(count, 1000);
      } else if (type === "paired") {
        paired = true;
        resetCode();
        heading.textContent = "휴대폰 마이크 연결됨";
        detail.textContent = "휴대폰 마이크를 한 번 켜면 3초 무음 후 전송해요. 연결은 최대 1시간 유지돼요.";
        action.textContent = "연결 해제";
        change(true);
        dialog.close();
      } else if (paired && type === "question") {
        const notify = result => {
          if (current.readyState === WebSocket.OPEN) current.send(JSON.stringify({type:result}));
        };
        await receive(text, notify);
      } else if (paired) progress(type);
    };
    function expired(timeout) {
      if (socket !== current) return;
      close();
      if (dialog.open) {
        detail.textContent = timeout ? "연결 시간이 지났어요. 새 QR 코드를 만들어 주세요." :
          "연결이 끊겼어요. 네트워크를 확인하고 다시 시도해 주세요.";
        renew.hidden = false;
        action.textContent = "닫기";
      }
    }
    current.onclose = event => expired(event.code === 4001);
  }
  renew.onclick = () => start();
  action.onclick = () => { close(); dialog.close(); };
  document.querySelector("#pair-dismiss").onclick = () => dialog.close();
  dialog.onclose = () => { if (!paired && !dialog.open) close(); };
  window.addEventListener("pagehide", close);
  return start;
}
