import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { authConfig } from "@/auth.config";
import { isPermanentAdminEmail, normalizeEmployeeRole } from "@/lib/dashboard-data";
import { getDashboardSnapshot, getUserAccount } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import type { EmployeeRole } from "@/types/next-auth";

class PendingApprovalError extends CredentialsSignin {
  code = "pending_approval";
}

class SuspendedAccountError extends CredentialsSignin {
  code = "suspended_account";
}

class NotProvisionedError extends CredentialsSignin {
  code = "not_provisioned";
}

function parseEmailList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

function isAdminEmail(email?: string | null): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  return (
    isPermanentAdminEmail(normalized) ||
    parseEmailList(process.env.ADMIN_EMAILS).has(normalized)
  );
}

function resolveFallbackRole(email?: string | null): EmployeeRole {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (isAdminEmail(normalized)) return "admin";
  if (parseEmailList(process.env.MANAGER_EMAILS).has(normalized)) return "manager";
  return "employee";
}

function isAllowedCompanyEmail(email?: string | null): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  if (isAdminEmail(normalized)) return true;
  const allowedDomain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!allowedDomain) return true;
  return normalized.endsWith(`@${allowedDomain}`);
}

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: {
        params: {
          hd: process.env.ALLOWED_EMAIL_DOMAIN || undefined,
          prompt: "select_account",
        },
      },
    })
  );
}

providers.push(
  Credentials({
    id: "credentials",
    name: "Email & Password",
    credentials: {
      email: { label: "Work Email or User ID", type: "text" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const identifier =
        typeof credentials?.email === "string" ? credentials.email.trim() : "";
      const password = typeof credentials?.password === "string" ? credentials.password : "";
      if (!identifier || !password) return null;

      const snapshot = await getDashboardSnapshot();
      let email = identifier.toLowerCase();
      let employee = snapshot.employees.find((e) => e.email.toLowerCase() === email);

      if (!identifier.includes("@")) {
        const normalizeCode = (val: string) =>
          val.trim().toLowerCase().replace(/[\s-]+/g, "");
        const targetCode = normalizeCode(identifier);
        employee = snapshot.employees.find(
          (e) => normalizeCode(e.employeeCode) === targetCode
        );
        if (!employee) {
          return null;
        }
        email = employee.email.trim().toLowerCase();
      }

      const account = await getUserAccount(email);
      if (!account || !verifyPassword(password, account.passwordHash)) {
        return null;
      }

      const adminUser = isAdminEmail(email);

      if (!adminUser) {
        if (!employee) {
          throw new NotProvisionedError();
        }
        if (employee.verificationStatus === "suspended") {
          throw new SuspendedAccountError();
        }
        if (employee.verificationStatus === "pending") {
          throw new PendingApprovalError();
        }
      }

      return {
        id: employee?.id ?? email,
        email,
        name: employee?.name || account.name,
        role: adminUser ? "admin" : normalizeEmployeeRole(employee!.role),
        department: employee?.department ?? snapshot.teams[0]?.name ?? "Unassigned",
      };
    },
  })
);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers,
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile, user }) {
      if (account?.provider === "credentials") {
        return true;
      }

      if (account?.provider !== "google") {
        return false;
      }

      const email = (profile?.email ?? user?.email)?.trim().toLowerCase();
      const emailVerified = Boolean(
        (profile as { email_verified?: boolean })?.email_verified
      );

      if (!email || !emailVerified || !isAllowedCompanyEmail(email)) {
        return false;
      }

      if (isAdminEmail(email)) {
        return true;
      }

      // Only Admin-created, verified accounts can sign in with Google
      const snapshot = await getDashboardSnapshot();
      const employee = snapshot.employees.find((e) => e.email.toLowerCase() === email);
      if (!employee) {
        return "/login?error=not_provisioned";
      }
      if (employee.verificationStatus === "suspended") {
        return "/login?error=suspended";
      }
      if (employee.verificationStatus !== "verified") {
        return "/login?error=pending_approval";
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        const customUser = user as { role?: EmployeeRole; department?: string };
        token.role = isAdminEmail(user.email)
          ? "admin"
          : normalizeEmployeeRole(customUser.role ?? resolveFallbackRole(user.email));
        token.department = customUser.department ?? "Unassigned";
      } else if (isAdminEmail(token.email)) {
        token.role = "admin";
      } else if (!token.role) {
        token.role = resolveFallbackRole(token.email);
      } else {
        token.role = normalizeEmployeeRole(String(token.role));
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = isAdminEmail(session.user.email)
          ? "admin"
          : normalizeEmployeeRole(String(token.role ?? "employee"));
        session.user.department = (token.department as string) ?? "Unassigned";
      }
      return session;
    },
  },
});
