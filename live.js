// Coordinates and time zones are selected from GeoNames (CC BY 4.0). See README.
import places from "./places.json" with { type: "json" };
import { weatherReport, airReport } from "./weather.js";

const aliases = new Map();
function register(alias, place) {
  // Ambiguous short names (e.g. 중구) require the city as well.
  aliases.set(alias, aliases.has(alias) && aliases.get(alias) !== place ? null : place);
}
for (const [place, [, , zone]] of Object.entries(places)) {
  const full = place.replaceAll(" ", "");
  register(full, place);
  if (zone) continue;
  const district = place.split(" ").at(-1);
  register(district, place);
  if (district.length > 2 && /[시군구]$/.test(district)) {
    register(full.slice(0, -1), place);
    register(district.slice(0, -1), place);
  }
}
for (const [alias, place] of Object.entries({
  광주: "광주", 광주광역시: "광주", 광주시: "경기 광주", 제주도: "제주시",
  울릉도: "울릉군", 세종특별자치시: "세종시", 동경: "도쿄", 호치민: "호찌민",
  북경: "베이징", 상해: "상하이", 푸켓: "푸껫", 비엔나: "빈",
  하와이: "호놀룰루", 엘에이: "로스앤젤레스", la: "로스앤젤레스",
  뉴욕시: "뉴욕", nyc: "뉴욕", newyork: "뉴욕", london: "런던", paris: "파리",
  seoul: "서울", busan: "부산", tokyo: "도쿄", sydney: "시드니", singapore: "싱가포르"
})) aliases.set(alias, place);
const names = [...aliases.keys()].sort((a,b) => b.length - a.length);

function location(text) {
  const normalized = text.replace(/시간/g,"").replace(/서울(?:특별시|시)/g, "서울")
    .replace(/(인천|부산|대구|울산|대전)(?:광역시|시)/g, "$1")
    .replace(/(경기|강원)도/g, "$1").replace(/경상남도/g, "경남");
  const matched = names.find(name => normalized.includes(name));
  if (matched) return aliases.get(matched);
  if (/대한민국|한국|우리나라|서울|kst/.test(text)) return "서울";
  if (/일본/.test(text)) return "도쿄";
  return undefined;
}

const weatherWords = /날씨|일기예보|주간예보|기온|체감온도|몇도|습도|풍속|강수|비가?(?:올|와|오|내)|눈이?(?:와|올|오|내)|우산|춥|추워|더워|덥니|맑아|흐려|온도어때|온도(?:는|알려줘)?$/;
const timeWords = /몇시(?!간)|지금시간|현재시간|시각|현지시간|시간이?어떻게|시간좀?알려|^시간$|며칠|몇일|무슨요일|오늘날짜|^날짜/;
const sunWords = /일출|일몰|해돋이|해넘이|해가?(?:뜨는|지는|언제떠|언제져|떠|져)|해가?몇시에?(?:떠|져|뜨|지)/;
const airWords = /미세먼지|대기질|공기질|공기어때|pm10|pm25/;
const dayWords = /오늘|내일|모레|글피|[일월화수목금토]요일|주말|주간|일주일|이번주|다음주|\d+일(?:뒤|후)/;
const nonLookup = /영어로|번역|작문|가사|시를써|글을써|소설|노래|코드|프로그래밍|만들어|그려|원리|뜻이|왜|설명해|몇시간|시간관리|알람|예약|일정|출발|도착|영업시간|개장|운영시간|추천해|날씨의아이|온도변환|비행기|기차|막차|비오는날|눈오는날|우산(?:을)?(?:사|만)|몇도씨?에서|온도계/;
const knownKinds = ["weather","sun","time","air"];

function hasUnresolvedPlace(text) {
  if (/내위치|내지역|우리동네|여기|이곳|근처|내주변|우리집|사는곳/.test(text)) return true;
  const head = text.split(new RegExp([weatherWords,timeWords,sunWords,airWords].map(r=>r.source).join("|")))[0];
  const rest = head.replace(/브리즈|breeze|안녕(?:하세요)?|혹시|그러면|그럼|그리고|이번엔|우리나라|지금|현재|현지|오늘|내일|모레|글피|어제|다음주|이번주|일주일|주말|주간|[월화수목금토일]요일|오전|오후|아침|저녁|새벽|낮|밤|밖에|바깥|바로|시간|최고|최저|좀|과연|기준|몇월|초미세|\d+일(?:뒤|후|간)|\d+월|\d+일/g, "");
  return !/^(?:은|는|의|에|이|야|나|도|가|뭐|지|초|어때|까지|요|알려줘|알려주세요)*$/.test(rest);
}

