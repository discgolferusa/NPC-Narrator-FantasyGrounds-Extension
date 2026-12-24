import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootPath } from "../helpers/lua.js";
import {
  fantasyGroundsDataRoot,
  hasLocalFantasyGrounds,
  isHarnessRequired,
  missingFantasyGroundsMessage,
} from "./gate.js";

const hasFg = hasLocalFantasyGrounds();

if (!hasFg && isHarnessRequired()) {
  describe("live Fantasy Grounds install", () => {
    it("requires a local Fantasy Grounds Unity install", () => {
      throw new Error(missingFantasyGroundsMessage());
    });
  });
}

describe.skipIf(!hasFg)("live Fantasy Grounds install", () => {
  it("copies the unpacked extension into the Fantasy Grounds extensions folder", () => {
    const root = repoRootPath();
    execFileSync(
      "powershell",
      ["-NoProfile", "-File", path.join(root, "tools", "Install-Local.ps1")],
      { cwd: root, stdio: "pipe" },
    );

    const installed = path.join(fantasyGroundsDataRoot(), "extensions", "npc-narrator");
    expect(fs.existsSync(path.join(installed, "extension.xml"))).toBe(true);
    expect(fs.existsSync(path.join(installed, "scripts", "npcnarrator.lua"))).toBe(true);
    expect(fs.readFileSync(path.join(installed, "extension.xml"), "utf8")).toContain("<name>NPC Narrator</name>");
  });
});
