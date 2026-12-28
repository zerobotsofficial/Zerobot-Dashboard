import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getTotpSecret, setTotpSecret } from "@/lib/db";
import { isDemoModeEnabled } from "@/lib/server-auth";
import {
  getTotpSigningKey,
  signCookieValue,
  verifyCookieValue,
  verifyTotpCode,
} from "@/lib/totp";

export const runtime = "nodejs";

interface TotpCookie {
  email: string;
  secret: string;
}

export async function POST(req: Request) {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    code?: string;
    skipDemo?: boolean;
  };

  const key = getTotpSigningKey();

  const isProd = process.env.NODE_ENV === "production";

  if (body.skipDemo && isDemoModeEnabled()) {
    const signed2fa = await signCookieValue({ email, mode: "demo", ts: Date.now() }, key);
    const res = NextResponse.json({ verified: true, mode: "demo" });
    res.cookies.set("zb_2fa_ok", signed2fa, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  }

  const code = String(body.code ?? "").trim();
  const cookieStore = await cookies();

  const dbSecret = await getTotpSecret(email);
  const enrolled = await verifyCookieValue<TotpCookie>(
    cookieStore.get("zb_totp_enrolled")?.value,
    key
  );
  const pending = await verifyCookieValue<TotpCookie>(
    cookieStore.get("zb_totp_pending")?.value,
    key
  );

  const activeSecret =
    dbSecret ??
    (enrolled && enrolled.email === email
      ? enrolled.secret
      : pending && pending.email === email
        ? pending.secret
        : null);

  if (!activeSecret) {
    return NextResponse.json(
      { error: "Authenticator setup expired. Please refresh the QR code." },
      { status: 400 }
    );
  }

  const valid = await verifyTotpCode(activeSecret, code, 1);
  if (!valid) {
    return NextResponse.json(
      { error: "Invalid 6-digit Google Authenticator code. Please try again." },
      { status: 400 }
    );
  }

  await setTotpSecret(email, activeSecret);
  const signedEnrolled = await signCookieValue({ email, secret: activeSecret }, key);
  const signed2fa = await signCookieValue({ email, mode: "totp", ts: Date.now() }, key);

  const res = NextResponse.json({ verified: true, mode: "totp" });
  res.cookies.set("zb_totp_enrolled", signedEnrolled, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  res.cookies.set("zb_2fa_ok", signed2fa, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  res.cookies.delete("zb_totp_pending");
  return res;
}