// A short follow-up inherits only a validated place and day, never instructions or a URL.
function intent(question, last) {
  const text = question.toLowerCase().replace(/[\s.,!?~…，。？！]/g, "");
  const prior = knownKinds.includes(last?.live?.kind) ? last.live : null;
  if (nonLookup.test(text)) return null;
  const sun = sunWords.test(text);
  const air = airWords.test(text);
  const weather = weatherWords.test(text) || /^(?:지금|오늘|내일)?온도/.test(text);
  const found = location(text);
  const time = timeWords.test(text) || /(?:날씨랑|날씨와|거기|여기)시간/.test(text)
    || (found && /시간(?:은|은요|이야|좀|어때)?$/.test(text));
  if (!weather && !sun && !air && /몇시에(?!요)|몇시부터|몇시까지|시차|생일|남았|걸려/.test(text)) return null;
  let kind = sun ? "sun" : air ? "air" : weather ? "weather" : time ? "time" : null;
  if (!kind && prior) {
    const follow = text.replace(/^(그럼|그러면|이번엔|그리고)/,"")
      .replace(/(은|는|도)?(어때|알려줘|알려주세요)?요?$/, "");
    const exactPlace = aliases.has(follow) || /^(?:일본|한국|우리나라|거기)$/.test(follow);
    if (exactPlace || (prior.kind !== "time" && dayWords.exec(follow)?.[0] === follow)) kind = prior.kind;
  }
  if (!kind) return null;
  let place = found;
  if (found === undefined && !hasUnresolvedPlace(text.replace(/거기(?:는|서)?/g,""))) {
    place = Object.hasOwn(places, prior?.place) ? prior.place : "서울";
  }
  return {kind, place, text, withTime: kind === "weather" && time, priorDay: prior?.kind === kind && !weather && !sun ? prior.day : 0};
}

const weekdays = "일월화수목금토";
function localClock(now, zone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const {year,month,day,hour,minute} = Object.fromEntries(
    formatter.formatToParts(now).map(({type,value}) => [type,value]));
  const date = year + "-" + month + "-" + day;
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  const dateLabel = year + "년 " + Number(month) + "월 " + Number(day) + "일 " + weekdays[weekday] + "요일";
  const timeLabel = (hour < 12 ? "오전 " : "오후 ") + (hour % 12 || 12) + "시 " + Number(minute) + "분";
  return { date, dateLabel, weekday, time:hour + ":" + minute, timeLabel };
}

function dayOffset({text, priorDay}, clock) {
  if (/어제|지난주|그제|저번주|작년|다음달/.test(text)) return -1;
  if (/모레/.test(text)) return 2;
  if (/글피/.test(text)) return 3;
  if (/내일/.test(text)) return 1;
  const later = text.match(/(\d+)일(?:뒤|후)/);
  if (later) return Number(later[1]);
  if (/7일간|일주일|주간|주말/.test(text) && !text.includes("다음주")) return 0;
  const match = text.match(/([월화수목금토일])요일/);
  if (match) {
    const target = weekdays.indexOf(match[1]);
    if (text.includes("다음주")) return 7 - ((clock.weekday+6)%7) + ((target+6)%7);
    return (target-clock.weekday+7)%7;
  }
  const explicit = text.match(/(?:(\d{1,2})월)?(\d{1,2})일/);
  if (explicit) {
    for (let i=0; i<7; i++) {
      const date = new Date(Date.parse(clock.date + "T00:00Z") + 86400000 * i);
      if ((!explicit[1] || Number(explicit[1]) === date.getUTCMonth()+1) && Number(explicit[2]) === date.getUTCDate()) return i;
    }
    return -1;
  }
  if (/다음주|\d+월/.test(text)) return -1;
  if (/오늘|지금|현재/.test(text)) return 0;
  return Number.isInteger(priorDay) ? priorDay : 0;
}

export async function lookup(question, last, { now = new Date(), fetcher = fetch, cache } = {}) {
  const query = intent(question, last);
  if (!query) return null;
  const {kind, place, text} = query;
  if (!place) {
    return { answer:"어느 지역을 확인할까요? 서울, 부산 해운대구, 뉴욕처럼 도시 이름을 알려 주세요.", live:{kind} };
  }
  const [latitude, longitude, zone = "Asia/Seoul"] = places[place];
  const clock = localClock(now, zone);
  const timeAnswer = place + " 현지 시각은 " + clock.dateLabel + " " + clock.timeLabel + "입니다.";
  if (kind === "time") {
    return { answer:timeAnswer, live:{ kind, place, zone, date:clock.dateLabel, time:clock.time } };
  }
  const day = dayOffset(query, clock);
  const options = {kind, place, latitude, longitude, zone, clock, day, fetcher, cache};
  if (kind === "air") {
    if (day !== 0) return {answer:"대기질은 현재 정보만 조회할 수 있어요.", live:{kind,place}};
    return airReport(options);
  }
  if (day < 0 || day > 6) {
    return {answer:"오늘부터 7일 동안의 정보만 확인할 수 있어요. 내일 또는 요일로 물어보세요.", live:{kind,place}};
  }
  const range = /주말/.test(text) ? "weekend" : /주간|일주일|7일간/.test(text) || (text.includes("이번주") && !text.includes("요일")) ? "week" : null;
  const report = await weatherReport({...options, range});
  if (query.withTime) {
    report.answer = timeAnswer + " " + report.answer;
    report.live.localTime = clock.time;
  }
  return report;
}
