import type { DefaultSession } from "next-auth";

export type EmployeeRole = "employee" | "manager" | "executive" | "admin";

declare module "next-auth" {
  interface Session {
    user: {
      role: EmployeeRole;
      department: string;
    } & DefaultSession["user"];
  }
}
