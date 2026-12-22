import type { NextAuthConfig } from "next-auth";
import type { EmployeeRole } from "@/types/next-auth";

export const authConfig: NextAuthConfig = {
  trustHost: true,
  providers: [],
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const customUser = user as { role?: EmployeeRole; department?: string };
        token.role = customUser.role ?? "employee";
        token.department = customUser.department ?? "Unassigned";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = (token.role as EmployeeRole) ?? "employee";
        session.user.department = (token.department as string) ?? "Unassigned";
      }
      return session;
    },
  },
};
