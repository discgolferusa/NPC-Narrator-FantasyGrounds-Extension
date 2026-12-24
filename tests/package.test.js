import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootPath } from "./helpers/lua.js";

describe("extension package", () => {
  it("keeps extension.xml at the package root and builds a .ext zip", () => {
    const root = repoRootPath();
    const xml = fs.readFileSync(path.join(root, "extension", "extension.xml"), "utf8");
    expect(xml).toContain("<name>NPC Narrator</name>");
    expect(xml).toContain("scripts/protocol.lua");
    expect(xml).toContain("scripts/npcnarrator.lua");
    expect(xml).toContain('name="NpcNarratorProtocol"');

    execFileSync(process.execPath, [path.join(root, "tools", "package-extension.mjs")], {
      cwd: root,
      stdio: "pipe",
    });

    const extPath = path.join(root, "dist", "npc-narrator.ext");
    expect(fs.existsSync(extPath)).toBe(true);
    expect(fs.statSync(extPath).size).toBeGreaterThan(100);
    const listing = execFileSync("tar", ["-tf", extPath], { encoding: "utf8" });
    expect(listing).toContain("extension.xml");
    expect(listing).toContain("scripts/npcnarrator.lua");
    expect(listing).not.toContain("scripts\\npcnarrator.lua");
  });
});
