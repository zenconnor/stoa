// Resolves where Stoa reads/writes, in two modes:
//
//   - CLI mode  (STOA_TARGET_DIR set by the `stoa` bin): operate on the user's
//     target repo. Design files (architecture.md, *-resources.json) live in the
//     repo; private state (credentials, code-scan output) lives in the user's
//     config dir, keyed by repo — never inside the target repo.
//
//   - Dev mode  (no STOA_TARGET_DIR): preserve the in-repo layout used by the
//     dev server / Docker, so existing behavior is unchanged.

import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";

const isCli = !!process.env.STOA_TARGET_DIR;

/** The repository Stoa is operating on. */
export function targetDir(): string {
  return process.env.STOA_TARGET_DIR
    ? path.resolve(process.env.STOA_TARGET_DIR)
    : path.resolve(process.cwd(), ".."); // dev: the Stoa repo root
}

/** ~/.config/stoa (or $XDG_CONFIG_HOME/stoa). */
export function configDir(): string {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(base, "stoa");
}

function repoKey(): string {
  return crypto.createHash("sha1").update(targetDir()).digest("hex").slice(0, 12);
}

/** Per-repo private state directory (outside the target repo in CLI mode). */
export function stateDir(): string {
  return isCli ? path.join(configDir(), "repos", repoKey()) : process.cwd();
}

/** Path for a credential/session file (kept out of the repo in CLI mode). */
export function sessionPath(name: string): string {
  return isCli ? path.join(stateDir(), name) : path.join(process.cwd(), "." + name);
}

/** True when launched by the `stoa` CLI against a user repo. */
export function isCliMode(): boolean {
  return isCli;
}
