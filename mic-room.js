import { encode } from "uqr";

const INVITE_TTL = 2 * 60_000;
const SESSION_TTL = 60 * 60_000;
const protocol = "breeze-mic-v1";

export function makeQR(origin, id) {
  // A fragment is never included in the HTTP request for the phone page.
  const { data } = encode(origin + "/phone#" + id, { ecc: "M", border: 4 });
  return data.map(row => row.map(cell => cell ? "1" : "0").join(""));
}

export async function openMic(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return new Response(null, { status: 426 });
  }
  if (request.headers.get("Origin") !== url.origin) return new Response(null, {status:403});
  const [version, invite, ...other] = (request.headers.get("Sec-WebSocket-Protocol") || "").split(/,\s*/);
  const phone = url.pathname === "/api/mic/phone";
  if (version !== protocol || other.length || (phone ? !/^[a-f0-9]{64}$/.test(invite) : invite !== undefined)) {
    return new Response(null, {status:400});
  }
  const {success} = await env.PAIR_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "local" });
  if (!success) return new Response(null, {status:429});
  // A desktop always gets a fresh, random room. No client can re-open a particular desktop.
  let id;
  try {
    id = phone ? env.MIC_ROOMS.idFromString(invite) : env.MIC_ROOMS.newUniqueId();
  } catch {
    return new Response(null, {status:404});
  }
  return env.MIC_ROOMS.get(id).fetch(request);
}

function send(socket, type, data = {}) {
  if (socket?.readyState === 1) socket.send(JSON.stringify({type, ...data}));
}

// Only connected sockets and an expiry alarm survive hibernation. No audio or chat is stored.
export class MicRoom {
  constructor(ctx) {
    this.ctx = ctx;
  }

  socket(tag) {
    return this.ctx.getWebSockets(tag).find(ws => ws.readyState === 1);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const phone = url.pathname === "/api/mic/phone";
    const host = this.socket("pc");
    const previous = host?.deserializeAttachment();
    if (phone && (!host || previous.paired || previous.expires <= Date.now())) {
      return new Response(null, { status:410 });
    }
    if (!phone && host) return new Response(null, {status:409});

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [phone ? "phone" : "pc"]);
    const expires = Date.now() + (phone ? SESSION_TTL : INVITE_TTL);
    const state = { paired:phone, expires };
    if (phone) {
      host.serializeAttachment(state);
      server.serializeAttachment({ phone:true });
      send(host, "paired");
      send(server, "paired");
    } else {
      server.serializeAttachment(state);
      send(server, "invite", { rows:makeQR(url.origin, this.ctx.id.toString()), seconds:INVITE_TTL/1000 });
    }
    await this.ctx.storage.setAlarm(expires);
    return new Response(null, { status:101, webSocket:client, headers:{ "Sec-WebSocket-Protocol":protocol } });
  }

  webSocketMessage(ws, message) {
    const pc = this.socket("pc"), phone = this.socket("phone");
    if (!pc || pc.deserializeAttachment().expires <= Date.now()) return this.end(4001, "expired");
    if (!phone || typeof message !== "string" || message.length > 4096) return this.end(4002, "invalid");
    let packet;
    try { packet = JSON.parse(message); } catch { return this.end(4002, "invalid"); }
    const type = packet?.type;
    if (ws.deserializeAttachment().phone) {
      if (["listening","idle","transcribing"].includes(type)) return send(pc, type);
      if (type === "question" && typeof packet.text === "string") {
        const text = packet.text.trim();
        if (text && text.length <= 500) return send(pc, "question", { text });
      }
    } else if (["accepted","done","busy","failed"].includes(type)) {
      return send(phone, type);
    }
    this.end(4002, "invalid");
  }

  end(code, reason) {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState === 1) socket.close(code, reason);
    }
  }

  webSocketClose() { this.end(1000, "disconnected"); }
  webSocketError() { this.end(4003, "disconnected"); }

  async alarm() {
    const expiry = this.socket("pc")?.deserializeAttachment().expires;
    if (expiry > Date.now()) return this.ctx.storage.setAlarm(expiry);
    this.end(4001, "expired");
  }
}
