// Search only the current request. The MCP server never receives conversation history.
export function searchQuery(question, selected = false) {
  const text = question.trim().replace(/[.!?。？！]+$/, "");
  const prefix = /^(?:(?:브리즈|Breeze)야?\s*)?(?:웹\s*서치|웹\s*검색|인터넷\s*검색|검색(?!\s*(?:엔진|기능|기록|방법)))(?:해\s*(?:줘|주세요))?(?:\s*[:：]|\s+|$)/i;
  const suffix = /\s*(?:을|를)?\s*(?:(?:인터넷|웹|구글)(?:에서|으로)?\s*)?(?:좀\s*)?(?:(?:검색|서치)(?:해)?|찾아(?:봐|보)?)\s*(?:줘요?|주세요|줄래요?|봐)?$/;
  const explicit = /(?:웹|인터넷|구글)(?:에서|으로)?.{0,160}(?:검색|서치|찾아)|(?:검색|서치)해\s*(?:줘|주세요|봐|줄래|$)|찾아\s*봐/.test(text);
  const news = /(?:오늘|최근|최신|지금|실시간).{0,32}(?:뉴스|소식|헤드라인)|(?:주요|최신)\s*뉴스/.test(text);
  if (!selected && !prefix.test(text) && !explicit && !news) return null;
  return text.replace(prefix,"").replace(suffix,"").replace(/^(?:인터넷|웹|구글)에서\s*/,"").trim();
}

export function parseResults(raw) {
  const line = raw.split(/\r?\n/).find(s => s.startsWith("data:") && s.includes('"result"'));
  const {result} = JSON.parse(line ? line.slice(5) : raw);
  if (!result || result.isError || !Array.isArray(result.content)) throw new Error("Search unavailable");
  const sources = [];
  for (const item of result.content) {
    if (item.type !== "text" || typeof item.text !== "string") continue;
    for (const block of item.text.replace(/\r/g,"").split(/\n---\n(?=\s*Title:)/)) {
      const match = block.trim().match(/^Title:\s*([^\n]+)\nURL: *(\S+)\n([\s\S]+)$/);
      if (!match || match[2].length > 2048) continue;
      let url;
      try { url = new URL(match[2]); } catch { continue; }
      if (url.protocol !== "https:" || url.username || url.password || sources.some(s=>s.url===url.href)) continue;
      const date = match[3].match(/^Published: (\d{4}-\d\d-\d\d)/m)?.[1];
      const excerpt = match[3].replace(/^(?:Published|Author):.*$/gm,"").replace(/^(?:Highlights|Text):/gm,"")
        .replace(/\s+/g," ").trim().slice(0,1050);
      if (!excerpt) continue;
      sources.push({title:match[1].trim().slice(0,130),url:url.href,date,excerpt});
      if (sources.length === 4) return sources;
    }
  }
  return sources;
}

export async function webAnswer(query, summarize, fetcher = fetch, signal) {
  if (!query) return {answer:"어떤 내용을 검색할까요? 검색어와 함께 말씀해 주세요."};
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
  let results;
  try {
    const response = await fetcher("https://mcp.exa.ai/mcp", {
      method:"POST", credentials:"omit", referrerPolicy:"no-referrer",
      signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(14000)]) : AbortSignal.timeout(14000),
      headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
      body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{
        name:"web_search_exa", arguments:{query,numResults:4,
          objective:today + " 기준 질문에 관련된 공식 자료와 신뢰할 만한 한국어 출처를 우선하세요. 최신 정보가 필요하면 보도 날짜에 주의하세요."}
      }})
    });
    if (response.status === 429) return {answer:"웹 검색 사용 한도에 도달했어요. 잠시 후 다시 검색해 주세요."};
    if (!response.ok) throw new Error("Search unavailable");
    results = parseResults(await response.text());
  } catch {
    signal?.throwIfAborted();
    return {answer:"지금 웹 검색에 연결할 수 없어요. 잠시 후 다시 검색해 주세요."};
  }
  if (!results.length) return {answer:"관련된 웹 자료를 찾지 못했어요. 검색어를 조금 바꿔 보세요."};
  const live = {kind:"search", sources:results.map(({title,url,date})=>({title,url,date}))};
  let answer;
  try {
    answer = await summarize(results.map(({title,date,excerpt})=>({title,date,excerpt})));
  } catch { /* The source links are still useful when summarization fails. */ }
  signal?.throwIfAborted();
  return {answer:answer || "웹 자료를 찾았지만 요약을 만들지 못했어요. 위의 출처에서 확인해 주세요.",live};
}
