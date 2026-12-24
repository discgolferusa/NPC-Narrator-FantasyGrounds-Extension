import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadProtocol } from "../helpers/lua.js";
import {
  hasLocalFantasyGrounds,
  hasLocalYamlEditor,
  isLayer2Required,
  missingEditorMessage,
  missingFantasyGroundsMessage,
} from "./gate.js";
import { startLocalEditor } from "./localEditor.js";

const hasFg = hasLocalFantasyGrounds();
const hasEditor = hasLocalYamlEditor();

if ((!hasFg || !hasEditor) && isLayer2Required()) {
  describe("layer 2 yaml editor contract", () => {
    it("requires Fantasy Grounds and a local Yaml Editor checkout", () => {
      throw new Error(!hasFg ? missingFantasyGroundsMessage() : missingEditorMessage());
    });
  });
}

describe.skipIf(!hasFg || !hasEditor)("layer 2 yaml editor contract", () => {
  let editor;
  let lua;

  beforeAll(async () => {
    editor = await startLocalEditor();
    lua = await loadProtocol();
  }, 180_000);

  afterAll(async () => {
    lua?.global.close();
    await editor?.stop();
  });

  it("pairs in the editor, then binds, lists NPCs, and talks through the GET adapter", async () => {
    const pairing = await editor.createPairing();
    const bindPath = await lua.doString(
      `return NpcNarratorProtocol.bindPath(${JSON.stringify(pairing)}, "fg-world")`,
    );
    const bind = await fetch(editor.url + bindPath);
    expect(bind.status).toBe(200);
    const bound = await bind.json();
    expect(bound.campaign_id).toBe("fg_dev");
    expect(bound.session_token).toBeTruthy();

    const npcsPath = await lua.doString(
      `return NpcNarratorProtocol.sessionPath("npcs", ${JSON.stringify(bound.session_token)})`,
    );
    const npcs = await fetch(editor.url + npcsPath);
    expect(npcs.status).toBe(200);
    const catalog = await npcs.json();
    expect(catalog.npcs.map((npc) => npc.id)).toContain("innkeeper");

    const talkPath = await lua.doString(
      `return NpcNarratorProtocol.talkPath(${JSON.stringify(bound.session_token)}, "innkeeper", "gm", "Hello there")`,
    );
    const turn = await fetch(editor.url + talkPath);
    expect(turn.status).toBe(200);
    const reply = await turn.json();
    expect(reply.dialogue_text).toBe("Welcome in.");
    expect(editor.middleware.lastNpcTurn?.npc_id).toBe("innkeeper");
    expect(editor.middleware.lastNpcTurn?.text).toBe("Hello there");
  });
});
