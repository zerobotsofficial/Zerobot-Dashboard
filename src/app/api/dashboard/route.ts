import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isPermanentAdminEmail, type EmployeeItem } from "@/lib/dashboard-data";
import {
  createUserAccount,
  deleteTotpSecret,
  getDashboardSnapshot,
  getUserAccount,
  listEnrolledTotpEmails,
  resetDashboardSnapshot,
  updateDashboardSnapshot,
  updateUserAccountIdentity,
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
    dailyLogs: body.dailyLogs,
    sheetProgress: body.sheetProgress,
    sheetConfig: body.sheetConfig,
    policy: body.policy,
    acksByEmail: body.acksByEmail,
  });

  return NextResponse.json(updated);
}

export async function PUT(req: Request) {
  const session = await auth();
  const actorEmail = session?.user?.email?.toLowerCase() ?? "";
  if (!actorEmail || (session?.user?.role !== "admin" && !isPermanentAdminEmail(actorEmail))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    employeeId?: string;
    patch?: Partial<EmployeeItem>;
    newPassword?: string;
  };

  const employeeId = String(body.employeeId ?? "");
  const patch = body.patch ?? {};
  const newPassword = String(body.newPassword ?? "");

  if (!employeeId) {
    return NextResponse.json({ error: "Employee ID is required." }, { status: 400 });
  }
  if (newPassword && newPassword.length < 8) {
    return NextResponse.json(
      { error: "New password must be at least 8 characters long." },
      { status: 400 }
    );
  }

  const snapshot = await getDashboardSnapshot();
  const existing = snapshot.employees.find((e) => e.id === employeeId);
  if (!existing) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }

  const permanentAdmin = isPermanentAdminEmail(existing.email);
  const oldEmail = existing.email.trim().toLowerCase();
  const nextEmail = permanentAdmin
    ? oldEmail
    : String(patch.email ?? oldEmail).trim().toLowerCase();
  const nextName = String(patch.name ?? existing.name).trim();
  const nextCode = String(patch.employeeCode ?? existing.employeeCode).trim();

  if (!nextName || !nextCode || !nextEmail || !nextEmail.includes("@")) {
    return NextResponse.json(
      { error: "Valid name, User ID, and email are required." },
      { status: 400 }
    );
  }

  const duplicateCode = snapshot.employees.some(
    (e) => e.id !== employeeId && e.employeeCode.trim().toLowerCase() === nextCode.toLowerCase()
  );
  if (duplicateCode) {
    return NextResponse.json(
      { error: `User ID "${nextCode}" is already assigned to another member.` },
      { status: 409 }
    );
  }

  if (nextEmail !== oldEmail) {
    const duplicateEmpEmail = snapshot.employees.some(
      (e) => e.id !== employeeId && e.email.trim().toLowerCase() === nextEmail
    );
    const duplicateAccount = await getUserAccount(nextEmail);
    if (duplicateEmpEmail || duplicateAccount) {
      return NextResponse.json(
        { error: `Login email "${nextEmail}" is already in use.` },
        { status: 409 }
      );
    }
  }

  await updateUserAccountIdentity({
    oldEmail,
    newEmail: nextEmail,
    newName: nextName,
    newPasswordHash: newPassword ? hashPassword(newPassword) : undefined,
  });

  const nextAcksByEmail = { ...(snapshot.acksByEmail ?? {}) };
  if (nextEmail !== oldEmail && nextAcksByEmail[oldEmail]) {
    nextAcksByEmail[nextEmail] = nextAcksByEmail[oldEmail];
    delete nextAcksByEmail[oldEmail];
  }

  const nextEmployees = snapshot.employees.map((e) =>
    e.id === employeeId
      ? {
          ...e,
          ...patch,
          name: nextName,
          employeeCode: nextCode,
          email: nextEmail,
          role: permanentAdmin ? ("admin" as const) : (patch.role ?? e.role),
          verificationStatus: permanentAdmin
            ? ("verified" as const)
            : (patch.verificationStatus ?? e.verificationStatus),
          reportsTo: permanentAdmin ? null : (patch.reportsTo !== undefined ? patch.reportsTo : e.reportsTo),
          department: permanentAdmin ? "Unassigned" : (patch.department ?? e.department),
        }
      : e
  );

  const updated = await updateDashboardSnapshot({
    employees: nextEmployees,
    acksByEmail: nextAcksByEmail,
  });
  const enrolledTotpEmails = await listEnrolledTotpEmails();

  return NextResponse.json({ snapshot: updated, enrolledTotpEmails });
}
