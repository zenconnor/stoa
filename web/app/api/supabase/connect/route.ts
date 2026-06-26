// POST /api/supabase/connect  { token, projectRef? }
//
// Validates the PAT (by listing projects), resolves the project, stores a local
// session, and returns the connection (URL + anon key; never service_role).

import { NextResponse } from "next/server";

import {
  SbError,
  getApiKeys,
  listProjects,
  projectUrl,
  saveSession,
} from "@/lib/supabase/client";
import type { SbConnection } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    token?: string;
    projectRef?: string;
  };
  const token = body.token?.trim();
  if (!token) {
    return NextResponse.json({ error: "Personal access token is required." }, { status: 400 });
  }

  try {
    const projects = await listProjects(token);
    if (projects.length === 0) {
      return NextResponse.json(
        { error: "Token is valid but has no accessible projects." },
        { status: 400 },
      );
    }

    const chosen = body.projectRef
      ? projects.find((p) => p.ref === body.projectRef)
      : projects.length === 1
        ? projects[0]
        : undefined;

    if (!chosen) {
      return NextResponse.json({
        connected: false,
        source: null,
        project: null,
        projects,
      } satisfies SbConnection);
    }

    const { anon } = await getApiKeys(token, chosen.ref);
    const url = projectUrl(chosen.ref);
    await saveSession({
      token,
      projectRef: chosen.ref,
      projectName: chosen.name,
      url,
      anonKey: anon,
    });

    return NextResponse.json({
      connected: true,
      source: "session",
      project: { ref: chosen.ref, name: chosen.name },
      url,
      anonKey: anon,
    } satisfies SbConnection);
  } catch (err) {
    const status = err instanceof SbError ? (err.status === 401 ? 401 : 400) : 500;
    const message =
      err instanceof SbError
        ? err.message
        : "Could not reach Supabase. Check your network and try again.";
    return NextResponse.json({ error: message }, { status });
  }
}
