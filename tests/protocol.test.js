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

    const whisper = await lua.doString('return NpcNarratorProtocol.parseCommand("whisper innkeeper keep this quiet")');
    expect(whisper).toEqual({ action: "whisper", rest: "innkeeper keep this quiet" });

    const talk = await lua.doString(`
      local npcId, text = NpcNarratorProtocol.parseTalk("innkeeper Hello there")
      return { npcId, text }
    `);
    expect(talk).toEqual(["innkeeper", "Hello there"]);

    const path = await lua.doString(
      'return NpcNarratorProtocol.talkPath("sess token", "innkeeper", "gm", "Hello there", { visibility = "whisper", location_id = "tavern", request_id = "r1" })',
    );
    expect(path).toContain("/api/fantasygrounds/npc-turn?session_token=sess%20token");
    expect(path).toContain("npc_id=innkeeper");
    expect(path).toContain("text=Hello%20there");
    expect(path).toContain("visibility=whisper");
    expect(path).toContain("location_id=tavern");
    expect(path).toContain("request_id=r1");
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

  it("treats host and local mode as GM, and maps names onto catalog ids", async () => {
    lua = await loadProtocol();
    expect(await lua.doString("return NpcNarratorProtocol.isHostSession(false, true)")).toBe(true);
    expect(await lua.doString("return NpcNarratorProtocol.isHostAction('bind')")).toBe(true);
    expect(await lua.doString("return NpcNarratorProtocol.isHostAction('talk')")).toBe(false);

    const mapped = await lua.doString(`
      local rows = { { id = "greyhaven_innkeeper", name = "Innkeeper" } }
      return NpcNarratorProtocol.matchCatalogId("Innkeeper", rows)
    `);
    expect(mapped).toBe("greyhaven_innkeeper");
  });

  it("treats Fantasy Grounds JSON nulls as empty text", async () => {
    lua = await loadProtocol();
    expect(await lua.doString("return NpcNarratorProtocol.trim(nil)")).toBe("");
    const trimmed = await lua.doString(`
      local decoded = { narration_text = {}, dialogue_text = nil }
      return {
        NpcNarratorProtocol.trim(decoded.narration_text),
        NpcNarratorProtocol.trim(decoded.dialogue_text),
      }
    `);
    expect(trimmed).toEqual(["", ""]);
  });

  it("prints narration, dialogue, threads, and clocks", async () => {
    lua = await loadProtocol();
    const lines = await lua.doString(`
      local turn = NpcNarratorProtocol.turnLines({
        narration_text = "The room goes quiet.",
        dialogue_text = "Welcome in.",
        npc_name = "Innkeeper",
      })
      return { turn[1].text, turn[2].text }
    `);
    expect(lines).toEqual(["The room goes quiet.", "Welcome in."]);

    const knowledge = await lua.doString(`
      local lines = NpcNarratorProtocol.knowledgeLines({
        knowledge = { { name = "Rumor", player_text = "Cellar locked." } },
        threads = { { name = "Missing caravan", player_text = "Find the wagons." } },
        clocks = { { name = "Alarm", filled = 2, size = 6, player_text = "Guards stir." } },
      })
      return lines
    `);
    expect(knowledge[0]).toContain("Rumor");
    expect(knowledge[1]).toContain("Thread");
    expect(knowledge[2]).toContain("2/6");
  });

  it("builds a fantasygrounds harvest bundle", async () => {
    lua = await loadProtocol();
    const bundle = await lua.doString(`
      return NpcNarratorProtocol.harvestBundle("fg-world", "Greyhaven", {}, { { id = "Innkeeper", name = "Innkeeper" } }, {}, "greyhaven_intro")
    `);
    expect(bundle.provider).toBe("fantasygrounds");
    expect(bundle.actors[0].name).toBe("Innkeeper");
    expect(bundle.campaign_id).toBe("greyhaven_intro");
    expect(bundle.destination).toBe("existing");
  });

  it("includes harvested items, quests, and notes", async () => {
    lua = await loadProtocol();
    const bundle = await lua.doString(`
      return NpcNarratorProtocol.harvestBundle(
        "fg-world",
        "Greyhaven",
        {},
        {},
        {},
        "",
        { { id = "Brass Key", name = "Brass Key", description = "Opens the private room." } },
        { { id = "Missing Courier", name = "Missing Courier", text = "Find the courier." } },
        { { id = "Harbour rumor", name = "Harbour rumor", text = "A private room was paid for." } }
      )
    `);
    expect(bundle.items[0].name).toBe("Brass Key");
    expect(bundle.quests[0].name).toBe("Missing Courier");
    expect(bundle.notes[0].name).toBe("Harbour rumor");
    expect(bundle.meta.item_count).toBe(1);
  });
});
