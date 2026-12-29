// WMO codes from https://open-meteo.com/en/docs (grouped by condition).
const conditions = [
  [[0], "맑음", "sun"], [[1], "대체로 맑음", "sun"], [[2], "구름 조금", "cloud"],
  [[3], "흐림", "cloud"], [[45,48], "안개", "fog"], [[51,53,55], "이슬비", "rain"],
  [[56,57,66,67], "어는 비", "rain"], [[61], "약한 비", "rain"], [[63], "비", "rain"],
  [[65], "강한 비", "rain"], [[71,73,75,77], "눈", "snow"], [[80,81,82], "소나기", "rain"],
  [[85,86], "눈 소나기", "snow"], [[95,96,99], "뇌우", "storm"]
];
const description = new Map(conditions.flatMap(([codes, label, icon]) =>
  codes.map(code => [code, { label, icon }])
));
const degrees = n => (n < 0 ? "영하 " : "") + Math.abs(n) + "도";

// Cache only public forecast data. The query never contains user text or a device location.
async function forecast({kind, latitude, longitude, zone, fetcher, clock, cache}) {
  const air = kind === "air";
  const url = new URL(air ? "https://air-quality-api.open-meteo.com/v1/air-quality" :
    "https://api.open-meteo.com/v1/forecast");
  const fields = air ? {current:"pm10,pm2_5", forecast_days:1} : {
    wind_speed_unit:"ms", forecast_days:7,
    current:"temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
    daily:"weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset"
  };
  url.search = new URLSearchParams({latitude, longitude, timezone:zone, ...fields});
  const key = new Request(url);
  const hit = await cache?.match(key).catch(() => null);
  const result = hit ?? await fetcher(url, {signal:AbortSignal.timeout(8000)});
  if (!result.ok) throw new Error("forecast unavailable");
  const data = await result.json();
  const at = data.current?.time;
  const elapsed = Date.parse(clock.date + "T" + clock.time + "Z") - Date.parse(at + "Z");
  if (!Number.isFinite(elapsed) || elapsed < -60000 || elapsed > 3600000) throw new Error("stale data");
  if (!air && data.daily?.time?.[0] !== clock.date) throw new Error("wrong date");
  if (!hit && cache) {
    const [hour,minute] = clock.time.split(":").map(Number);
    const seconds = Math.min(300, Math.max(1, (23-hour)*3600+(59-minute)*60));
    await cache.put(key, Response.json(data, {headers:{"Cache-Control":"public, max-age="+seconds}})).catch(() => {});
  }
  return data;
}

function unavailable({place, kind, day}) {
  const feature = {air:"대기질",weather:"날씨",sun:"일출·일몰"}[kind];
  return {answer:place + " " + feature + " 정보를 지금 불러올 수 없어요. 잠시 후 다시 시도해 주세요.",
    live:{kind, place, day, unavailable:true}};
}

export async function airReport(options) {
  const {place,kind,clock} = options;
  try {
    const {current} = await forecast(options);
    const {pm10, pm2_5:pm25} = current;
    if (![pm10,pm25].every(n => Number.isFinite(n) && n >= 0)) return unavailable(options);
    const at = current.time.slice(11,16);
    return {
      answer:place + "의 현재 추정 농도는 세제곱미터당 미세먼지 " + pm10 + "마이크로그램, 초미세먼지 " + pm25 + "마이크로그램입니다.",
      live:{kind,place,at,date:clock.date,pm10,pm25}
    };
  } catch { return unavailable(options); }
}

function dailyData(daily, i, date) {
  const expected = new Date(Date.parse(date + "T00:00Z") + i * 86400000).toISOString().slice(0,10);
  const high = daily.temperature_2m_max?.[i], low = daily.temperature_2m_min?.[i];
  const rain = daily.precipitation_probability_max?.[i];
  const condition = description.get(daily.weather_code?.[i]);
  if (daily.time[i] !== expected || !condition || !Number.isFinite(high) || !Number.isFinite(low)) return null;
  const when = ["오늘","내일","모레"][i] ?? Number(expected.slice(5,7)) + "월 " + Number(expected.slice(8)) + "일";
  return {date:expected, when, ...condition, high, low, rain:Number.isFinite(rain) ? rain : null,
    sunrise:daily.sunrise?.[i]?.slice(11,16), sunset:daily.sunset?.[i]?.slice(11,16)};
}

const sayTime = time => Number(time.slice(0,2)) + "시 " + Number(time.slice(3)) + "분";
export async function weatherReport(options) {
  const {kind,place,day,clock,range} = options;
  try {
    const {current, daily} = await forecast(options);
    const week = daily.time.slice(0,7).map((_,i) => dailyData(daily,i,clock.date));
    const selected = week[day];
    if (!selected) return unavailable(options);
    const {date,when,high,low,sunrise,sunset} = selected;
    const live = {kind,place,day,...selected};
    if (kind === "sun") {
      if (!sunrise || !sunset) return unavailable(options);
      return {answer:place + " " + when + " 일출은 " + sayTime(sunrise) + ", 일몰은 " + sayTime(sunset) + "입니다.",live};
    }
    live.week = week.filter(Boolean);
    if (range) {
      const days = range === "weekend" ? live.week.filter(d => [0,6].includes(new Date(d.date+"T00:00Z").getUTCDay())) : live.week;
      if (!days.length) return unavailable(options);
      const summary = range === "weekend" ? days.map(d => d.when + " " + d.label).join(", ") :
        "앞으로 " + days.length + "일 동안 최저 " + degrees(Math.min(...days.map(d => d.low))) +
        ", 최고 " + degrees(Math.max(...days.map(d => d.high)));
      return {answer:place + " 예보입니다. " + summary + "입니다.",live:{kind,place,day,range,week:days}};
    }
    let answer = place + " " + when + " 예보는 " + live.label + "입니다. ";
    if (day === 0) {
      const temperature = current.temperature_2m;
      const condition = description.get(current.weather_code);
      if (!Number.isFinite(temperature) || !condition) return unavailable(options);
      Object.assign(live, condition, {at:current.time.slice(11,16), temperature, feels:current.apparent_temperature,
        humidity:current.relative_humidity_2m, wind:current.wind_speed_10m});
      if (current.is_day === 0 && live.icon === "sun") live.icon = "moon";
      answer = place + " 현재 날씨는 " + live.label + ", 기온은 " + degrees(temperature) + "입니다. ";
      if (Number.isFinite(live.feels)) answer += "체감온도는 " + degrees(live.feels) + "입니다. ";
    }
    answer += "최저 " + degrees(low) + ", 최고 " + degrees(high) + "입니다.";
    if (live.rain != null) answer += " 하루 중 가장 높은 강수 확률은 " + live.rain + "%입니다.";
    return {answer,live};
  } catch { return unavailable(options); }
}
