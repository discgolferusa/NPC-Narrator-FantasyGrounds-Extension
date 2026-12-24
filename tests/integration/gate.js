import { existsSync } from "node:fs";
import path from "node:path";
import { yamlEditorProjectPath } from "./localEditor.js";

export function fantasyGroundsInstallRoot() {
  return process.env.NPC_FANTASYGROUNDS_INSTALL?.trim()
    || "C:\\Program Files\\SmiteWorks\\Fantasy Grounds";
}

export function fantasyGroundsDataRoot() {
  return process.env.NPC_FANTASYGROUNDS_DATA?.trim()
    || path.join(process.env.APPDATA || "", "SmiteWorks", "Fantasy Grounds");
}

export function fantasyGroundsExePath() {
  return path.join(fantasyGroundsInstallRoot(), "FantasyGrounds.exe");
}

export function isHarnessRequired() {
  const raw = process.env.NPC_REQUIRE_FANTASYGROUNDS_HARNESS?.trim().toLowerCase();
  return raw === "1" || raw === "true";
}

export function isLayer2Required() {
  const raw = process.env.NPC_REQUIRE_FANTASYGROUNDS_LAYER2?.trim().toLowerCase();
  return raw === "1" || raw === "true" || isHarnessRequired();
}

export function hasLocalFantasyGrounds() {
  return existsSync(fantasyGroundsExePath())
    && existsSync(path.join(fantasyGroundsDataRoot(), "extensions"));
}

export function hasLocalYamlEditor() {
  return existsSync(yamlEditorProjectPath());
}

export function missingFantasyGroundsMessage() {
  return (
    `Fantasy Grounds Unity not found. Expected ${fantasyGroundsExePath()} and `
    + `${path.join(fantasyGroundsDataRoot(), "extensions")}. `
    + "Set NPC_FANTASYGROUNDS_INSTALL / NPC_FANTASYGROUNDS_DATA."
  );
}

export function missingEditorMessage() {
  return (
    `Yaml Editor project not found at ${yamlEditorProjectPath()}. `
    + "Set NPC_YAML_EDITOR_ROOT to the editor checkout, or clone NPC-Yaml-Editor-CSharp next to this repo."
  );
}
