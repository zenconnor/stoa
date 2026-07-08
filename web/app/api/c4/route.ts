// GET /api/c4 — parse architecture.md and derive a C4 model (no writes).
//
// Reuses the same read path as the Blueprint view, then lifts the flat graph
// into C4 levels via deriveC4(). Read-only: never edits architecture.md.

import { NextResponse } from "next/server";

import { deriveC4, parseC4Groups } from "@/lib/architecture/c4";
import { extractBlueprintBlock, parseBlueprint } from "@/lib/architecture/parse";
import { blueprintLocation, readBlueprintFile } from "@/lib/architecture/verify";

export const dynamic = "force-dynamic";

export async function GET() {
  const md = await readBlueprintFile();
  const blueprintPath = blueprintLocation() ?? undefined;
  const block = md !== null ? extractBlueprintBlock(md) : null;

  if (md === null || block === null) {
    return NextResponse.json({
      blueprintFileExists: md !== null,
      hasStoaBlock: false,
      blueprintPath,
      model: null,
    });
  }

  const arch = parseBlueprint(md);
  const model = deriveC4(arch, { explicit: parseC4Groups(md) });

  return NextResponse.json({
    blueprintFileExists: true,
    hasStoaBlock: true,
    blueprintPath,
    nodeCount: arch.nodes.length,
    edgeCount: arch.edges.length,
    model,
    // Original graph so the client can expand a collapsed container into its
    // members + member-level connections (the C4 model alone is lossy).
    nodes: arch.nodes,
    edges: arch.edges,
  });
}
