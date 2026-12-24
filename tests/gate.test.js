import { describe, expect, it } from "vitest";
import {
  fantasyGroundsExePath,
  hasLocalFantasyGrounds,
  missingEditorMessage,
  missingFantasyGroundsMessage,
} from "./integration/gate.js";

describe("fantasy grounds harness gate", () => {
  it("points at the local Fantasy Grounds executable", () => {
    expect(fantasyGroundsExePath()).toMatch(/FantasyGrounds\.exe$/);
  });

  it("explains how to point the harness at Fantasy Grounds when it is missing", () => {
    expect(missingFantasyGroundsMessage()).toMatch(/NPC_FANTASYGROUNDS_INSTALL/);
    expect(typeof hasLocalFantasyGrounds()).toBe("boolean");
  });

  it("explains how to point Layer 2 at the Yaml Editor when it is missing", () => {
    expect(missingEditorMessage()).toMatch(/NPC_YAML_EDITOR_ROOT/);
  });
});
