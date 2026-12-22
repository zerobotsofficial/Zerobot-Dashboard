import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  getDashboardSnapshot,
  getUserAccount,
  updateDashboardSnapshot,
  updateUserAccountIdentity,
} from "@/lib/db";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";

export async function PATCH(req: Request) {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    phone?: string;
    location?: string;
    gender?: "male" | "female";
    newPassword?: string;
  };

  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const location = String(body.location ?? "").trim();
  const gender = body.gender === "female" ? ("female" as const) : ("male" as const);
  const newPassword = String(body.newPassword ?? "");

  if (!name) {
    return NextResponse.json({ error: "Full Name is required." }, { status: 400 });
  }

  if (newPassword && newPassword.length < 8) {
    return NextResponse.json(
      { error: "New password must be at least 8 characters long." },
      { status: 400 }
    );
  }

  const account = await getUserAccount(email);
  if (account) {
    await updateUserAccountIdentity({
      oldEmail: email,
      newEmail: email,
      newName: name,
      newPasswordHash: newPassword ? hashPassword(newPassword) : undefined,
    });
  }

  const snapshot = await getDashboardSnapshot();
  const nextEmployees = snapshot.employees.map((emp) =>
    emp.email.trim().toLowerCase() === email
      ? {
          ...emp,
          name,
          phone,
          location,
          gender,
        }
      : emp
  );

  const updated = await updateDashboardSnapshot({ employees: nextEmployees });
  const updatedEmployee =
    updated.employees.find((emp) => emp.email.trim().toLowerCase() === email) ?? null;

  return NextResponse.json({
    employees: updated.employees,
    profile: updatedEmployee,
  });
}
