// GET /api/supabase/resources           -> live schema + functions/storage/auth
// GET /api/supabase/resources?sample=1   -> notional sample (no creds)

import { NextResponse } from "next/server";

import { getCredentials, getServiceRoleKey, getResources } from "@/lib/supabase/client";
import { resourcesToArchitecture } from "@/lib/supabase/graph";
import { sampleResources } from "@/lib/supabase/sample";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const sample = new URL(request.url).searchParams.get("sample") === "1";

  if (sample) {
    const resources = sampleResources();
    return NextResponse.json({
      resources,
      architecture: resourcesToArchitecture(resources, "Sample Project"),
      sample: true,
    });
  }

  const creds = await getCredentials();
  if (!creds?.projectRef) {
    return NextResponse.json({ error: "Not connected to a Supabase project." }, { status: 401 });
  }

  // The service_role key is only used server-side here (storage fallback); it is
  // never included in the response.
  const serviceRole = await getServiceRoleKey(creds.token, creds.projectRef).catch(() => undefined);
  const resources = await getResources(creds.token, creds.projectRef, serviceRole);
  const projectName = creds.projectName ?? creds.projectRef;

  return NextResponse.json({
    resources,
    architecture: resourcesToArchitecture(resources, projectName),
    sample: false,
  });
}
