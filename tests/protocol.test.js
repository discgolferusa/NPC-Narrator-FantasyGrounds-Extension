import { afterEach, describe, expect, it } from "vitest";
import { loadProtocol } from "./helpers/lua.js";

describe("NpcNarratorProtocol", () => {
  let lua;

  afterEach(async () => {
    lua?.global.close();
    lua = undefined;
  });

  it("parses slash commands and builds GET adapter URLs", async () => {
    lua = await loadProtocol();

    const bind = await lua.doString('return NpcNarratorProtocol.parseCommand("bind PAIR CODE")');
    expect(bind).toEqual({ action: "bind", rest: "PAIR CODE" });

    const talk = await lua.doString(`
      local npcId, text = NpcNarratorProtocol.parseTalk("innkeeper Hello there")
      return { npcId, text }
    `);
    expect(talk).toEqual(["innkeeper", "Hello there"]);

    const path = await lua.doString(
      'return NpcNarratorProtocol.talkPath("sess token", "innkeeper", "gm", "Hello there")',
    );
    expect(path).toContain("/api/fantasygrounds/npc-turn?session_token=sess%20token");
    expect(path).toContain("npc_id=innkeeper");
    expect(path).toContain("text=Hello%20there");
  });

  it("reads both Fantasy Grounds openURL callback shapes", async () => {
    lua = await loadProtocol();
    expect(await lua.doString('return NpcNarratorProtocol.readCallback("{\\"ok\\":true}")')).toBe('{"ok":true}');
    expect(
      await lua.doString('return NpcNarratorProtocol.readCallback("https://example.test/api", "{\\"ok\\":true}")'),
    ).toBe('{"ok":true}');
  });

  it("caps talk text at 800 characters", async () => {
    lua = await loadProtocol();
    const spoken = await lua.doString(`
      local _, text = NpcNarratorProtocol.parseTalk("innkeeper " .. string.rep("a", 900))
      return text
    `);
    expect(spoken).toHaveLength(800);
  });
});
