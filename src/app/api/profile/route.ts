import { NextResponse } from "next/server";
import {
  getUserAccount,
  mutateDashboardSnapshot,
  updateUserAccountIdentity,
} from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function PATCH(req: Request) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const email = ctx.email;
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    phone?: string;
    location?: string;
    gender?: "male" | "female";
    photoUrl?: string;
    newPassword?: string;
  };

  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const location = String(body.location ?? "").trim();
  const gender = body.gender === "female" ? ("female" as const) : ("male" as const);
  const rawPhoto = typeof body.photoUrl === "string" ? body.photoUrl.trim() : undefined;
  const photoUrl =
    rawPhoto !== undefined
      ? rawPhoto.startsWith("data:image/") && rawPhoto.length < 180_000
        ? rawPhoto
        : ""
      : undefined;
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
  if (account || newPassword) {
    await updateUserAccountIdentity({
      oldEmail: email,
      newEmail: email,
      newName: name,
      newPasswordHash: newPassword ? hashPassword(newPassword) : undefined,
    });
  }

  const { snapshot: updated } = await mutateDashboardSnapshot((current) => {
    const nextEmployees = current.employees.map((emp) =>
      emp.email.trim().toLowerCase() === email
        ? {
            ...emp,
            name,
            phone,
            location,
            gender,
            ...(photoUrl !== undefined ? { photoUrl } : {}),
          }
        : emp
    );
    return { patch: { employees: nextEmployees }, result: null };
  });

  const updatedEmployee =
    updated.employees.find((emp) => emp.email.trim().toLowerCase() === email) ?? null;

  return NextResponse.json({
    employees: updated.employees,
    profile: updatedEmployee,
  });
}
