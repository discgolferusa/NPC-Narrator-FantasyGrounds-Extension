import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LuaFactory } from "wasmoon";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export async function loadProtocol() {
  const factory = new LuaFactory();
  const lua = await factory.createEngine();
  const source = fs.readFileSync(path.join(repoRoot, "extension", "scripts", "protocol.lua"), "utf8");
  await lua.doString(source);
  return lua;
}

export function repoRootPath() {
  return repoRoot;
}
