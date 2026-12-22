import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { auth } from "@/auth";
import { deleteTotpSecret, getTotpSecret } from "@/lib/db";
import {
  buildOtpAuthUri,
  generateBase32Secret,
  getTotpSigningKey,
  signCookieValue,
  verifyCookieValue,
} from "@/lib/totp";

export const runtime = "nodejs";

interface TotpCookie {
  email: string;
  secret: string;
}

export async function GET() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const key = getTotpSigningKey();
  const cookieStore = await cookies();

  const dbSecret = await getTotpSecret(email);
  const enrolledCookie = await verifyCookieValue<TotpCookie>(
    cookieStore.get("zb_totp_enrolled")?.value,
    key
  );
  if (dbSecret || (enrolledCookie && enrolledCookie.email === email)) {
    return NextResponse.json({
      enrolled: true,
      email,
      qrDataUrl: null,
      manualKey: null,
    });
  }

  let pending = await verifyCookieValue<TotpCookie>(
    cookieStore.get("zb_totp_pending")?.value,
    key
  );
  if (!pending || pending.email !== email) {
    pending = { email, secret: generateBase32Secret(20) };
  }

  const otpauthUri = buildOtpAuthUri(email, pending.secret, "ZEROBOTS");
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: { dark: "#090d14", light: "#ffffff" },
  });

  const signedPending = await signCookieValue(
    pending as unknown as Record<string, unknown>,
    key
  );

  const response = NextResponse.json({
    enrolled: false,
    email,
    qrDataUrl,
    manualKey: pending.secret,
  });

  response.cookies.set("zb_totp_pending", signedPending, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 15,
  });

  return response;
}

export async function DELETE() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await deleteTotpSecret(email);
  const response = NextResponse.json({ reset: true });
  response.cookies.delete("zb_totp_enrolled");
  response.cookies.delete("zb_totp_pending");
  response.cookies.delete("zb_2fa_ok");
  return response;
}
