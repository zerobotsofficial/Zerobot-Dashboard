import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  isInReportingSubtree,
  isPermanentAdminEmail,
  normalizeEmployeeRole,
  type DailyTaskLog,
  type EmployeeItem,
} from "@/lib/dashboard-data";
import { getDashboardSnapshot, type DashboardSnapshot } from "@/lib/db";
import { getTotpSigningKey, verifyCookieValue } from "@/lib/totp";
import type { EmployeeRole } from "@/types/next-auth";

export function isConfiguredAdminEmail(email?: string | null): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  if (isPermanentAdminEmail(normalized)) return true;
  const adminList = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return adminList.includes(normalized);
}

export interface AuthorizedContext {
  email: string;
  name: string;
  role: EmployeeRole;
  employee: EmployeeItem | null;
  snapshot: DashboardSnapshot;
  isAdmin: boolean;
  isManager: boolean;
  canManage: boolean;
}

export async function getAuthorizedContext(): Promise<
  { ctx: AuthorizedContext; error: null } | { ctx: null; error: NextResponse }
> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const cookieStore = await cookies();
  const verified2fa = await verifyCookieValue<{ email: string }>(
    cookieStore.get("zb_2fa_ok")?.value,
    getTotpSigningKey()
  );
  if (!verified2fa || verified2fa.email !== email) {
    return {
      ctx: null,
      error: NextResponse.json(
        { error: "Two-factor verification required." },
        { status: 403 }
      ),
    };
  }

  const snapshot = await getDashboardSnapshot();
  const employee =
    snapshot.employees.find((e) => e.email.trim().toLowerCase() === email) ?? null;
  const adminEmail = isConfiguredAdminEmail(email);

  if (!adminEmail) {
    if (!employee || employee.verificationStatus === "suspended") {
      return {
        ctx: null,
        error: NextResponse.json(
          { error: "Account is not active. Contact your Admin." },
          { status: 403 }
        ),
      };
    }
    if (employee.verificationStatus !== "verified") {
      return {
        ctx: null,
        error: NextResponse.json(
          { error: "Account is awaiting Admin verification." },
          { status: 403 }
        ),
      };
    }
  }

  const role: EmployeeRole = adminEmail
    ? "admin"
    : normalizeEmployeeRole(employee?.role ?? session?.user?.role);

  return {
    ctx: {
      email,
      name: employee?.name ?? session?.user?.name ?? "Employee",
      role,
      employee,
      snapshot,
      isAdmin: role === "admin",
      isManager: role === "manager",
      canManage: role === "admin" || role === "manager",
    },
    error: null,
  };
}

export async function requireAdmin(): Promise<
  { ctx: AuthorizedContext; error: null } | { ctx: null; error: NextResponse }
> {
  const res = await getAuthorizedContext();
  if (res.error) return res;
  if (!res.ctx.isAdmin) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Admin access required." }, { status: 403 }),
    };
  }
  return res;
}

export function canAssignTaskTo(
  actor: { role: EmployeeRole; employee: EmployeeItem | null },
  target: EmployeeItem,
  employees: EmployeeItem[]
): boolean {
  if (target.verificationStatus !== "verified" || target.role === "admin") {
    return false;
  }
  if (actor.role === "admin") return true;
  if (actor.role === "manager" && actor.employee) {
    return (
      target.id === actor.employee.id ||
      isInReportingSubtree(actor.employee.id, target.id, employees)
    );
  }
  return false;
}

export function canApproveDailyLogEntry(
  actor: { role: EmployeeRole; employee: EmployeeItem | null },
  log: DailyTaskLog,
  employees: EmployeeItem[]
): boolean {
  if (actor.employee && log.employeeId === actor.employee.id) return false;
  if (actor.role === "admin") return true;
  if (actor.role === "manager" && actor.employee) {
    return isInReportingSubtree(actor.employee.id, log.employeeId, employees);
  }
  return false;
}

export function isDemoModeEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_DEMO_LOGIN === "true"
  );
}
