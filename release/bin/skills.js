"use strict";
// Shared skill-install helpers for the Stoa CLI + its postinstall notice.
// An agent counts as "present" if its config/skills dir exists or its CLI is on
// PATH — cheap checks only, no process spawning during install.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function onPath(bin) {
  const dirs = (process.env.PATH || "").split(path.delimiter);
  const exts = process.platform === "win32" ? ["", ".cmd", ".exe", ".bat"] : [""];
  for (const dir of dirs) {
    if (!dir) continue;
    for (const ext of exts) {
      try {
        if (fs.existsSync(path.join(dir, bin + ext))) return true;
      } catch {
        /* unreadable PATH entry */
      }
    }
  }
  return false;
}

// The coding agents Stoa knows how to install its skill for, with where each
// keeps user skills and whether it looks installed on this machine.
function agents() {
  const home = os.homedir();
  const claudeCfg = process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
  return [
    {
      label: "Claude Code",
      skillsDir: path.join(claudeCfg, "skills"),
      present: fs.existsSync(claudeCfg) || onPath("claude"),
    },
    {
      label: "Codex",
      skillsDir: path.join(home, ".agents", "skills"),
      present:
        fs.existsSync(path.join(home, ".codex")) ||
        fs.existsSync(path.join(home, ".agents")) ||
        onPath("codex"),
    },
  ];
}

// Install the bundled skill for every PRESENT agent, the same way for each:
// idempotent (skips an existing copy unless opts.reinstall), best-effort per
// agent. Returns { done: [{label, dest, already?, error?}], absentAll }.
function installSkills(skillSrc, opts = {}) {
  const list = agents();
  const done = [];
  if (fs.existsSync(path.join(skillSrc, "SKILL.md"))) {
    for (const a of list) {
      if (!a.present) continue;
      const dest = path.join(a.skillsDir, "stoa");
      const already = fs.existsSync(path.join(dest, "SKILL.md"));
      if (already && !opts.reinstall) continue;
      try {
        fs.mkdirSync(a.skillsDir, { recursive: true });
        fs.cpSync(skillSrc, dest, { recursive: true });
        done.push({ label: a.label, dest, already });
      } catch (err) {
        done.push({ label: a.label, dest, error: err.message });
      }
    }
  }
  return { done, absentAll: list.every((a) => !a.present) };
}

module.exports = { agents, installSkills };
