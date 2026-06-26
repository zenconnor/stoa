// POST /api/cloudflare/connect  { token, accountId? }
//
// Verifies the API token, resolves the account, and stores a local session.
// If the token maps to several accounts and none was chosen, returns the list
// so the GUI can show a picker (no session saved yet in that case).

import { NextResponse } from "next/server";

import { CfError, listAccounts, saveSession, verifyToken } from "@/lib/cloudflare/client";
import type { CfConnection } from "@/lib/cloudflare/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    token?: string;
    accountId?: string;
  };
  const token = body.token?.trim();
  if (!token) {
    return NextResponse.json({ error: "API token is required." }, { status: 400 });
  }

  try {
    await verifyToken(token);

    const accounts = await listAccounts(token);
    if (accounts.length === 0) {
      return NextResponse.json(
        { error: "Token is valid but has no accessible accounts." },
        { status: 400 },
      );
    }

    // Resolve which account to use.
    let chosen = body.accountId
      ? accounts.find((a) => a.id === body.accountId)
      : accounts.length === 1
        ? accounts[0]
        : undefined;

    if (!chosen) {
      // Multiple accounts and none picked — ask the GUI to choose.
      const conn: CfConnection = {
        connected: false,
        source: null,
        account: null,
        accounts,
      };
      return NextResponse.json(conn);
    }

    await saveSession({ token, accountId: chosen.id, accountName: chosen.name });

    const conn: CfConnection = {
      connected: true,
      source: "session",
      account: { id: chosen.id, name: chosen.name },
    };
    return NextResponse.json(conn);
  } catch (err) {
    const status = err instanceof CfError ? (err.status === 401 ? 401 : 400) : 500;
    const message =
      err instanceof CfError
        ? err.message
        : "Could not reach Cloudflare. Check your network and try again.";
    return NextResponse.json({ error: message }, { status });
  }
}
