import test from "node:test";
import assert from "node:assert/strict";
import { Utterance } from "./public/utterance.js";
import { qwenVoice } from "./public/speech.js";
import { searchQuery, webAnswer } from "./public/search.js";

function audioTurn(rate = 48000) {
  const detector = new Utterance(rate);
  function feed(seconds, volume = 0) {
    const frame = new Float32Array(rate / 50).fill(volume);
    const events = [];
    for (let i=0;i<Math.round(seconds*50);i++) {
      const event = detector.push(frame);
      if (event) events.push(event);
    }
    return events;
  }
  return {detector,feed};
}

test("speech must precede three continuous seconds of silence, shorter pauses reset", () => {
  for (const rate of [16000,44100,48000]) {
    const {detector,feed}=audioTurn(rate);
    assert.deepEqual(feed(5,0.001),[]);
    assert.deepEqual(feed(0.5,0.1),["speech"]);
    assert.deepEqual(feed(2.98),[]);
    assert.deepEqual(feed(0.6,0.05),[]);
    assert.deepEqual(feed(2.98),[]);
    assert.deepEqual(feed(0.02),["audio"]);
    assert.deepEqual(feed(4),[]);
    assert.ok(detector.samples().length > rate*4);
    assert.ok(detector.samples().length < rate*5);
    detector.reset();
    assert.deepEqual(feed(4),[]);
  }
});

test("empty or click-only sessions time out without an upload",()=>{
  const {feed}=audioTurn();
  assert.deepEqual(feed(0.04,0.5),[]);
  assert.deepEqual(feed(30),["timeout"]);
});

test("a late start preserves pre-roll and keeps captured audio at most 30s",()=>{
  const {detector,feed}=audioTurn();
  feed(25);
  assert.deepEqual(feed(31,0.04),["speech","audio"]);
  assert.equal(detector.samples().length,30*48000);
  assert.equal(detector.samples()[0],0);
  assert.ok(detector.samples().at(-1)>0);
});

test("web search uses the button, Korean voice commands or a request for news",()=>{
  for (const q of ["한글날 유래를 검색해 줘","웹 검색 한글날 유래","한글날 유래 웹 검색해줘","웹에서 한글날 유래 찾아줘"]) {
    assert.equal(searchQuery(q),"한글날 유래");
  }
  assert.equal(searchQuery("서울 날씨"),null);
  assert.equal(searchQuery("서울 날씨",true),"서울 날씨");
  assert.equal(searchQuery("오늘 주요 뉴스"),"오늘 주요 뉴스");
  assert.equal(searchQuery("검색 엔진의 동작을 설명해 줘"),null);
});

test("web results are bounded and carry only verified HTTPS schemes to the UI",async()=>{
  const text = ["https://example.com/story","javascript:alert(1)","https://example.com/story","https://user:pass@test.example/story"]
    .map(url=>["Title: 출처","URL: "+url,"Published: 2026-12-29T10:00Z","Highlights:","검색 자료"].join("\n")).join("\n---\n");
  const result=await webAnswer("연말 뉴스",async evidence=>{
    assert.deepEqual(evidence,[{title:"출처",date:"2026-12-29",excerpt:"검색 자료"}]);
    return "답변";
  }, async (url,params)=>{
    assert.equal(url,"https://mcp.exa.ai/mcp");
    assert.equal(JSON.parse(params.body).params.arguments.query,"연말 뉴스");
    return new Response("event: message\ndata: "+JSON.stringify({result:{content:[{type:"text",text}]}})+"\n\n");
  });
  assert.deepEqual(result.live.sources,[{title:"출처",date:"2026-12-29",url:"https://example.com/story"}]);
  assert.equal(result.answer,"답변");
});
test("no ungrounded answer when search fails",async()=>{
  let calls=0;
  for(const fetcher of [async()=>new Response("",{status:429}),async()=>Response.json({result:{content:[]}})]) {
    const result=await webAnswer("주요 뉴스",()=>{ calls++; },fetcher);
    assert.match(result.answer,/없어요|못했어요|한도/);
  }
  assert.equal(calls,0);
});
test("Qwen requests the Korean 1.7B Sohee preset and downloads only the returned same-origin WAV",async()=>{
  const host="https://qwen-qwen3-tts.hf.space";
  const endpoint=host+"/gradio_api/queue/join";
  const id="a".repeat(32);
  let calls=0;
  function api(origin) {
    return async (url,opt)=>{
      calls++;
      assert.equal(opt.credentials,"omit");
      if (url === host+"/config") return Response.json({dependencies:[{api_name:"generate_custom_voice",id:2}]});
      if (url === endpoint) {
        const {data}=JSON.parse(opt.body);
        assert.deepEqual(data.slice(0,3),["안녕하세요","Korean","Sohee"]);
        assert.equal(data[4],"1.7B");
        return Response.json({event_id:id});
      }
      if (url.startsWith(host+"/gradio_api/queue/data?session_hash=")) {
        const event = {msg:"process_completed",event_id:id,success:true,output:{data:[{url:origin+"/gradio_api/file=/tmp/test.wav"}]}};
        return new Response("data: "+JSON.stringify(event)+"\n\n");
      }
      assert.equal(url,host+"/gradio_api/file=/tmp/test.wav");
      return new Response(new Uint8Array(75));
    };
  }
  assert.equal((await qwenVoice("안녕하세요",undefined,api(host))).byteLength,75);
  await assert.rejects(qwenVoice("안녕하세요",undefined,api("https://other.example")));
  assert.equal(calls,7);
});
test("Qwen quota error in HTTP 200 stream is identified before downloading audio",async()=>{
  const responses=[
    Response.json({dependencies:[{api_name:"generate_custom_voice",id:2}]}),
    Response.json({event_id:"job"}),
    new Response('data: {"msg":"process_completed","event_id":"job","success":false,"output":{"error":"ZeroGPU quota exceeded"}}\n\n')
  ];
  await assert.rejects(qwenVoice("안녕하세요",undefined,async()=>responses.shift()),
    e=>e.constructor.name==="QuotaError");
  assert.equal(responses.length,0);
});
