import http from "node:http";

export class StubEditor {
  url = "";
  pairingCodes = new Set(["PAIRCODE1"]);
  sessions = new Map();
  lastTurn = null;
  events = [];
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

    if (url.pathname === "/api/fantasygrounds/unbind") {
      this.sessions.delete(url.searchParams.get("session_token") || "");
      this.#json(res, 200, { ok: true, campaign_id: session.campaign_id });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/npcs") {
      this.#json(res, 200, { npcs: [{ id: "innkeeper", name: "Innkeeper", role: "Innkeeper" }] });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/locations") {
      this.#json(res, 200, { locations: [{ id: "tavern", name: "Tavern" }] });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/party/characters") {
      this.#json(res, 200, { characters: [{ id: "marta", name: "Marta" }] });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/scene/access") {
      this.#json(res, 200, { allowed: true, player_id: url.searchParams.get("player_id") });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/knowledge") {
      this.#json(res, 200, {
        knowledge: [{ name: "Tavern rumor", player_text: "The cellar is locked." }],
        threads: [{ name: "Missing caravan", player_text: "Find the wagons." }],
        clocks: [{ name: "Alarm", filled: 1, size: 4, player_text: "Guards stir." }],
      });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/events") {
      const after = Number(url.searchParams.get("after") || "0");
      this.#json(res, 200, { events: this.events.filter((event) => event.seq > after) });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/npcs/create") {
      this.#json(res, 200, { id: "new_npc", name: url.searchParams.get("name"), campaign_id: session.campaign_id });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/locations/create") {
      this.#json(res, 200, { id: "new_location", name: url.searchParams.get("name"), campaign_id: session.campaign_id });
      return;
    }
    if (url.pathname === "/api/fantasygrounds/npc-turn") {
      this.lastTurn = {
        npc_id: url.searchParams.get("npc_id"),
        player_id: url.searchParams.get("player_id"),
        text: url.searchParams.get("text"),
        visibility: url.searchParams.get("visibility"),
        location_id: url.searchParams.get("location_id"),
      };
      this.events.push({
        seq: this.events.length + 1,
        type: "campaignText",
        payload: { dialogue_text: "Welcome in.", npc_name: "Innkeeper", visibility: this.lastTurn.visibility || "chat" },
      });
      this.#json(res, 200, {
        narration_text: "The room goes quiet.",
        dialogue_text: "Welcome in.",
        npc_name: "Innkeeper",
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
