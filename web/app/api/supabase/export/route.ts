// POST /api/supabase/export   { sample?: boolean }
//
// Writes the project's resources to the project root as:
//   - supabase-resources.json  (machine-readable: schema + supabase-js snippets)
//   - SUPABASE.md              (human/Claude-readable guide)
//
// The service_role key is never written.

import { promises as fs } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { getCredentials, getResources, projectUrl } from "@/lib/supabase/client";
import { sampleResources } from "@/lib/supabase/sample";
import { buildExportJson, buildExportMarkdown, type SbProjectInfo } from "@/lib/supabase/snippets";
import { targetDir } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { sample?: boolean };

  let resources;
  let project: SbProjectInfo;

  if (body.sample) {
    resources = sampleResources();
    project = {
      name: "Sample Project",
      url: "https://sampleref.supabase.co",
      anonKey: "<anon-key>",
    };
  } else {
    const creds = await getCredentials();
    if (!creds?.projectRef) {
      return NextResponse.json({ error: "Not connected to a Supabase project." }, { status: 401 });
    }
    resources = await getResources(creds.token, creds.projectRef);
    project = {
      name: creds.projectName ?? creds.projectRef,
      url: creds.url ?? projectUrl(creds.projectRef),
      anonKey: creds.anonKey,
    };
  }

  const json = buildExportJson(resources, project);
  const md = buildExportMarkdown(resources, project);
  await fs.writeFile(path.join(targetDir(), "supabase-resources.json"), json, "utf-8");
  await fs.writeFile(path.join(targetDir(), "SUPABASE.md"), md, "utf-8");

  return NextResponse.json({
    wrote: ["supabase-resources.json", "SUPABASE.md"],
    counts: {
      tables: resources.tables.length,
      functions: resources.functions.length,
      edgeFunctions: resources.edgeFunctions.length,
      buckets: resources.buckets.length,
    },
  });
}
