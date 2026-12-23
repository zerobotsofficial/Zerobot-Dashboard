import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { getTotpSigningKey, verifyCookieValue } from "@/lib/totp";

const { auth } = NextAuth(authConfig);

export default auth(async (req) => {
  const isLoggedIn = Boolean(req.auth);
  const path = req.nextUrl.pathname;
  const isOnLogin = path.startsWith("/login");
  const isOnAuthenticator = path.startsWith("/authenticator");
  const isTotpApi = path.startsWith("/api/totp");

  if (!isLoggedIn) {
    if (!isOnLogin) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.next();
  }

  if (isTotpApi) {
    return NextResponse.next();
  }

  const email = req.auth?.user?.email?.toLowerCase();
  const twoFactorCookie = req.cookies.get("zb_2fa_ok")?.value;
  const verified = await verifyCookieValue<{ email: string }>(
    twoFactorCookie,
    getTotpSigningKey()
  );
  const is2faValid = Boolean(verified && email && verified.email === email);

  if (!is2faValid && !isOnAuthenticator) {
    return NextResponse.redirect(new URL("/authenticator", req.url));
  }

  if (is2faValid && (isOnLogin || isOnAuthenticator)) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!api/auth|api/progress-sheet/slack|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map)$).*)",
  ],
};
