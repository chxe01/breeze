import assert from "node:assert/strict";
import test from "node:test";
import jsQR from "jsqr";
import { makeQR, MicRoom, openMic } from "./mic-room.js";

const origin = "https://breeze.voice-ai-ko.workers.dev";

test("QR decodes to a same-origin mobile page, with a fragment-only invitation", () => {
  const id = "ab32de0f".repeat(8);
  const rows = makeQR(origin, id);
  const width = rows.length * 6;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y=0; y<width; y++) for (let x=0; x<width; x++) {
    if (rows[Math.floor(y/6)][Math.floor(x/6)] === "1") {
      const at = (y*width+x)*4;
      pixels.fill(0, at, at+3);
    }
  }
  assert.equal(jsQR(pixels,width,width)?.data, origin + "/phone#" + id);
});

test("Invalid origins, ordinary requests and missing invitations cannot open a room", async () => {
  const url = origin + "/api/mic/phone";
  const headers = { Upgrade:"websocket", Origin:origin, "Sec-WebSocket-Protocol":"breeze-mic-v1" };
  assert.equal((await openMic(new Request(url), {})).status, 426);
  assert.equal((await openMic(new Request(url, {headers}), {})).status, 400);
  assert.equal((await openMic(new Request(url, {headers:{...headers,Origin:"https://other.example"}}), {})).status, 403);
});

function peers() {
  const socket = data => ({
    readyState:1, messages:[], deserializeAttachment: () => data,
    send(message) { this.messages.push(JSON.parse(message)); },
    close(code) { this.readyState=3; this.code=code; }
  });
  const pc = socket({paired:true, expires:Date.now()+10000}), phone = socket({phone:true});
  const room = new MicRoom({getWebSockets: tag => tag === "pc" ? [pc] : tag === "phone" ? [phone] : [pc,phone]});
  return { pc, phone, room };
}
test("Only the question goes to the PC, only acknowledgements go back", () => {
  const {pc,phone,room}=peers();
  room.webSocketMessage(phone, JSON.stringify({type:"question",text:" 서울 날씨 ",extra:true}));
  room.webSocketMessage(pc, JSON.stringify({type:"done",text:"private answer"}));
  assert.deepEqual(pc.messages,[{type:"question",text:"서울 날씨"}]);
  assert.deepEqual(phone.messages,[{type:"done"}]);
  room.webSocketMessage(pc, '{"type":"listening"}');
  assert.equal(phone.code,4002);
});
test("Used and expired invitations cannot join, and sessions close together", async () => {
  const {pc,phone,room}=peers();
  const req=new Request(origin+"/api/mic/phone");
  assert.equal((await room.fetch(req)).status,410);
  pc.deserializeAttachment=()=>({paired:false, expires:Date.now()-1});
  assert.equal((await room.fetch(req)).status,410);
  await room.alarm();
  assert.equal(phone.code,4001);
  assert.equal(pc.code,4001);
});
