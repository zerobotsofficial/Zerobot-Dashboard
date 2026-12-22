import { NextResponse } from "next/server";
import {
  createUserAccount,
  getDashboardSnapshot,
  getUserAccount,
  updateDashboardSnapshot,
} from "@/lib/db";
import { isPermanentAdminEmail, type EmployeeItem } from "@/lib/dashboard-data";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
    };

    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const confirmPassword = String(body.confirmPassword ?? "");

    if (!name || !email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter your full name and a valid work email." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        { error: "Password and Confirm Password do not match." },
        { status: 400 }
      );
    }

    const existingAccount = await getUserAccount(email);
    if (existingAccount) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }

    const snapshot = await getDashboardSnapshot();
    const existingEmployee = snapshot.employees.find(
      (e) => e.email.toLowerCase() === email
    );

    const adminEmails = new Set(
      (process.env.ADMIN_EMAILS ?? "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    );

    const isPermanentOrConfiguredAdmin =
      isPermanentAdminEmail(email) || adminEmails.has(email);

    if (existingEmployee?.verificationStatus === "suspended" && !isPermanentOrConfiguredAdmin) {
      return NextResponse.json(
        { error: "This employee account is suspended. Contact your Admin." },
        { status: 403 }
      );
    }

    await createUserAccount({
      email,
      name,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    });

    let verificationStatus: EmployeeItem["verificationStatus"] = "pending";

    if (existingEmployee) {
      verificationStatus = isPermanentOrConfiguredAdmin
        ? "verified"
        : existingEmployee.verificationStatus;
      const nextEmployees = snapshot.employees.map((e) =>
        e.id === existingEmployee.id
          ? {
              ...e,
              name,
              role: isPermanentOrConfiguredAdmin ? ("admin" as const) : e.role,
              verificationStatus,
            }
          : e
      );
      await updateDashboardSnapshot({ employees: nextEmployees });
    } else {
      verificationStatus = isPermanentOrConfiguredAdmin ? "verified" : "pending";
      const maxCodeNum = snapshot.employees.reduce((max, emp) => {
        const match = emp.employeeCode.match(/^ZB-(\d+)$/i);
        const num = match ? Number(match[1]) : 0;
        return Number.isFinite(num) && num > max ? num : max;
      }, 0);
      const nextEmployeeCode = `ZB-${String(maxCodeNum + 1).padStart(3, "0")}`;
      const newEmployee: EmployeeItem = {
        id: `e-${Date.now()}`,
        employeeCode: nextEmployeeCode,
        name,
        email,
        phone: "",
        title: isPermanentOrConfiguredAdmin ? "Admin" : "",
        role: isPermanentOrConfiguredAdmin ? "admin" : "employee",
        roleLabel: isPermanentOrConfiguredAdmin ? "Admin" : "Employee",
        department: isPermanentOrConfiguredAdmin
          ? "Unassigned"
          : snapshot.teams[0]?.name ?? "Unassigned",
        location: "HQ Lab",
        joinedDate: new Date().toISOString().slice(0, 10),
        verificationStatus,
        twoFactorEnforced: true,
        reportsTo: null,
      };
      await updateDashboardSnapshot({
        employees: [...snapshot.employees, newEmployee],
      });
    }

    return NextResponse.json({
      registered: true,
      verificationStatus,
      message:
        verificationStatus === "verified"
          ? "Admin account created! You can now sign in and link Google Authenticator."
          : "Registration submitted! An Admin must confirm your account and assign your Team Lead before you can sign in.",
    });
  } catch (err) {
    console.error("[api/auth/register] error:", err);
    return NextResponse.json(
      { error: "Unable to complete registration. Please try again." },
      { status: 500 }
    );
  }
}
