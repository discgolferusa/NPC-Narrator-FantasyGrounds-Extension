import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadProtocol } from "../helpers/lua.js";
import { StubEditor } from "./stubEditor.js";

describe("layer 1 stub editor contract", () => {
  let editor;
  let lua;

  beforeAll(async () => {
    editor = new StubEditor();
    await editor.start();
    lua = await loadProtocol();
  });

  afterAll(async () => {
    lua?.global.close();
    await editor?.stop();
  });

  it("binds, lists NPCs, and runs a GET npc-turn using the extension URL helpers", async () => {
    const bindPath = await lua.doString('return NpcNarratorProtocol.bindPath("PAIRCODE1", "fg-world")');
    const bind = await fetch(editor.url + bindPath);
    expect(bind.status).toBe(200);
    const bound = await bind.json();
    expect(bound.session_token).toBeTruthy();

    const npcsPath = await lua.doString(
      `return NpcNarratorProtocol.sessionPath("npcs", ${JSON.stringify(bound.session_token)})`,
    );
    const npcs = await fetch(editor.url + npcsPath);
    expect(npcs.status).toBe(200);
    const catalog = await npcs.json();
    expect(catalog.npcs[0].id).toBe("innkeeper");

    const talkPath = await lua.doString(
      `return NpcNarratorProtocol.talkPath(${JSON.stringify(bound.session_token)}, "innkeeper", "gm", "Hello there", { visibility = "whisper", location_id = "tavern" })`,
    );
    const turn = await fetch(editor.url + talkPath);
    expect(turn.status).toBe(200);
    const reply = await turn.json();
    expect(reply.dialogue_text).toBe("Welcome in.");
    expect(reply.narration_text).toBe("The room goes quiet.");
    expect(editor.lastTurn).toEqual({
      npc_id: "innkeeper",
      player_id: "gm",
      text: "Hello there",
      visibility: "whisper",
      location_id: "tavern",
    });

    const eventsPath = await lua.doString(
      `return NpcNarratorProtocol.eventsPath(${JSON.stringify(bound.session_token)}, 0)`,
    );
    const events = await fetch(editor.url + eventsPath);
    expect(events.status).toBe(200);
    const payload = await events.json();
    expect(payload.events[0].type).toBe("campaignText");

    const unbindPath = await lua.doString(
      `return NpcNarratorProtocol.unbindPath(${JSON.stringify(bound.session_token)})`,
    );
    const unbind = await fetch(editor.url + unbindPath);
    expect(unbind.status).toBe(200);
  });
});
