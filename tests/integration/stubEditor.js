import http from "node:http";

export class StubEditor {
  url = "";
  pairingCodes = new Set(["PAIRCODE1"]);
  sessions = new Map();
  lastTurn = null;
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
    if ((req.method || "GET").toUpperCase() !== "GET") {
      this.#json(res, 405, { error: "Fantasy Grounds adapter is GET-only." });
      return;
    }

    if (url.pathname === "/api/fantasygrounds/bind") {
      const pairing = url.searchParams.get("pairing_token") || "";
      const worldId = url.searchParams.get("world_id") || "";
      if (!this.pairingCodes.has(pairing) || !worldId) {
        this.#json(res, 401, { error: "Invalid or expired pairing token." });
        return;
      }
      this.pairingCodes.delete(pairing);
      const sessionToken = "session-" + worldId;
      this.sessions.set(sessionToken, { campaign_id: "fg_dev", world_id: worldId });
      this.#json(res, 200, {
        session_token: sessionToken,
        campaign_id: "fg_dev",
        world_id: worldId,
      });
      return;
    }

    const session = this.sessions.get(url.searchParams.get("session_token") || "");
    if (!session) {
      this.#json(res, 401, { error: "Valid Fantasy Grounds session required." });
      return;
    }

    if (url.pathname === "/api/fantasygrounds/npcs") {
      this.#json(res, 200, { npcs: [{ id: "innkeeper", name: "Innkeeper", role: "Innkeeper" }] });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/knowledge") {
      this.#json(res, 200, {
        knowledge: [{ title: "Tavern rumor", body: "The cellar is locked." }],
        threads: [],
        clocks: [],
      });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/npc-turn") {
      this.lastTurn = {
        npc_id: url.searchParams.get("npc_id"),
        player_id: url.searchParams.get("player_id"),
        text: url.searchParams.get("text"),
      };
      this.#json(res, 200, { dialogue_text: "Welcome in.", npc_name: "Innkeeper" });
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
