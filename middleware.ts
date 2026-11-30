import { NextRequest, NextResponse } from "next/server";

// HTTP Basic Auth for /admin and /api/admin.
// Credentials from Vercel env: ADMIN_USER (default "nick") and ADMIN_PASSWORD.
export function middleware(req: NextRequest) {
  const user = process.env.ADMIN_USER || "nick";
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return new NextResponse("Admin not configured. Set ADMIN_PASSWORD.", { status: 503 });
  const header = req.headers.get("authorization") || "";
  if (header.startsWith("Basic ")) {
    const decoded = atob(header.slice(6));
    const i = decoded.indexOf(":");
    if (decoded.slice(0, i) === user && decoded.slice(i + 1) === pass) return NextResponse.next();
  }
  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Fifty Pages Admin", charset="UTF-8"' },
  });
}

export const config = { matcher: ["/admin", "/admin/:path*", "/api/admin", "/api/admin/:path*"] };
