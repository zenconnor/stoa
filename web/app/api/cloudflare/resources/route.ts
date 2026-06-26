// GET /api/cloudflare/resources            -> live workers/queues/storage + graph
// GET /api/cloudflare/resources?sample=1    -> notional sample data (no creds)
//
// Returns both the raw resource lists (for the status block) and an
// Architecture-shaped graph (for the schematic diagram).

import { NextResponse } from "next/server";

import { getCredentials, getResources } from "@/lib/cloudflare/client";
import { resourcesToArchitecture } from "@/lib/cloudflare/graph";
import { sampleResources } from "@/lib/cloudflare/sample";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const sample = new URL(request.url).searchParams.get("sample") === "1";

  if (sample) {
    const resources = sampleResources();
    return NextResponse.json({
      resources,
      architecture: resourcesToArchitecture(resources, "Sample Account"),
      sample: true,
    });
  }

  const creds = await getCredentials();
  if (!creds) {
    return NextResponse.json({ error: "Not connected to Cloudflare." }, { status: 401 });
  }
  if (!creds.accountId) {
    return NextResponse.json(
      { error: "No account selected. Reconnect and choose an account." },
      { status: 400 },
    );
  }

  const resources = await getResources(creds.token, creds.accountId);
  const accountName = creds.accountName ?? creds.accountId;
  return NextResponse.json({
    resources,
    architecture: resourcesToArchitecture(resources, accountName),
    sample: false,
  });
}
