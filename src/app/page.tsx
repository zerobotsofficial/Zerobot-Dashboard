import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import DashboardClient from "@/components/DashboardClient";
import {
  getDashboardSnapshot,
  getTotpSecret,
  listEnrolledTotpEmails,
} from "@/lib/db";
import { normalizeEmployeeRole } from "@/lib/dashboard-data";
import { isConfiguredAdminEmail } from "@/lib/server-auth";
import { getTotpSigningKey, verifyCookieValue } from "@/lib/totp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const email = (session.user.email ?? "").toLowerCase();
  const cookieStore = await cookies();
  const verified2fa = await verifyCookieValue<{ email: string; mode?: string }>(
    cookieStore.get("zb_2fa_ok")?.value,
    getTotpSigningKey()
  );

  if (!verified2fa || verified2fa.email !== email) {
    redirect("/authenticator");
  }

  const totpCookie = await verifyCookieValue<{ email: string }>(
    cookieStore.get("zb_totp_enrolled")?.value,
    getTotpSigningKey()
  );
  const totpEnrolled = Boolean(
    (await getTotpSecret(email)) || (totpCookie && totpCookie.email === email)
  );

  const snapshot = await getDashboardSnapshot();
  const adminUser = isConfiguredAdminEmail(email);
  const enrolledEmails = adminUser ? await listEnrolledTotpEmails() : [];
  const currentEmployee = snapshot.employees.find(
    (e) => e.email.toLowerCase() === email
  );

  if (!adminUser) {
    if (currentEmployee?.verificationStatus === "suspended") {
      redirect("/login?error=suspended");
    }
    if (!currentEmployee || currentEmployee.verificationStatus !== "verified") {
      redirect("/login?error=not_provisioned");
    }
  }

  async function handleSignOut() {
    "use server";
    const store = await cookies();
    store.delete("zb_2fa_ok");
    await signOut({ redirectTo: "/login" });
  }

  return (
    <DashboardClient
      user={{
        name: currentEmployee?.name ?? session.user.name ?? "Employee",
        email: session.user.email ?? "",
        role: adminUser
          ? "admin"
          : normalizeEmployeeRole(currentEmployee?.role ?? session.user.role),
        department:
          currentEmployee?.department ?? session.user.department ?? "Unassigned",
        totpEnrolled,
      }}
      allowedDomain={process.env.ALLOWED_EMAIL_DOMAIN || "zerobots.com"}
      initialSnapshot={snapshot}
      enrolledTotpEmails={enrolledEmails}
      onSignOut={handleSignOut}
    />
  );
}
