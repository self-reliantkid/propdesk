import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";

const { auth } = NextAuth(authConfig);

const PUBLIC = ["/login", "/api/auth", "/manifest.webmanifest", "/sw.js", "/icons", "/offline", "/favicon.ico", "/api/health"];

export default auth((req) => {
  const { pathname } = req.nextUrl;

  // CSRF defence for API routes: state-changing requests must come from our own origin.
  // (Server actions get the same check from Next.js; Auth.js endpoints use their own CSRF token.)
  if (pathname.startsWith("/api/") && !pathname.startsWith("/api/auth") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (!origin || !host || new URL(origin).host !== host) {
      return NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 });
    }
  }

  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/") || pathname.startsWith(p))) return NextResponse.next();

  if (!req.auth) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const url = new URL("/login", req.nextUrl.origin);
    if (pathname !== "/" && pathname !== "/dashboard") url.searchParams.set("next", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
