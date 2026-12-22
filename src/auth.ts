import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import type { EmployeeRole } from "@/types/next-auth";

function parseEmailList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

function resolveRole(email?: string | null): EmployeeRole {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (parseEmailList(process.env.ADMIN_EMAILS).has(normalized)) return "admin";
  if (parseEmailList(process.env.MANAGER_EMAILS).has(normalized)) return "manager";
  return "employee";
}

function isAllowedCompanyEmail(email?: string | null): boolean {
  const allowedDomain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!allowedDomain) return true;
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${allowedDomain}`);
}

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: {
        params: {
          // Hints Google Workspace to default to your company domain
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

if (process.env.ENABLE_DEMO_LOGIN === "true") {
  providers.push(
    Credentials({
      id: "demo",
      name: "Company Email (Demo Preview)",
      credentials: {
        email: { label: "Work Email", type: "email", placeholder: "alex@yourcompany.com" },
        role: { label: "Role", type: "text" },
      },
      async authorize(credentials) {
        const email = typeof credentials?.email === "string" ? credentials.email.trim().toLowerCase() : "";
        if (!email || !isAllowedCompanyEmail(email)) {
          return null;
        }
        const namePart = email.split("@")[0].replace(/[._-]/g, " ");
        const displayName = namePart.replace(/\b\w/g, (c) => c.toUpperCase());
        const requestedRole = credentials?.role;
        const role: EmployeeRole =
          requestedRole === "admin" || requestedRole === "manager" || requestedRole === "employee"
            ? requestedRole
            : resolveRole(email);

        return {
          id: email,
          email,
          name: displayName || "Company Employee",
          role,
        };
      },
    })
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async signIn({ account, profile, user }) {
      // Demo credentials provider already validates company email in authorize()
      if (account?.provider === "demo") {
        return true;
      }

      // Enforce verified work email from Google or Microsoft Entra ID
      const email = profile?.email ?? user?.email;
      const emailVerified =
        account?.provider === "google" ? Boolean((profile as { email_verified?: boolean })?.email_verified) : true;

      if (!emailVerified || !isAllowedCompanyEmail(email)) {
        return false;
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        const customUser = user as { role?: EmployeeRole };
        token.role = customUser.role ?? resolveRole(user.email);
      } else if (!token.role) {
        token.role = resolveRole(token.email);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = (token.role as EmployeeRole) ?? "employee";
        session.user.department = "Operations";
      }
      return session;
    },
  },
});
