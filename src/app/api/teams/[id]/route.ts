import { NextResponse } from "next/server";
import type { TeamItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Partial<TeamItem>;

  const outcome = await mutateDashboardSnapshot<MutationOutcome>((current) => {
    const existing = current.teams.find((t) => t.id === id);
    if (!existing) {
      return { result: { status: 404 as const, error: "Team not found." } };
    }

    const nextLeadId =
      body.leadId !== undefined ? (body.leadId ? String(body.leadId).trim() : null) : existing.leadId;
    const nextName =
      body.name !== undefined ? String(body.name).trim() || existing.name : existing.name;
    const nextDesc =
      body.description !== undefined ? String(body.description).trim() : existing.description;

    const nextTeams = current.teams.map((t) =>
      t.id === id ? { ...t, name: nextName, leadId: nextLeadId, description: nextDesc } : t
    );

    let nextEmployees = current.employees;
    if (nextLeadId) {
      const adminId =
        current.employees.find((e) => e.role === "admin" && e.reportsTo === null)?.id ?? null;
      nextEmployees = current.employees.map((e) =>
        e.id === nextLeadId && e.role === "employee"
          ? {
              ...e,
              role: "manager" as const,
              roleLabel: e.roleLabel && e.roleLabel !== "Employee" ? e.roleLabel : "Manager",
              department: nextName,
              reportsTo: e.reportsTo ?? adminId,
            }
          : e
      );
    }

    return {
      patch: { teams: nextTeams, employees: nextEmployees },
      result: { status: 200 as const },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }
  return NextResponse.json({
    teams: outcome.snapshot.teams,
    employees: outcome.snapshot.employees,
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { teams: current.teams.filter((t) => t.id !== id) },
    result: null,
  }));

  return NextResponse.json({ teams: snapshot.teams });
}
