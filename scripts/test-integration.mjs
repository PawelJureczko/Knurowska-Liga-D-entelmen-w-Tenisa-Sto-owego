import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
mkdirSync(".local", { recursive: true });
const storage = mkdtempSync(resolve(".local/test-"));
const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
const env = {
  ...process.env,
  WRANGLER_LOG_PATH: resolve(".local/wrangler.log"),
  WRANGLER_SEND_METRICS: "false",
  CLOUDFLARE_API_TOKEN: "",
};
const portServer = createServer();
await new Promise((done, reject) => {
  portServer.once("error", reject);
  portServer.listen(0, "127.0.0.1", done);
});
const port = portServer.address().port;
await new Promise((done) => portServer.close(done));
const migration = spawnSync(
  process.execPath,
  [
    wrangler,
    "d1",
    "migrations",
    "apply",
    "league-db",
    "--local",
    "--persist-to",
    storage,
  ],
  { stdio: "inherit", env },
);
if (migration.status) process.exit(migration.status);
const fixture = spawnSync(
  process.execPath,
  [
    wrangler,
    "d1",
    "execute",
    "league-db",
    "--local",
    "--persist-to",
    storage,
    "--command",
    "INSERT INTO tournaments (id,source_url,source_name,title,location,event_date,evidence,discovered_at,updated_at) VALUES ('fixture-tournament','https://example.org/event','Test','Testowy turniej','Knurów','2099-12-31','Testowe źródło','2026-01-01','2026-01-01')",
  ],
  { stdio: "inherit", env },
);
if (fixture.status) process.exit(fixture.status);
const server = spawn(
  process.execPath,
  [
    wrangler,
    "dev",
    "--local",
    "--port",
    String(port),
    "--inspector-port",
    "0",
    "--persist-to",
    storage,
    "--var",
    "TOURNAMENT_IMPORT_TOKEN:integration-test-token",
  ],
  { stdio: ["ignore", "pipe", "pipe"], env },
);
let output = "",
  exited = false;
server.stdout.on("data", (chunk) => {
  output += chunk;
});
server.stderr.on("data", (chunk) => {
  output += chunk;
});
server.on("exit", () => {
  exited = true;
});
const base = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (exited) throw new Error(output);
    try {
      if ((await fetch(base + "/api/session")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((done) => setTimeout(done, 500));
  }
  if (!ready) throw new Error("Local server did not start.\n" + output);
  const test = spawn(process.execPath, ["tests/integration.mjs"], {
    stdio: "inherit",
    env: { ...env, TEST_BASE: base },
  });
  const code = await new Promise((done) => test.on("exit", done));
  if (code) process.exitCode = code;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.kill("SIGTERM");
  await new Promise((done) => server.once("exit", done));
  rmSync(storage, { recursive: true, force: true });
}
