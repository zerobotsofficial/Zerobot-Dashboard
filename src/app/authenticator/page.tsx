import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import AuthenticatorClient from "@/components/AuthenticatorClient";
import { isPermanentAdminEmail } from "@/lib/dashboard-data";
import { getDashboardSnapshot } from "@/lib/db";
import { getTotpSigningKey, verifyCookieValue } from "@/lib/totp";

export const dynamic = "force-dynamic";

export default async function AuthenticatorPage() {
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  const email = session.user.email.toLowerCase();
  const permanentAdmin = isPermanentAdminEmail(email);

  if (!permanentAdmin) {
    const snapshot = await getDashboardSnapshot();
    const currentEmployee = snapshot.employees.find(
      (e) => e.email.toLowerCase() === email
    );
    if (currentEmployee?.verificationStatus === "suspended") {
      redirect("/login?error=suspended");
    }
    if (!currentEmployee || currentEmployee.verificationStatus !== "verified") {
      redirect("/login?error=pending_approval");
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
      demoMode={process.env.ENABLE_DEMO_LOGIN === "true"}
      onSignOut={handleSignOut}
    />
  );
}
