import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  deleteTotpSecret,
  getDashboardSnapshot,
  resetDashboardSnapshot,
  updateDashboardSnapshot,
  type DashboardSnapshot,
} from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await getDashboardSnapshot());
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
