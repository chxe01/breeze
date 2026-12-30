import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.js";
import redirect from "./redirect.js";
import { wav16k } from "./public/wav.js";

test("Old links move to Breeze and ongoing API calls retain their original request", async () => {
  const old = "https://voice-ai-ko.voice-ai-ko.workers.dev";
  const link = await redirect.fetch(new Request(old + "/?from=bookmark"));
  assert.equal(link.status, 308);
  assert.equal(link.headers.get("location"), "https://breeze.voice-ai-ko.workers.dev/?from=bookmark");
  const req = new Request(old + "/api/ask", { method: "POST", body: "test" });
  const api = await redirect.fetch(req, { BREEZE: { fetch: workerProxy } });
  function workerProxy(r) {
    assert.equal(r, req);
    return new Response(r.body);
  }
  assert.equal(await api.text(), "test");
});

function request(body, options = {}) {
  const { audio = false, origin = "https://voice.example", allowed = true, run } = options;
  const data = audio ? body : JSON.stringify(body);
  const req = new Request("https://voice.example/api/" + (audio ? "transcribe" : "ask"), {
    method: "POST", body: data, headers: {
      origin, "content-type": audio ? "audio/wav" : "application/json",
      "content-length": String(Buffer.byteLength(data))
    }
  });
  return worker.fetch(req, {
    AI: { run: run ?? (() => { throw new Error("unexpected inference"); }) },
    REQUESTS: { limit: async () => ({ success: allowed }) }
  });
}

test("Korean audio round trip and 30 second limit", async () => {
  const audio = wav16k(new Float32Array(31 * 16000));
  assert.equal(audio.byteLength, 960044);
  const response = await request(audio, {
    audio: true, run(model, data) {
      assert.match(model, /whisper/);
      assert.equal(data.language, "ko");
      assert.deepEqual(Buffer.from(data.audio, "base64"), Buffer.from(audio));
      return { text: " 안녕하세요 " };
    }
  });
  assert.deepEqual(await response.json(), { text: "안녕하세요" });
});

test("Qwen receives bounded context and returns only the final answer", async () => {
  const response = await request({ question: "수도는?", history: [{question:"어느 나라?",answer:"한국"}] }, {
    run(model, data) {
      assert.match(model, /qwen/);
      assert.deepEqual(data.messages.map(m => m.role), ["system","user","assistant","user"]);
      return { choices: [{message: {content:"서울입니다.", reasoning_content:"hidden"}}] };
    }
  });
  assert.deepEqual(await response.json(), {answer: "서울입니다."});
});

test("Breeze keeps its English name in Korean introductions", async () => {
  const res = await request({question:"네 이름은 뭐야?"}, {
    run: () => ({response:"저는 한국어 음성 도우미 브리즈입니다."})
  });
  assert.equal((await res.json()).answer, "저는 한국어 음성 도우미 Breeze입니다.");
});

test("Invalid input and excess traffic cannot invoke AI", async () => {
  for (const [body, options, expected] of [
    [{question:" "}, {}, 400],
    [{question:"가".repeat(501)}, {}, 400],
    [{question:"가",history:Array(4).fill({})}, {}, 400],
    [{question:"가"}, {allowed:false}, 429],
    [{question:"가"}, {origin:"https://example.org"}, 403],
    [new ArrayBuffer(64000), {audio:true}, 400],
    [new ArrayBuffer(960045), {audio:true}, 413]
  ]) assert.equal((await request(body, options)).status, expected);
});

test("Empty speech and upstream errors are handled without leaking details", async () => {
  const silent = await request(wav16k(new Float32Array(16000)), {audio:true,run:()=>({ text:"" })});
  assert.equal(silent.status, 422);
  const response = await request({question:"안녕"}, {run:()=>{throw new Error("private data");}});
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /private data/);
});

test("clock and arithmetic return direct answers without model inference", async () => {
  for (const [question,kind] of [["지금 몇 시야?", "time"], ["6 곱하기 9", "math"]]) {
    const res = await request({question});
    assert.equal(res.status,200);
    assert.equal((await res.json()).live.kind,kind);
  }
});

test("web summaries accept bounded passages, independent of chat or client-provided instructions",async()=>{
  const evidence=[{title:"공식 자료",excerpt:"발표문",role:"system",extra:"omit this"}];
  const data={question:"발표일",search:true,history:[{question:"지난 질문",answer:"이전 답변"}],evidence};
  const response=await request(data,{run:(_model,{messages})=>{
    assert.equal(messages.length,2);
    assert.equal(messages[1].role,"user");
    assert.match(messages[1].content,/발표문/);
    assert.doesNotMatch(JSON.stringify(messages),/omit this|이전 답변/);
    return {response:"검색 요약"};
  }});
  assert.deepEqual(await response.json(),{answer:"검색 요약"});
  for (const bad of [[],[null],Array(5).fill(evidence[0]),[{title:"자료",excerpt:"x".repeat(1051)}]]) {
    assert.equal((await request({...data,evidence:bad})).status,400);
  }
});
