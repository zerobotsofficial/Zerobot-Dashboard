import { NextResponse } from "next/server";
import { isPermanentAdminEmail } from "@/lib/dashboard-data";
import { deleteUserAccount, mutateDashboardSnapshot } from "@/lib/db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  const target = ctx.snapshot.employees.find((e) => e.id === id);
  if (!target) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }
  if (isPermanentAdminEmail(target.email)) {
    return NextResponse.json(
      { error: "Cannot delete the permanent Admin account." },
      { status: 400 }
    );
  }

  await deleteUserAccount(target.email);

  const { snapshot } = await mutateDashboardSnapshot((current) => {
    const nextEmployees = current.employees
      .filter((e) => e.id !== id)
      .map((e) => (e.reportsTo === id ? { ...e, reportsTo: null } : e));
    const nextTeams = current.teams.map((t) =>
      t.leadId === id ? { ...t, leadId: null } : t
    );
    return {
      patch: { employees: nextEmployees, teams: nextTeams },
      result: null,
    };
  });

  return NextResponse.json({
    employees: snapshot.employees,
    teams: snapshot.teams,
  });
}
