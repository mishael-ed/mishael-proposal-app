import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// Internal tool: everything needs the team passcode except the sign-in page and the client's
// proposal link (/p/<token>), which only shows a document once it has been approved and sent.
const PUBLIC = [/^\/login$/, /^\/api\/login$/, /^\/p\/[^/]+$/];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();

  const passcode = process.env.APP_PASSCODE?.trim();
  if (!passcode) {
    // Locally the app runs open for development. A deployment without a passcode would let
    // anyone spend the AI budget, so it refuses to serve instead.
    if (process.env.VERCEL) {
      return new NextResponse("This app is not configured: APP_PASSCODE must be set.", { status: 503 });
    }
    return NextResponse.next();
  }

  const secret = process.env.SESSION_SECRET?.trim() || `derived-session-secret:${passcode}`;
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
