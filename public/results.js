function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const cloud = "M7 18a5 5 0 0 1-1-9.9A6 6 0 0 1 17.6 9a4.5 4.5 0 1 1 .4 9Z";
const paths = {
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5",
  moon: "M20.5 14.2A9 9 0 0 1 9.8 3.5 9 9 0 1 0 20.5 14.2Z",
  cloud,
  rain: "M6 14A4 4 0 0 1 6 6a6 6 0 0 1 11.5.2A4 4 0 1 1 18 14M9 16l-2 4m6-4-2 5m6-5-2 4",
  snow: "M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3m-6 16 3-3 3 3M3 11l4-2-1-4m-3 8 4 2-1 4m15-8-4-2 1-4m3 8-4 2 1 4",
  fog: "M4 6h16M2 10h14m3 0h3M6 14h15M3 18h15",
  storm: "M6 15a4 4 0 1 1 0-8A6 6 0 0 1 17.5 7a4 4 0 1 1 .5 8M13 11l-4 6h5l-3 5"
};
function symbol(icon) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg"), path = document.createElementNS(ns,"path");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("class","sky " + icon);
  svg.setAttribute("aria-hidden","true");
  path.setAttribute("d",paths[icon] || cloud);
  svg.append(path);
  return svg;
}

function source(kind) {
  const links = el("div","credit");
  function link(title, href) {
    const anchor = el("a","",title);
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    if (links.childElementCount) links.append(" · ");
    links.append(anchor);
  }
  if (kind !== "time") link("Open-Meteo", "https://open-meteo.com/");
  if (kind === "air") link("CAMS ENSEMBLE","https://atmosphere.copernicus.eu/");
  link("GeoNames", "https://www.geonames.org/");
  link("CC BY 4.0","https://creativecommons.org/licenses/by/4.0/");
  links.append(" · 요약");
  return links;
}

function weekTable(days) {
  const table = el("table","week");
  const head = table.createTHead().insertRow();
  for (const label of ["날짜","날씨","최저 / 최고","강수 확률"]) head.append(el("th","",label));
  const body = table.createTBody();
  for (const d of days) {
    const row = body.insertRow();
    const weekday = "일월화수목금토"[new Date(d.date + "T00:00Z").getUTCDay()];
    row.insertCell().textContent = Number(d.date.slice(5,7)) + "/" + Number(d.date.slice(8)) + " " + weekday;
    row.insertCell().append(symbol(d.icon), d.label);
    row.insertCell().append(el("span","low", d.low + "°"), " / ", el("span","high", d.high + "°"));
    row.insertCell().textContent = d.rain == null ? "–" : d.rain + "%";
  }
  return table;
}

function metrics(card, pairs) {
  const grid = el("div","metrics");
  for (const [name,value] of pairs) {
    const item = el("div","metric",name);
    item.append(el("b","",value));
    grid.append(item);
  }
  card.append(grid);
}

export function resultCard(data) {
  const {kind, place, date, range, week, at, when} = data;
  const card = el("section","result " + kind);
  if (kind === "search") {
    card.append(el("div","result-label","웹 검색 · Exa"));
    for (const {title,url,date} of data.sources) {
      const link = el("a","source");
      link.href = url;
      if (link.protocol !== "https:") continue;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.append(el("b","",title), el("span","",link.hostname + (date ? " · " + date : "")));
      card.append(link);
    }
    return card;
  }
  if (kind === "math") {
    card.append(el("div","result-label", data.expression + " ="), el("strong","value",data.result));
    return card;
  }
  if (!place || (!date && !week) || data.unavailable) return null;
  let caption = place + " · " + date;
  if (at) caption += " " + at + " 기준";
  else if (when) caption += " " + when;
  if (range) caption = place + (range === "weekend" ? " · 주말 예보" : " · 주간 예보");
  card.append(el("div","result-label",caption));
  if (data.localTime) card.append(el("div","", "현재 현지 시각 " + data.localTime));
  if (kind === "time") {
    card.append(el("strong","value",data.time), el("div","result-label",data.zone));
  } else if (kind === "air") {
    metrics(card, [["미세먼지 PM10", data.pm10], ["초미세먼지 PM2.5", data.pm25]]);
    card.append(el("div","result-label","모델 추정 농도 (µg/m³)"));
  } else if (kind === "sun") {
    metrics(card, [["일출", data.sunrise],["일몰", data.sunset]]);
  } else if (kind === "weather" && range) {
    card.append(weekTable(week));
  } else if (kind === "weather") {
    const main = el("div","conditions");
    main.append(symbol(data.icon));
    if (data.temperature != null) main.append(el("strong","value",data.temperature + "°C"));
    main.append(el("b","",data.label));
    card.append(main, el("div","", "최저 " + data.low + "°  /  최고 " + data.high + "°"));
    const items = [["체감", data.feels,"°"], ["습도", data.humidity,"%"], ["풍속",data.wind,"m/s"], ["최대 강수 확률",data.rain,"%"]]
      .filter(([,v]) => Number.isFinite(v)).map(([k,v,u]) => [k,v+u]);
    if (items.length) metrics(card, items);
    if (week.length > 1) {
      const details = el("details","more");
      details.append(el("summary","", week.length + "일 예보"), weekTable(week));
      card.append(details);
    }
  } else return null;
  card.append(source(kind));
  return card;
}
