import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// Internal tool: everything needs a signed-in account except the sign-in page and the client's
// proposal link (/p/<token>), which only shows a document once it has been approved and sent.
// This only checks the sign-in. What each role may do is enforced in the API handlers.
const PUBLIC = [/^\/login$/, /^\/api\/login$/, /^\/api\/keepalive$/, /^\/p\/[^/]+(\/pdf)?$/];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();

  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return new NextResponse("This app is not configured: SESSION_SECRET must be set.", { status: 503 });
  if (await verifySession(secret, req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Sign in first." } }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
