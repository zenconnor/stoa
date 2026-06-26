// POST /api/cloudflare/export   { sample?: boolean }
//
// Writes the current Cloudflare resources to the *project root* as:
//   - cloudflare-resources.json  (machine-readable: data + wrangler snippets)
//   - CLOUDFLARE.md              (human/Claude-readable guide)
//
// These let a Claude Code session `Read` exactly how to build against the
// account's Workers, Queues and R2 buckets.

import { promises as fs } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { getCredentials, getResources } from "@/lib/cloudflare/client";
import { sampleResources } from "@/lib/cloudflare/sample";
import { buildExportJson, buildExportMarkdown } from "@/lib/cloudflare/snippets";
import { targetDir } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { sample?: boolean };

  let resources;
  let account;
  if (body.sample) {
    resources = sampleResources();
    account = "Sample Account";
  } else {
    const creds = await getCredentials();
    if (!creds?.accountId) {
      return NextResponse.json({ error: "Not connected to Cloudflare." }, { status: 401 });
    }
    resources = await getResources(creds.token, creds.accountId);
    account = creds.accountName ?? creds.accountId;
  }

  const json = buildExportJson(resources, account);
  const md = buildExportMarkdown(resources, account);

  const jsonPath = path.join(targetDir(), "cloudflare-resources.json");
  const mdPath = path.join(targetDir(), "CLOUDFLARE.md");
  await fs.writeFile(jsonPath, json, "utf-8");
  await fs.writeFile(mdPath, md, "utf-8");

  return NextResponse.json({
    wrote: ["cloudflare-resources.json", "CLOUDFLARE.md"],
    counts: {
      workers: resources.workers.length,
      queues: resources.queues.length,
      buckets: resources.buckets.length,
    },
  });
}
