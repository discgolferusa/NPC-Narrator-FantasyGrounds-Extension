import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionRoot = path.join(repoRoot, "extension");
const distRoot = path.join(repoRoot, "dist");
const zipPath = path.join(distRoot, "npc-narrator.zip");
const extPath = path.join(distRoot, "npc-narrator.ext");

export function packageExtension() {
  if (!fs.existsSync(path.join(extensionRoot, "extension.xml"))) {
    throw new Error("extension/extension.xml is missing.");
  }
  fs.mkdirSync(distRoot, { recursive: true });
  for (const stale of [zipPath, extPath]) {
    if (fs.existsSync(stale)) fs.unlinkSync(stale);
  }

  if (process.platform === "win32") {
    execFileSync("tar", ["-a", "-cf", zipPath, "-C", extensionRoot, "extension.xml", "scripts"], {
      stdio: "inherit",
    });
  } else {
    execFileSync("zip", ["-r", zipPath, "."], { cwd: extensionRoot, stdio: "inherit" });
  }

  fs.copyFileSync(zipPath, extPath);
  fs.unlinkSync(zipPath);
  return extPath;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`Wrote ${packageExtension()}`);
}
