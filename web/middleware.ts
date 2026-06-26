// Same-origin guard for the local API.
//
// Stoa serves a GUI that holds Cloudflare/Supabase tokens and reads/writes the
// user's repo. The server binds to 127.0.0.1, but that alone does not stop a
// malicious web page the user happens to have open from calling the local API
// (CSRF), nor a DNS-rebinding attack (where evil.com resolves to 127.0.0.1).
//
// This middleware rejects any /api/* request that isn't same-origin:
//   - the served Host must be loopback (defeats DNS rebinding — after rebinding
//     the browser still sends Host: evil.com);
//   - a present Origin must match the Host (defeats cross-origin fetch);
//   - Sec-Fetch-Site must not be cross-site / same-site.
// Non-browser clients (curl, the CLI's own health checks) send none of these
// headers and are allowed — they already have local machine access.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

function forbidden(reason: string) {
  return NextResponse.json({ error: `Blocked by Stoa (${reason}).` }, { status: 403 });
}

export function middleware(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  const hostname = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  if (!LOOPBACK.has(hostname)) {
    return forbidden("non-local host"); // DNS-rebinding defense
  }

  const origin = req.headers.get("origin");
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      return forbidden("bad origin");
    }
    if (originHost !== host) return forbidden("cross-origin request");
  }

  const site = req.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") {
    return forbidden("cross-site request");
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
