import assert from "node:assert/strict";
import test from "node:test";
import { lookup } from "./live.js";
import { calculate } from "./calculator.js";
import { createTimer, parseTimer } from "./public/timer.js";

const now = new Date("2026-12-31T01:04:00Z");
const dates = Array.from({length:7},(_,i)=>new Date(now.getTime()+i*86400000).toISOString().slice(0,10));
const weather = {
  current:{time:"2026-12-31T10:00", temperature_2m:-3.1, apparent_temperature:-5, weather_code:0, is_day:1, wind_speed_10m:2, relative_humidity_2m:60},
  daily:{time:dates, weather_code:[3,71,3,0,1,2,61], temperature_2m_min:dates.map(()=>-5),
    temperature_2m_max:dates.map(()=>1),precipitation_probability_max:[0,80,40,0,5,3,90],
    sunrise:dates.map(d=>d+"T07:30"),sunset:dates.map(d=>d+"T17:10")}
};
const options = {now,fetcher:async () => Response.json(weather)};
test("clock uses local date and daylight saving, no external calls", async () => {
  const ny = await lookup("뉴욕 지금 몇 시야?",null,options);
  assert.equal(ny.live.time,"20:04");
  assert.match(ny.answer,/12월 30일 수요일 오후 8시 4분/);
  assert.equal((await lookup("지금 몇 시야?",null,options)).live.time,"10:04");
  assert.equal((await lookup("도쿄는?",ny,options)).live.place,"도쿄");
  assert.equal((await lookup("뉴욕 시간",null,{now:new Date("2026-06-01T01:04Z")})).live.time,"21:04");
});
test("weather uses only a curated location, spoken follow-ups keep city and day across New Year", async () => {
  const current = await lookup("부산 해운대구 지금 날씨 어때요?",null,options);
  assert.equal(current.live.place,"부산 해운대구");
  assert.match(current.answer,/영하 3.1도/);
  assert.equal(current.live.week.length,7);
  const next = await lookup("그럼 내일은?",current,options);
  assert.equal(next.live.date,"2027-01-01");
  assert.equal(next.live.label,"눈");
  assert.equal(next.live.rain,80);
  assert.equal(next.live.temperature,undefined);
  const change = await lookup("강남구는?",next,options);
  assert.equal(change.live.day,1);
  assert.equal(change.live.place,"서울 강남구");
  assert.equal((await lookup("모레는요?",change,options)).live.day,2);
  assert.equal((await lookup("1월 2일 날씨",null,options)).live.day,2);
  assert.equal((await lookup("오늘 비 와?",null,options)).live.place,"서울");
  assert.match((await lookup("8일 뒤 날씨",null,options)).answer,/7일 동안/);
});
test("weekly, weekend, sun times and combined clock",async () => {
  for (const query of ["서울 주간 날씨", "7일간 날씨", "일주일 날씨 알려줘"]) {
    assert.equal((await lookup(query,null,options)).live.week.length,7);
  }
  assert.deepEqual((await lookup("부산 이번 주말 날씨",null,options)).live.week.map(d=>d.date),dates.slice(2,4));
  assert.equal((await lookup("이번 주 금요일 날씨",null,options)).live.day,1);
  const sun = await lookup("제주도 내일 해 몇 시에 떠?",null,options);
  assert.equal(sun.live.place,"제주시");
  assert.equal(sun.live.sunrise,"07:30");
  assert.match(sun.answer,/17시 10분/);
  assert.equal((await lookup("서울 날씨랑 시간",null,options)).live.localTime,"10:04");
});
test("air quality uses PM concentrations, not an invented rating", async () => {
  let url;
  const result = await lookup("부산 미세먼지",null,{now,fetcher:async u=>{
    url = u;
    return Response.json({current:{time:"2026-12-31T10:00",pm10:21,pm2_5:5.2}});
  }});
  assert.equal(url.host,"air-quality-api.open-meteo.com");
  assert.equal(url.searchParams.get("timezone"),"Asia/Seoul");
  assert.doesNotMatch(decodeURIComponent(url.href),/부산|미세먼지/);
  assert.equal(result.live.pm25,5.2);
  assert.match(result.answer,/추정/);
  assert.match((await lookup("내일 미세먼지",result,options)).answer,/현재 정보만/);
});
test("missing or ambiguous places prompt for the city, unrelated questions pass through", async () => {
  for (const q of ["우리 동네 날씨","어딘가 날씨","중구 날씨","강서구 날씨","여기 일몰"]) {
    const data = await lookup(q,null,options);
    assert.equal(data.live.place,undefined,q);
    assert.match(data.answer,/어느 지역/,q);
    assert.equal((await lookup("부산",data,options)).live.place,"부산");
  }
  for (const q of ["내일 뭐 해?", "날씨가 좋다를 영어로 번역해 줘", "시간 관리 방법", "몇 시간 걸려?", "비가 왜 와?", "기온과 습도 차이 설명해줘"]) {
    assert.equal(await lookup(q,{live:{kind:"weather",place:"서울"}},options),null,q);
  }
});
test("fail closed on stale, partial, timed-out and rate-limited responses",async () => {
  for(const fetcher of [
    async()=>Response.json({...weather,current:{...weather.current,time:"2026-12-29T10:00"}}),
    async()=>Response.json({...weather,current:{...weather.current,temperature_2m:null}}),
    async()=>Response.json({}), async()=>{throw Error("timeout")}, async()=>new Response(null,{status:429})
  ]) {
    const data=await lookup("서울 날씨",null,{now,fetcher});
    assert.equal(data.live.unavailable,true);
    assert.doesNotMatch(data.answer,/영하|timeout|429/);
  }
});
test("public weather cache reuses forecasts for sunrise without storing questions",async () => {
  let calls = 0;
  const values = new Map();
  const cache={match:async k=>values.get(k.url)?.clone(),put:async(k,v)=>values.set(k.url,v)};
  const opt={now,cache,fetcher:async()=>{calls++;return Response.json(weather)}};
  await lookup("오늘 부산 날씨는?",null,opt);
  const sun=await lookup("부산 일출",null,opt);
  assert.equal(sun.live.sunrise,"07:30");
  assert.equal(calls,1);
  assert.equal([...values.values()][0].headers.get("Cache-Control"),"public, max-age=300");
});
test("arithmetic is bounded and never executes free text", () => {
  assert.equal(calculate("125 곱하기 8은 얼마야?").live.result,"1,000");
  assert.equal(calculate("35,000원의 20%").live.result,"7,000원");
  assert.equal(calculate("0.1 + 0.2").live.result,"0.3");
  assert.equal(calculate("-6 나누기 2").live.result,"-3");
  assert.match(calculate("42÷0").answer,/0으로/);
  assert.equal(calculate("1+2;hello()"),null);
});
test("spoken durations and controls", () => {
  for (const [q,expected] of [["한 시간 타이머",3600],["1분 30초 뒤에 알려줘",90],["2시간 15분 타이머 설정해 줘",8100],
    ["타이머 십오 초",15],["타이머 멈춰", "pause"],["타이머 재개", "resume"],["타이머 취소","cancel"],
    ["타이머 얼마 남았어?","left"],["0초 타이머","help"],["25시간 타이머","help"],["타이머 만드는 법",null],["업무 3분 요약",null]]) {
    assert.equal(parseTimer(q),expected,q);
  }
});
test("timer counts absolute time, survives pause, prevents replacement, and expires only once", t => {
  t.mock.timers.enable({apis:["setInterval"]});
  let ms=5000, visible, ended=0;
  const run=createTimer(value=>{visible=value},()=>ended++,()=>ms);
  run(60);
  assert.match(run(100),/이미/);
  ms+=10000;
  run("pause");
  ms+=60000;
  assert.match(run("left"),/50초/);
  run("resume");
  ms+=50001;
  t.mock.timers.tick(2000);
  assert.equal(visible.seconds,0);
  assert.equal(ended,1);
  run(10);
  run("cancel");
  assert.equal(visible,null);
  assert.match(run("left"),/없어요/);
});
