#!/usr/bin/env node
// Stoa dev-server launcher.
//
// `next dev` defaults to port 3000 and its fallback when 3000 is busy is easy to
// miss. This picks a free port (configurable, with auto-fallback) and prints the
// actual URL prominently, so a port already taken by another Docker container
// never silently lands you somewhere unexpected.
//
//   npm run dev                      # 3000, or the next free port, announced
//   STOA_DEV_PORT=4000 npm run dev   # prefer 4000 (PORT also works)
//   npm run dev -- -H 0.0.0.0        # extra flags pass through to `next dev`
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";

const require = createRequire(import.meta.url);

const preferred = parseInt(process.env.STOA_DEV_PORT || process.env.PORT || "3000", 10);

// Next dev binds 0.0.0.0 by default, so probe there to match what it will do.
function isFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "0.0.0.0");
  });
}

async function findPort(start, attempts = 20) {
  for (let p = start; p < start + attempts; p++) {
    if (await isFree(p)) return p;
  }
  return preferred; // give up scanning; let Next handle it
}

const port = await findPort(preferred);
const cyan = (s) => `\x1b[1;36m${s}\x1b[0m`;
const yellow = (s) => `\x1b[1;33m${s}\x1b[0m`;

if (port !== preferred) {
  console.log(
    yellow(`\n  ⚠ Port ${preferred} is in use — starting Stoa on port ${port} instead.`),
  );
}
console.log(cyan(`  Stoa dev → http://localhost:${port}\n`));

// Resolve Next's CLI so this works whether or not node_modules/.bin is on PATH.
const nextBin = require.resolve("next/dist/bin/next");
const args = ["dev", "-p", String(port), ...process.argv.slice(2)];

const child = spawn(process.execPath, [nextBin, ...args], { stdio: "inherit", env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
