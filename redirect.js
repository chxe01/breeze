export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Keep in-progress conversations working in tabs opened before the move.
    if (url.pathname.startsWith("/api/")) return env.BREEZE.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    url.host = "breeze.voice-ai-ko.workers.dev";
    url.protocol = "https:";
    return Response.redirect(url.href, 308);
  }
};
