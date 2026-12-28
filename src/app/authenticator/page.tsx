import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import AuthenticatorClient from "@/components/AuthenticatorClient";
import { getDashboardSnapshot } from "@/lib/db";
import { isConfiguredAdminEmail, isDemoModeEnabled } from "@/lib/server-auth";
import { getTotpSigningKey, verifyCookieValue } from "@/lib/totp";

export const dynamic = "force-dynamic";

export default async function AuthenticatorPage() {
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  const email = session.user.email.toLowerCase();
  const adminUser = isConfiguredAdminEmail(email);

  if (!adminUser) {
    const snapshot = await getDashboardSnapshot();
    const currentEmployee = snapshot.employees.find(
      (e) => e.email.toLowerCase() === email
    );
    if (currentEmployee?.verificationStatus === "suspended") {
      redirect("/login?error=suspended");
    }
    if (!currentEmployee || currentEmployee.verificationStatus !== "verified") {
      redirect("/login?error=not_provisioned");
    }
  }
  const cookieStore = await cookies();
  const verifiedCookie = await verifyCookieValue<{ email: string }>(
    cookieStore.get("zb_2fa_ok")?.value,
    getTotpSigningKey()
  );

  if (verifiedCookie && verifiedCookie.email === email) {
    redirect("/");
  }

  async function handleSignOut() {
    "use server";
    const store = await cookies();
    store.delete("zb_2fa_ok");
    await signOut({ redirectTo: "/login" });
  }

  return (
    <AuthenticatorClient
      email={email}
      demoMode={isDemoModeEnabled()}
      onSignOut={handleSignOut}
    />
  );
}
