import http from "node:http";

export class StubMiddleware {
  url = "";
  lastNpcTurn = null;
  #server = null;

  async start() {
    this.#server = http.createServer((req, res) => {
      void this.#handle(req, res);
    });
    await new Promise((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    const address = this.#server.address();
    this.url = `http://127.0.0.1:${address.port}`;
    return this.url;
  }

  async stop() {
    await new Promise((resolve) => this.#server?.close(() => resolve()) ?? resolve());
    this.#server = null;
  }

  async #handle(req, res) {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const method = (req.method || "GET").toUpperCase();
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = {};
    if (raw.trim()) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = {};
      }
    }

    if (method === "GET" && url.pathname === "/health") {
      this.#json(res, 200, { ok: true });
      return;
    }
    if (method === "GET" && url.pathname === "/party/characters") {
      this.#json(res, 200, { characters: [{ id: "marta", name: "Marta" }] });
      return;
    }
    if (method === "GET" && url.pathname === "/scene/access") {
      this.#json(res, 200, { allowed: true, player_id: url.searchParams.get("player_id") });
      return;
    }
    if (method === "POST" && url.pathname === "/npc-turn") {
      this.lastNpcTurn = body;
      this.#json(res, 200, {
        narration_text: "The room goes quiet.",
        dialogue_text: "Welcome in.",
        npc_name: "Innkeeper",
        npc_id: body.npc_id ?? "innkeeper",
        player_id: body.player_id,
        player_text: body.text,
        visibility: body.visibility ?? "chat",
      });
      return;
    }
    this.#json(res, 404, { error: "not found" });
  }

  #json(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) });
    res.end(payload);
  }
}
