#!/usr/bin/env node
// Stoa CLI — open the architecture GUI for a target repo on localhost.
//
//   npx stoa-plugin@latest [path]   (defaults to the current directory)
//
// Flags: --port <n> | -p, --no-open, --version | -v, --help | -h

"use strict";

const { spawn } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PKG_ROOT = path.resolve(__dirname, "..");
const pkg = require(path.join(PKG_ROOT, "package.json"));
const STANDALONE = path.join(PKG_ROOT, "web", ".next", "standalone", "server.js");
const SKILL_SRC = path.join(PKG_ROOT, "skills", "stoa");
const TEMPLATE_DIR = path.join(PKG_ROOT, "templates", "nextjs-cloudflare-supabase");

function parseArgs(argv) {
  const opts = { target: null, port: null, open: true, installSkill: true, reinstallSkill: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--version" || a === "-v") opts.version = true;
    else if (a === "--no-open") opts.open = false;
    else if (a === "--open") opts.open = true;
    else if (a === "--no-skill") opts.installSkill = false;
    else if (a === "--reinstall-skill") opts.reinstallSkill = true;
    else if (a === "--port" || a === "-p") opts.port = parseInt(argv[++i], 10);
    else if (!a.startsWith("-") && opts.target === null) opts.target = a;
  }
  return opts;
}

function help() {
  console.log(`stoa ${pkg.version} — architecture GUI for your repo

Usage:
  stoa [path]            Open the GUI for <path> (default: current directory)
  stoa init [dir]        Scaffold a Stoa-verifiable starter (Next.js + Cloudflare
                         + Supabase) into <dir> (default: stoa-starter)

Options:
  -p, --port <number>    Preferred port (auto-picks a free one otherwise)
      --no-open          Don't open the browser automatically
      --no-skill         Don't install the Stoa agent skills (Claude Code + Codex)
      --reinstall-skill  Overwrite the installed skills with this version's copy
  -v, --version          Print version
  -h, --help             Show this help

On first run, stoa installs its skill for supported coding agents — Claude Code
(~/.claude/skills/stoa) and Codex (~/.agents/skills/stoa) — so they read your
synced architecture files (opt out with --no-skill). The GUI is served on
127.0.0.1 only; Cloudflare/Supabase tokens are stored in your user config dir,
never in the target repo.`);
}

// Install the bundled Stoa skill for whichever coding agents the user has, the
// same way for each: automatically on first run, idempotent (skips an existing
// copy unless --reinstall-skill), opt-out via --no-skill, best-effort (never
// blocks the GUI). Claude Code → ~/.claude/skills; Codex → ~/.agents/skills.
function installSkill(opts) {
  if (!opts.installSkill) return;
  if (!fs.existsSync(path.join(SKILL_SRC, "SKILL.md"))) return; // not bundled
  const home = os.homedir();
  const targets = [
    {
      label: "Claude Code",
      skillsDir: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), "skills"),
    },
    { label: "Codex", skillsDir: path.join(home, ".agents", "skills") },
  ];
  for (const { label, skillsDir } of targets) {
    const dest = path.join(skillsDir, "stoa");
    const already = fs.existsSync(path.join(dest, "SKILL.md"));
    if (already && !opts.reinstallSkill) continue; // leave the user's copy as-is
    try {
      fs.mkdirSync(skillsDir, { recursive: true });
      fs.cpSync(SKILL_SRC, dest, { recursive: true });
      console.log(`  ${already ? "updated" : "installed"} ${label} skill → ${dest}`);
    } catch (err) {
      console.warn(`  note: couldn't install the ${label} skill (${err.message}); continuing.`);
    }
  }
}

function findFreePort(preferred) {
  return new Promise((resolve) => {
    const tryPort = (p, attemptsLeft) => {
      const srv = net.createServer();
      srv.once("error", () => {
        srv.close();
        if (attemptsLeft <= 0) resolve(0); // let the OS choose
        else tryPort(p + 1, attemptsLeft - 1);
      });
      srv.once("listening", () => {
        srv.close(() => resolve(p));
      });
      srv.listen(p, "127.0.0.1");
    };
    tryPort(preferred || 4317, 25);
  });
}

function openBrowser(url) {
  const cmd =
    process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  try {
    spawn(cmd, [url], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref();
  } catch {
    /* best-effort */
  }
}

// `stoa init [dir]` — scaffold the bundled starter into a new directory.
function runInit(argv) {
  const dirArg = argv.find((a) => !a.startsWith("-")) || "stoa-starter";
  const dest = path.resolve(dirArg);
  if (!fs.existsSync(TEMPLATE_DIR)) {
    console.error("stoa: starter template is missing from this package.");
    process.exit(1);
  }
  if (fs.existsSync(dest) && fs.readdirSync(dest).length > 0) {
    console.error(`stoa: ${dest} already exists and isn't empty.`);
    process.exit(1);
  }
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(TEMPLATE_DIR, dest, { recursive: true });
  // Dotfiles are shipped without the leading dot so npm includes them.
  for (const [from, to] of [["gitignore", ".gitignore"], ["env.example", ".env.example"]]) {
    const src = path.join(dest, from);
    if (fs.existsSync(src)) fs.renameSync(src, path.join(dest, to));
  }
  console.log(`\n  Scaffolded a Stoa starter → ${dest}\n`);
  console.log("  Next:");
  console.log(`    cd ${dirArg}`);
  console.log("    npm install");
  console.log("    cp .env.example .env   # fill in Supabase + worker URL");
  console.log("    npx stoa-plugin .      # open Stoa, connect + Sync, watch it verify\n");
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === "init") return runInit(argv.slice(1));

  const opts = parseArgs(argv);
  if (opts.help) return help();
  if (opts.version) return console.log(pkg.version);

  const target = path.resolve(opts.target || process.cwd());
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    console.error(`stoa: target is not a directory: ${target}`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(target, ".git"))) {
    console.warn(`stoa: warning — ${target} is not a git repository.`);
  }
  if (!fs.existsSync(STANDALONE)) {
    console.error("stoa: build is missing. This package was not built correctly.");
    process.exit(1);
  }

  const port = await findFreePort(opts.port);
  const url = `http://127.0.0.1:${port || "<assigned>"}`;

  const child = spawn(process.execPath, [STANDALONE], {
    cwd: path.dirname(STANDALONE),
    stdio: ["inherit", "ignore", "inherit"],
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      STOA_TARGET_DIR: target,
    },
  });

  console.log(`\n  Stoa ${pkg.version}`);
  console.log(`  repo:  ${target}`);
  installSkill(opts);
  console.log(`  url:   ${url}\n`);

  // Give the server a moment to bind before opening the browser.
  if (opts.open) setTimeout(() => openBrowser(url), 1200);

  const shutdown = () => {
    child.kill("SIGINT");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  child.on("exit", (code) => process.exit(code ?? 0));
}

main().catch((err) => {
  console.error("stoa:", err.message || err);
  process.exit(1);
});
