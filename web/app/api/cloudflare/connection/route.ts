// GET    /api/cloudflare/connection  -> current connection status (no token)
// DELETE /api/cloudflare/connection  -> disconnect (clears stored session)

import { NextResponse } from "next/server";

import { clearSession, getCredentials } from "@/lib/cloudflare/client";
import type { CfConnection } from "@/lib/cloudflare/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const creds = await getCredentials();
  if (!creds) {
    const body: CfConnection = { connected: false, source: null, account: null };
    return NextResponse.json(body);
  }
  const body: CfConnection = {
    connected: true,
    source: creds.source,
    account: creds.accountId
      ? { id: creds.accountId, name: creds.accountName ?? creds.accountId }
      : null,
  };
  return NextResponse.json(body);
}

export async function DELETE() {
  await clearSession();
  return NextResponse.json({
    connected: false,
    source: null,
    account: null,
  } satisfies CfConnection);
}
