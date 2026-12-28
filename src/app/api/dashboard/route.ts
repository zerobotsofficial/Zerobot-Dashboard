import { NextResponse } from "next/server";
import {
  isPermanentAdminEmail,
  normalizeEmployeeRole,
  type EmployeeItem,
} from "@/lib/dashboard-data";
import {
  createUserAccount,
  deleteTotpSecret,
  getUserAccount,
  listEnrolledTotpEmails,
  mutateDashboardSnapshot,
  resetDashboardSnapshot,
  updateUserAccountIdentity,
} from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { getAuthorizedContext, requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET() {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const enrolledTotpEmails = ctx.isAdmin ? await listEnrolledTotpEmails() : [];
  return NextResponse.json({
    ...ctx.snapshot,
    enrolledTotpEmails,
  });
}

export async function POST(req: Request) {
  const { ctx, error } = await requireAdmin();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as {
    employee?: EmployeeItem;
    password?: string;
  };
  const emp = body.employee;
  const password = String(body.password ?? "");

  if (!emp || !emp.email || !emp.name) {
    return NextResponse.json(
      { error: "Employee name and email are required." },
      { status: 400 }
    );
  }
  if (password && password.length < 8) {
    return NextResponse.json(
      { error: "Login password must be at least 8 characters if provided." },
      { status: 400 }
    );
  }

  const normalizedEmail = emp.email.trim().toLowerCase();
  if (
    (await getUserAccount(normalizedEmail)) ||
    ctx.snapshot.employees.some((e) => e.email.toLowerCase() === normalizedEmail)
  ) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  if (password) {
    await createUserAccount({
      email: normalizedEmail,
      name: emp.name.trim(),
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    });
  }

  const { snapshot: updated } = await mutateDashboardSnapshot((current) => {
    const maxCodeNum = current.employees.reduce((max, item) => {
      const match = item.employeeCode.match(/^ZB-(\d+)$/i);
      const num = match ? Number(match[1]) : 0;
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
    const requestedCode = String(emp.employeeCode ?? "").trim();
    const employeeCode =
      requestedCode || `ZB-${String(maxCodeNum + 1).padStart(3, "0")}`;

    const role = isPermanentAdminEmail(normalizedEmail)
      ? "admin"
      : normalizeEmployeeRole(emp.role);

    const newEmployee: EmployeeItem = {
      ...emp,
      id: emp.id || `e-${Date.now()}`,
      employeeCode,
      name: emp.name.trim(),
      email: normalizedEmail,
      role,
      verificationStatus:
        emp.verificationStatus === "suspended" ? "suspended" : "verified",
      twoFactorEnforced: emp.twoFactorEnforced !== false,
      joinedDate: emp.joinedDate || new Date().toISOString().slice(0, 10),
    };

    return {
      patch: { employees: [...current.employees, newEmployee] },
      result: newEmployee,
    };
  });

  return NextResponse.json(updated);
}

export async function PATCH(req: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as {
    reset?: boolean;
    resetTotpEmail?: string;
    policy?: {
      enforceMfa?: boolean;
      autoProvisionDomain?: boolean;
      auditLogs?: boolean;
    };
  };

  if (body.reset) {
    return NextResponse.json(await resetDashboardSnapshot());
  }

  if (body.resetTotpEmail) {
    const targetEmail = String(body.resetTotpEmail).trim().toLowerCase();
    await deleteTotpSecret(targetEmail);
    return NextResponse.json({
      resetTotpEmail: targetEmail,
      enrolledTotpEmails: await listEnrolledTotpEmails(),
    });
  }

  if (body.policy) {
    const { snapshot: updated } = await mutateDashboardSnapshot((current) => ({
      patch: {
        policy: {
          enforceMfa:
            typeof body.policy?.enforceMfa === "boolean"
              ? body.policy.enforceMfa
              : current.policy.enforceMfa,
          autoProvisionDomain:
            typeof body.policy?.autoProvisionDomain === "boolean"
              ? body.policy.autoProvisionDomain
              : current.policy.autoProvisionDomain,
          auditLogs:
            typeof body.policy?.auditLogs === "boolean"
              ? body.policy.auditLogs
              : current.policy.auditLogs,
        },
      },
      result: null,
    }));
    return NextResponse.json(updated);
  }

  return NextResponse.json(
    { error: "Use resource endpoints for tasks, teams, projects, announcements, or employees." },
    { status: 400 }
  );
}

export async function PUT(req: Request) {
  const { ctx, error } = await requireAdmin();
  if (error) return error;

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

  const existing = ctx.snapshot.employees.find((e) => e.id === employeeId);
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

  const duplicateCode = ctx.snapshot.employees.some(
    (e) => e.id !== employeeId && e.employeeCode.trim().toLowerCase() === nextCode.toLowerCase()
  );
  if (duplicateCode) {
    return NextResponse.json(
      { error: `User ID "${nextCode}" is already assigned to another member.` },
      { status: 409 }
    );
  }

  if (nextEmail !== oldEmail) {
    const duplicateEmpEmail = ctx.snapshot.employees.some(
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

  const { snapshot: updated } = await mutateDashboardSnapshot((current) => {
    const nextAcksByEmail = { ...(current.acksByEmail ?? {}) };
    if (nextEmail !== oldEmail && nextAcksByEmail[oldEmail]) {
      nextAcksByEmail[nextEmail] = nextAcksByEmail[oldEmail];
      delete nextAcksByEmail[oldEmail];
    }

    const nextEmployees = current.employees.map((e) =>
      e.id === employeeId
        ? {
            ...e,
            ...patch,
            name: nextName,
            employeeCode: nextCode,
            email: nextEmail,
            role: permanentAdmin
              ? ("admin" as const)
              : normalizeEmployeeRole(patch.role ?? e.role),
            verificationStatus: permanentAdmin
              ? ("verified" as const)
              : (patch.verificationStatus ?? e.verificationStatus),
            reportsTo: permanentAdmin
              ? null
              : patch.reportsTo !== undefined
                ? patch.reportsTo
                : e.reportsTo,
            department: permanentAdmin
              ? "Unassigned"
              : (patch.department ?? e.department),
          }
        : e
    );

    return {
      patch: { employees: nextEmployees, acksByEmail: nextAcksByEmail },
      result: null,
    };
  });

  const enrolledTotpEmails = await listEnrolledTotpEmails();
  return NextResponse.json({ snapshot: updated, enrolledTotpEmails });
}
