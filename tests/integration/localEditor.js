import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { StubMiddleware } from "./stubMiddleware.js";

const CAMPAIGN_ID = "fg_dev";
const GM_EMAIL = "gm@npc.test";
const GM_PASSWORD = "integration-test-pass";
const DEVELOPMENT_USER_ID = "default";

export function yamlEditorRoot() {
  return process.env.NPC_YAML_EDITOR_ROOT?.trim()
    || path.resolve(process.cwd(), "..", "NPC-Yaml-Editor-CSharp");
}

export function yamlEditorProjectPath() {
  return path.join(yamlEditorRoot(), "src", "YamlEditor", "YamlEditor.csproj");
}

export async function startLocalEditor() {
  const project = yamlEditorProjectPath();
  if (!existsSync(project)) {
    throw new Error(`Yaml Editor project not found at ${project}. Set NPC_YAML_EDITOR_ROOT.`);
  }

  const middleware = new StubMiddleware();
  await middleware.start();
  const dataRoot = await mkdtemp(path.join(os.tmpdir(), "npc-fg-editor-"));
  await seedTenant(dataRoot);
  const outputDir = path.join(dataRoot, "editor-build");
  buildEditor(project, outputDir);
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  writeHarnessEnv(outputDir, {
    dataRoot,
    middlewareUrl: middleware.url,
  });

  const child = spawn(
    "dotnet",
    [path.join(outputDir, "YamlEditor.dll"), "--urls", url],
    {
      cwd: outputDir,
      env: {
        ...process.env,
        ASPNETCORE_ENVIRONMENT: "Development",
        ASPNETCORE_URLS: url,
        Editor__UseLegacyNpcServerLayout: "false",
        Editor__DataRoot: dataRoot,
        Editor__LegacyNpcServerPath: dataRoot,
        Auth__RequireAuthentication: "true",
        Auth__RequireMfa: "false",
        Auth__DevelopmentEmail: GM_EMAIL,
        Auth__DevelopmentPassword: GM_PASSWORD,
        Auth__DevelopmentUserId: DEVELOPMENT_USER_ID,
        Foundry__Enabled: "true",
        FantasyGrounds__Enabled: "true",
        GameApi__BaseUrl: middleware.url,
        GameApi__ApiKey: "integration-test",
        Database__ConnectionString: " ",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  try {
    await waitForEditor(url, child);
  } catch (error) {
    await stopProcess(child);
    await middleware.stop();
    throw error;
  }

  const cookie = await login(url);

  return {
    url,
    cookie,
    campaignId: CAMPAIGN_ID,
    middleware,
    createPairing: async () => {
      const response = await fetch(`${url}/api/fantasygrounds/pairing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ campaign_id: CAMPAIGN_ID }),
      });
      if (!response.ok) {
        throw new Error(`Fantasy Grounds pairing failed (${response.status}): ${await response.text()}`);
      }
      const payload = await response.json();
      if (!payload.pairing_token) {
        throw new Error("Pairing response missing pairing_token.");
      }
      return payload.pairing_token;
    },
    stop: async () => {
      await stopProcess(child);
      await middleware.stop();
      await removeDir(dataRoot);
    },
  };
}

async function seedTenant(dataRoot) {
  const campaign = path.join(dataRoot, "tenants", DEVELOPMENT_USER_ID, "campaigns", CAMPAIGN_ID);
  await mkdir(path.join(campaign, "npcs"), { recursive: true });
  await writeFile(
    path.join(campaign, `${CAMPAIGN_ID}.yaml`),
    `campaign_id: ${CAMPAIGN_ID}\nname: Fantasy Grounds Dev\n`,
    "utf8",
  );
  await writeFile(
    path.join(campaign, "npcs", "innkeeper.yaml"),
    ["npc_id: innkeeper", "name: Innkeeper", "role: Innkeeper", `campaign_id: ${CAMPAIGN_ID}`, ""].join("\n"),
    "utf8",
  );
}

async function login(url) {
  const response = await fetch(`${url}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: GM_EMAIL, password: GM_PASSWORD }),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Login failed (${response.status}): ${body}`);
  }
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [];
  const raw = cookies.join("; ") || response.headers.get("set-cookie") || "";
  const match = raw.match(/YamlEditor\.Auth=[^;,\s]+/);
  if (!match) {
    throw new Error(`Login succeeded but no auth cookie was returned. Body: ${body}. Headers: ${raw || "(none)"}`);
  }
  return match[0];
}

function writeHarnessEnv(outputDir, { dataRoot, middlewareUrl }) {
  // Site-root .env next to YamlEditor.dll overrides a developer repo .env.
  // A blank Database__ConnectionString is treated as unset and would restore MySQL.
  writeFileSync(
    path.join(outputDir, ".env"),
    [
      "Database__ConnectionString= ",
      "Auth__RequireAuthentication=true",
      "Auth__RequireMfa=false",
      `Auth__DevelopmentEmail=${GM_EMAIL}`,
      `Auth__DevelopmentPassword=${GM_PASSWORD}`,
      `Auth__DevelopmentUserId=${DEVELOPMENT_USER_ID}`,
      "Editor__UseLegacyNpcServerLayout=false",
      `Editor__DataRoot=${dataRoot}`,
      `Editor__LegacyNpcServerPath=${dataRoot}`,
      "Foundry__Enabled=true",
      "FantasyGrounds__Enabled=true",
      `GameApi__BaseUrl=${middlewareUrl}`,
      "GameApi__ApiKey=integration-test",
      "",
    ].join("\n"),
    "utf8",
  );
}

function buildEditor(project, outputDir) {
  const result = spawnSync("dotnet", ["build", project, "-c", "Debug", "--nologo", "-o", outputDir], {
    encoding: "utf8",
    timeout: 180_000,
  });
  if (result.status !== 0) {
    throw new Error(`Yaml Editor build failed.\n${result.stdout}\n${result.stderr}`);
  }
}

async function waitForEditor(url, child) {
  const started = Date.now();
  let output = "";
  child.stderr?.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stdout?.on("data", (chunk) => {
    output += String(chunk);
  });
  while (Date.now() - started < 90_000) {
    if (child.exitCode !== null) {
      throw new Error(`Yaml Editor exited before it became ready.\n${output.slice(-3000)}`);
    }
    try {
      const response = await fetch(`${url}/api/auth/status`);
      if (response.ok || response.status === 401) {
        return;
      }
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Yaml Editor did not start at ${url}.\n${output.slice(-3000)}`);
}

async function stopProcess(child) {
  if (!child.pid || child.exitCode !== null) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    const started = Date.now();
    while (child.exitCode === null && Date.now() - started < 5000) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return;
  }
  child.kill("SIGTERM");
}

async function removeDir(dir) {
  let lastError;
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw lastError;
}

async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not allocate a port."));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}
