// GET    /api/supabase/connection  -> current connection (no PAT, no service_role)
// DELETE /api/supabase/connection  -> disconnect

import { NextResponse } from "next/server";

import {
  clearSession,
  getApiKeys,
  getCredentials,
  listProjects,
  projectUrl,
} from "@/lib/supabase/client";
import type { SbConnection } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const creds = await getCredentials();
  if (!creds) {
    return NextResponse.json({
      connected: false,
      source: null,
      project: null,
    } satisfies SbConnection);
  }

  // Token present but no project chosen yet (e.g. env/CLI without `supabase link`).
  if (!creds.projectRef) {
    const projects = await listProjects(creds.token).catch(() => []);
    return NextResponse.json({
      connected: false,
      source: creds.source,
      project: null,
      projects,
    } satisfies SbConnection);
  }

  const url = creds.url ?? projectUrl(creds.projectRef);
  let anonKey = creds.anonKey;
  if (!anonKey) {
    const keys = await getApiKeys(creds.token, creds.projectRef).catch(() => ({
      anon: undefined as string | undefined,
    }));
    anonKey = keys.anon;
  }

  return NextResponse.json({
    connected: true,
    source: creds.source,
    project: { ref: creds.projectRef, name: creds.projectName ?? creds.projectRef },
    url,
    anonKey,
  } satisfies SbConnection);
}

export async function DELETE() {
  await clearSession();
  return NextResponse.json({
    connected: false,
    source: null,
    project: null,
  } satisfies SbConnection);
}
