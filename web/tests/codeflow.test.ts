import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { scanCodeFlows } from "@/lib/codeflow/scan";

// A FraudDetector-style fixture: the canonical "map existing code paradigms to
// the graph" case (supabase reads/auth + a fetch to an env-indirected worker).
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "stoa-codeflow-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ dependencies: { next: "14", "@supabase/supabase-js": "2" } }),
  );
  writeFileSync(
    path.join(dir, "stoa.config.json"),
    JSON.stringify({
      stack: ["next", "supabase-js", "cloudflare-workers"],
      conventions: { workerBaseUrl: { from: "config.workerUrl", env: "NEXT_PUBLIC_API_URL" } },
    }),
  );
  writeFileSync(path.join(dir, ".env"), "NEXT_PUBLIC_API_URL=https://api.acme.workers.dev\n");
  writeFileSync(
    path.join(dir, "src/FraudDetector.tsx"),
    [
      "import { getSupabase } from '@/lib/supabase'",
      "import { config } from '@/lib/config'",
      "const API_URL = config.workerUrl",
      "export function C() {",
      "  getSupabase().from('fraud_reports').select('id')",
      "  getSupabase().auth.getSession()",
      "  return fetch(`${API_URL}/fraud/1`, { method: 'POST' })",
      "}",
    ].join("\n"),
  );
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("scanCodeFlows — map code paradigms to graph edges", () => {
  it("detects supabase table + auth, and resolves the worker via env→Cloudflare-sync", () => {
    const r = scanCodeFlows(dir, [{ name: "fraud-worker", url: "https://api.acme.workers.dev" }]);
    const find = (toType: string, toId: string) =>
      r.detected.find((d) => d.toType === toType && d.toId === toId);

    expect(find("table", "fraud_reports")?.resolved).toBe(true);
    expect(r.detected.some((d) => d.toType === "auth")).toBe(true);
    // the linchpin: fetch(config.workerUrl) -> NEXT_PUBLIC_API_URL -> .env -> synced worker
    expect(find("worker", "fraud-worker")?.resolved).toBe(true);

    expect(r.detectorsRun).toContain("supabase-js-data-access");
    expect(r.detectorsRun).toContain("fetch-env-worker-url");
  });

  it("is conservative: an unmatched worker URL stays unresolved, never a false confirm", () => {
    const r = scanCodeFlows(dir, [{ name: "other", url: "https://other.workers.dev" }]);
    expect(r.detected.some((d) => d.toType === "worker" && d.resolved)).toBe(false);
    // it still *notices* a worker-ish call, just unresolved
    expect(r.detected.some((d) => d.toType === "worker" && !d.resolved)).toBe(true);
  });

  it("runs no code detectors when the stack lacks the deps", () => {
    const bare = mkdtempSync(path.join(os.tmpdir(), "stoa-bare-"));
    writeFileSync(path.join(bare, "package.json"), JSON.stringify({ dependencies: {} }));
    const r = scanCodeFlows(bare, []);
    expect(r.detectorsRun).not.toContain("supabase-js-data-access");
    rmSync(bare, { recursive: true, force: true });
  });
});
