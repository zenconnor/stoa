import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readBlueprintFile, writeBlueprintFile } from "@/lib/architecture/verify";

// architecture.md may live at the repo root OR at docs/architecture.md.
let dir: string;
const prev = process.env.STOA_TARGET_DIR;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "stoa-bp-"));
  process.env.STOA_TARGET_DIR = dir;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (prev === undefined) delete process.env.STOA_TARGET_DIR;
  else process.env.STOA_TARGET_DIR = prev;
});

describe("architecture.md location — root or docs/", () => {
  it("reads docs/architecture.md when the root file is absent", async () => {
    mkdirSync(path.join(dir, "docs"));
    writeFileSync(path.join(dir, "docs", "architecture.md"), "DOCS");
    expect(await readBlueprintFile()).toBe("DOCS");
  });

  it("prefers the root file when both exist", async () => {
    writeFileSync(path.join(dir, "architecture.md"), "ROOT");
    mkdirSync(path.join(dir, "docs"));
    writeFileSync(path.join(dir, "docs", "architecture.md"), "DOCS");
    expect(await readBlueprintFile()).toBe("ROOT");
  });

  it("returns null when neither location has the file", async () => {
    expect(await readBlueprintFile()).toBeNull();
  });

  it("scaffolds to the root when neither exists", async () => {
    await writeBlueprintFile("NEW");
    expect(readFileSync(path.join(dir, "architecture.md"), "utf-8")).toBe("NEW");
    expect(existsSync(path.join(dir, "docs", "architecture.md"))).toBe(false);
  });

  it("writes into docs/ when that is the existing file", async () => {
    mkdirSync(path.join(dir, "docs"));
    writeFileSync(path.join(dir, "docs", "architecture.md"), "OLD");
    await writeBlueprintFile("UPDATED");
    expect(readFileSync(path.join(dir, "docs", "architecture.md"), "utf-8")).toBe("UPDATED");
    expect(existsSync(path.join(dir, "architecture.md"))).toBe(false);
  });
});
