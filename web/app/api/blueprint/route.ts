// GET  /api/blueprint            -> verify architecture.md against reality
// GET  /api/blueprint?sample=1    -> sample blueprint (green + red demo)
// POST /api/blueprint  { action: "generate" }
//        -> write a starter architecture.md (only if missing), then verify

import { promises as fs } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { sampleResources as cfSample } from "@/lib/cloudflare/sample";
import { buildExportJson as cfExportJson } from "@/lib/cloudflare/snippets";
import { scanCodeFlows } from "@/lib/codeflow/scan";
import { generateBlueprintMarkdown } from "@/lib/architecture/template";
import { sampleBlueprintMarkdown, sampleSources } from "@/lib/architecture/sample";
import type { BlueprintResult } from "@/lib/architecture/types";
import { extractBlueprintBlock } from "@/lib/architecture/parse";
import {
  blueprintLocation,
  loadRealSources,
  parseBlueprint,
  readBlueprintFile,
  verify,
  writeBlueprintFile,
} from "@/lib/architecture/verify";
import { sampleResources as sbSample } from "@/lib/supabase/sample";
import { buildExportJson as sbExportJson } from "@/lib/supabase/snippets";
import { targetDir } from "@/lib/paths";

export const dynamic = "force-dynamic";

async function readJson(name: string): Promise<any | null> {
  try {
    return JSON.parse(await fs.readFile(path.join(targetDir(), name), "utf-8"));
  } catch {
    return null;
  }
}

async function verifyReal(): Promise<BlueprintResult> {
  const md = await readBlueprintFile();
  const sources = await loadRealSources();
  const [cfJson, sbJson] = await Promise.all([
    readJson("cloudflare-resources.json"),
    readJson("supabase-resources.json"),
  ]);
  const cfWorkers = (cfJson?.workers ?? []).map((w: any) => ({ name: w.name, url: w.url }));
  const code = scanCodeFlows(targetDir(), cfWorkers);
  const block = md !== null ? extractBlueprintBlock(md) : null;
  const intended = block !== null ? parseBlueprint(md as string) : { nodes: [], edges: [] };
  const result = verify(
    intended,
    sources,
    { sample: false, verifiedAt: new Date().toISOString() },
    { cfJson, sbJson, code },
  );
  result.hasBlueprint = block !== null && intended.nodes.length > 0;
  result.blueprintFileExists = md !== null;
  result.hasStoaBlock = block !== null;
  result.blueprintPath = blueprintLocation() ?? undefined;
  return result;
}

export async function GET(request: Request) {
  const sample = new URL(request.url).searchParams.get("sample") === "1";
  if (sample) {
    const intended = parseBlueprint(sampleBlueprintMarkdown());
    // Same export shape Stoa writes for real, so edge/binding checks work.
    const cfJson = JSON.parse(cfExportJson(cfSample(), "Sample Account"));
    const sbJson = JSON.parse(
      sbExportJson(sbSample(), {
        name: "Sample Project",
        url: "https://sampleref.supabase.co",
        anonKey: "<anon-key>",
      }),
    );
    const result = verify(
      intended,
      sampleSources(),
      { sample: true, verifiedAt: new Date().toISOString() },
      { cfJson, sbJson, code: null }, // no code to scan in sample mode
    );
    return NextResponse.json(result);
  }
  return NextResponse.json(await verifyReal());
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action === "generate") {
    // architecture.md is owned by the user / Claude Code — Stoa only scaffolds a
    // starter when none exists, and NEVER overwrites an existing file.
    const existing = await readBlueprintFile();
    if (existing === null) {
      const [cf, sb] = await Promise.all([
        readJson("cloudflare-resources.json"),
        readJson("supabase-resources.json"),
      ]);
      await writeBlueprintFile(generateBlueprintMarkdown(cf, sb));
    } else {
      return NextResponse.json({ ...(await verifyReal()), generateSkipped: true });
    }
  }
  return NextResponse.json(await verifyReal());
}
