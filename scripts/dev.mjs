import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
if (!existsSync(".dev.vars"))
  writeFileSync(
    ".dev.vars",
    `SETUP_TOKEN=${randomBytes(24).toString("hex")}\n`,
    { mode: 0o600 },
  );
if (!existsSync("dist/index.html")) {
  const result = spawnSync("npm", ["run", "build"], { stdio: "inherit" });
  if (result.status) process.exit(result.status);
}
const migration = spawnSync("npm", ["run", "db:local"], { stdio: "inherit" });
if (migration.status) process.exit(migration.status);
const processes = [
  spawn("npm", ["run", "dev:api"], { stdio: "inherit" }),
  spawn("npm", ["run", "dev:ui"], { stdio: "inherit" }),
];
function stop() {
  processes.forEach((child) => child.kill("SIGTERM"));
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
processes.forEach((child) =>
  child.on("exit", (code) => {
    stop();
    process.exitCode = code || 0;
  }),
);
