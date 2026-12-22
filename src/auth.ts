import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { authConfig } from "@/auth.config";
import { isPermanentAdminEmail } from "@/lib/dashboard-data";
import { getDashboardSnapshot, getUserAccount } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import type { EmployeeRole } from "@/types/next-auth";

class PendingApprovalError extends CredentialsSignin {
  code = "pending_approval";
}

class SuspendedAccountError extends CredentialsSignin {
  code = "suspended_account";
}

function parseEmailList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

function resolveFallbackRole(email?: string | null): EmployeeRole {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (isPermanentAdminEmail(normalized) || parseEmailList(process.env.ADMIN_EMAILS).has(normalized)) {
    return "admin";
  }
  if (parseEmailList(process.env.MANAGER_EMAILS).has(normalized)) return "manager";
  return "employee";
}

function isAllowedCompanyEmail(email?: string | null): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  if (isPermanentAdminEmail(normalized) || parseEmailList(process.env.ADMIN_EMAILS).has(normalized)) {
    return true;
  }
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

if (process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET) {
  providers.push(
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
      issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER,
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

      const permanentAdmin = isPermanentAdminEmail(email);

      if (!permanentAdmin) {
        if (employee?.verificationStatus === "suspended") {
          throw new SuspendedAccountError();
        }
        if (!employee || employee.verificationStatus === "pending") {
          throw new PendingApprovalError();
        }
      }

      return {
        id: employee?.id ?? email,
        email,
        name: employee?.name || account.name,
        role: permanentAdmin ? "admin" : employee!.role,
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

      const email = (profile?.email ?? user?.email)?.trim().toLowerCase();
      const emailVerified =
        account?.provider === "google"
          ? Boolean((profile as { email_verified?: boolean })?.email_verified)
          : true;

      if (!emailVerified || !isAllowedCompanyEmail(email)) {
        return false;
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        const customUser = user as { role?: EmployeeRole; department?: string };
        token.role = isPermanentAdminEmail(user.email)
          ? "admin"
          : customUser.role ?? resolveFallbackRole(user.email);
        token.department = customUser.department ?? "Unassigned";
      } else if (isPermanentAdminEmail(token.email)) {
        token.role = "admin";
      } else if (!token.role) {
        token.role = resolveFallbackRole(token.email);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = isPermanentAdminEmail(session.user.email)
          ? "admin"
          : (token.role as EmployeeRole) ?? "employee";
        session.user.department = (token.department as string) ?? "Unassigned";
      }
      return session;
    },
  },
});
