const digits = "영일이삼사오육칠팔구";
const simple = {한:1,두:2,세:3,네:4,다섯:5,여섯:6,일곱:7,여덟:8,아홉:9,열:10};
function quantity(word) {
  if (!word) return 0;
  if (/^\d+$/.test(word)) return Number(word);
  if (Object.hasOwn(simple, word)) return simple[word];
  if (word.length === 1 && digits.includes(word)) return digits.indexOf(word);
  if (/^[일이삼사오육칠팔구]?십[일이삼사오육칠팔구]?$/.test(word)) {
    const [tens,ones] = word.split("십");
    return (tens ? digits.indexOf(tens) : 1)*10 + digits.indexOf(ones);
  }
  return NaN;
}

export function parseTimer(question) {
  const text = question.replace(/[\s!?~。]/g,"").replace(/\.+$/,"").replace(/^(?:브리즈야?|그럼|혹시)/,"");
  const named = text.includes("타이머");
  if (named && /사용법|만드|만들|원리|추천|번역|영어로|방법|설명/.test(text)) return null;
  if (named) {
    if (/취소|꺼|끄기|종료|삭제|그만|초기화|해제/.test(text)) return "cancel";
    if (/일시정지|멈|정지/.test(text)) return "pause";
    if (/재개|계속|이어서|다시시작/.test(text)) return "resume";
    if (/남았|남은|얼마|확인|잔여/.test(text)) return "left";
  } else if (!/(?:뒤|후)에?(?:알려|깨워)/.test(text)) return null;
  const duration = text.replace(/타이머(?:를|는)?/,"")
    .replace(/(?:뒤에?|후에?|동안|짜리|으?로|만)?(?:좀)?(?:맞춰|설정|알려|깨워|시작|재|해|켜|걸어|틀어|세팅|돌려)?(?:해)?(?:줘|주세요|줄래|줄래요)?$/,"");
  const match = /^(?:([가-힣0-9]{1,6})시간)?(?:([가-힣0-9]{1,6})분)?(?:([가-힣0-9]{1,6})초)?$/.exec(duration);
  if (!match) return named ? "help" : null;
  const seconds = quantity(match[1])*3600 + quantity(match[2])*60 + quantity(match[3]);
  return seconds >= 1 && seconds <= 86400 ? seconds : "help";
}

function durationText(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n,i) => n ? n + ["시간","분","초"][i] : "").filter(Boolean).join(" ");
}

// The absolute deadline keeps elapsed time independent of background-tab interval throttling.
export function createTimer(render, finished, now = Date.now) {
  let end = 0, paused = 0, interval;
  function tick() {
    const left = paused || Math.max(0, end - now());
    const seconds = Math.ceil(left / 1000);
    if (!seconds) {
      clearInterval(interval);
      end = 0;
    }
    render({seconds, paused:!!paused});
    if (!seconds) finished();
    return seconds;
  }
  function run(ms) {
    paused = 0;
    end = now() + ms;
    interval = setInterval(tick, 500);
    tick();
  }
  function command(action) {
    if (action === "help") return "1초부터 24시간까지 설정할 수 있어요. ‘3분 타이머’처럼 말씀해 주세요.";
    if (action === "cancel") {
      clearInterval(interval);
      const exists = paused || end;
      paused = end = 0;
      render(null);
      return exists ? "타이머를 취소했어요." : "진행 중인 타이머가 없어요.";
    }
    if (end && !tick()) return "타이머가 끝났어요.";
    if (typeof action === "number") {
      if (paused || end) return "이미 타이머가 있어요. 취소한 뒤 새로 설정해 주세요.";
      run(action * 1000);
      return durationText(action) + " 타이머를 시작했어요. 이 탭을 열어 두세요.";
    }
    if (!end && !paused) return "진행 중인 타이머가 없어요.";
    if (action === "pause" && !paused) {
      paused = Math.max(1, end - now());
      end = 0;
      clearInterval(interval);
      tick();
      return "타이머를 잠시 멈췄어요.";
    }
    if (action === "resume" && paused) {
      run(paused);
      return "타이머를 다시 시작했어요.";
    }
    return durationText(tick()) + " 남았어요." + (paused ? " 지금은 일시 정지 상태예요." : "");
  }
  return command;
}

export function timerPanel(panel, finished) {
  const toggle = panel.querySelector(".toggle"), cancel = panel.querySelector(".cancel");
  const clock = panel.querySelector("strong");
  const command = createTimer(state => {
    panel.hidden = !state;
    if (!state) return;
    const {seconds, paused} = state;
    const value = new Date(seconds * 1000).toISOString().slice(seconds >= 3600 ? 11 : 14,19);
    const label = !seconds ? "시간이 됐어요!" : seconds === 86400 ? "24:00:00" : value;
    if (clock.textContent !== label) clock.textContent = label;
    toggle.hidden = !seconds;
    toggle.textContent = paused ? "계속" : "일시 정지";
    cancel.textContent = seconds ? "취소" : "닫기";
    panel.classList.toggle("done", !seconds);
    toggle.onclick = () => command(paused ? "resume" : "pause");
  }, finished);
  cancel.onclick = () => command("cancel");
  return question => {
    const action = parseTimer(question);
    return action == null ? null : {answer:command(action)};
  };
}
