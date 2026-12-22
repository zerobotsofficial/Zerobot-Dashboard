import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isPermanentAdminEmail, type EmployeeItem } from "@/lib/dashboard-data";
import {
  createUserAccount,
  deleteTotpSecret,
  getDashboardSnapshot,
  getUserAccount,
  resetDashboardSnapshot,
  updateDashboardSnapshot,
  type DashboardSnapshot,
} from "@/lib/db";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await getDashboardSnapshot());
}

export async function POST(req: Request) {
  const session = await auth();
  const actorEmail = session?.user?.email?.toLowerCase() ?? "";
  if (!actorEmail || (session?.user?.role !== "admin" && !isPermanentAdminEmail(actorEmail))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    employee?: EmployeeItem;
    password?: string;
  };
  const emp = body.employee;
  const password = String(body.password ?? "");

  if (!emp || !emp.email || !emp.name) {
    return NextResponse.json({ error: "Employee name and email are required." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Login password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const normalizedEmail = emp.email.trim().toLowerCase();
  const snapshot = await getDashboardSnapshot();
  if (
    (await getUserAccount(normalizedEmail)) ||
    snapshot.employees.some((e) => e.email.toLowerCase() === normalizedEmail)
  ) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  await createUserAccount({
    email: normalizedEmail,
    name: emp.name.trim(),
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  });

  const updated = await updateDashboardSnapshot({
    employees: [...snapshot.employees, { ...emp, email: normalizedEmail }],
  });
  return NextResponse.json(updated);
}

export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<DashboardSnapshot> & {
    reset?: boolean;
    resetTotpEmail?: string;
  };

  if (body.reset && session.user.role === "admin") {
    return NextResponse.json(await resetDashboardSnapshot());
  }

  if (body.resetTotpEmail && session.user.role === "admin") {
    await deleteTotpSecret(body.resetTotpEmail);
    return NextResponse.json({ resetTotpEmail: body.resetTotpEmail });
  }

  const updated = await updateDashboardSnapshot({
    projects: body.projects,
    announcements: body.announcements,
    employees: body.employees,
    tasks: body.tasks,
    teams: body.teams,
    policy: body.policy,
    acksByEmail: body.acksByEmail,
  });

  return NextResponse.json(updated);
}
