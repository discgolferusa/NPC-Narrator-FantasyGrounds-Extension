import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadNpcNarrator, repoRootPath } from "./helpers/lua.js";

function localFunctionOrderBugs(source) {
  const lines = source.split(/\r?\n/);
  const functions = [];
  lines.forEach((line, index) => {
    const localFn = line.match(/^local function ([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
    const globalFn = line.match(/^function ([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
    if (localFn) {
      functions.push({ name: localFn[1], line: index, local: true });
    } else if (globalFn) {
      functions.push({ name: globalFn[1], line: index, local: false });
    }
  });

  const locals = functions.filter((fn) => fn.local);
  const bugs = [];
  functions.forEach((fn, index) => {
    const end = functions[index + 1]?.line ?? lines.length;
    const body = lines.slice(fn.line + 1, end).join("\n");
    for (const later of locals) {
      if (later.line <= fn.line) {
        continue;
      }
      const call = new RegExp(`\\b${later.name}\\s*\\(`);
      if (call.test(body)) {
        bugs.push(`${fn.name} calls ${later.name} before it is declared`);
      }
    }
  });
  return bugs;
}

describe("NpcNarrator Fantasy Grounds script", () => {
  let lua;

  afterEach(async () => {
    lua?.global.close();
    lua = undefined;
  });

  it("declares local helpers before other local helpers call them", () => {
    const source = fs.readFileSync(
      path.join(repoRootPath(), "extension", "scripts", "npcnarrator.lua"),
      "utf8",
    );
    expect(localFunctionOrderBugs(source)).toEqual([]);
  });

  it("runs host talk through GET npc-turn and prints narration plus dialogue", async () => {
    lua = await loadNpcNarrator();
    await lua.doString('onInit(); processCommand(nil, "talk innkeeper hello")');

    const urls = await lua.doString("return openedUrls");
    const chat = await lua.doString("return chatLines");
    const turnUrl = urls.find((url) => String(url).includes("npc-turn"));

    expect(turnUrl).toContain("/api/fantasygrounds/npc-turn");
    expect(turnUrl).toContain("npc_id=innkeeper");
    expect(turnUrl).toContain("text=hello");
    expect(turnUrl).toContain("request_id=fg-1-gm");
    expect(chat).toContain("The room goes quiet.");
    expect(chat).toContain("Welcome in.");
  });

  it("polls captions without reprinting host talk or JSON nulls", async () => {
    lua = await loadNpcNarrator();
    await lua.doString("onInit(); pollEvents()");

    const chat = await lua.doString("return chatLines");
    expect(chat.join("\n")).not.toContain("table:");
    expect(chat).toContain("A door opens.");
    expect(chat).toContain("Come in.");
    expect(chat).not.toContain("The room goes quiet.");
  });

  it("runs host whisper with whisper visibility", async () => {
    lua = await loadNpcNarrator();
    await lua.doString('onInit(); processCommand(nil, "whisper innkeeper keep this quiet")');

    const urls = await lua.doString("return openedUrls");
    const turnUrl = urls.find((url) => String(url).includes("npc-turn"));
    expect(turnUrl).toContain("visibility=whisper");
    expect(turnUrl).toContain("text=keep%20this%20quiet");
  });
});
