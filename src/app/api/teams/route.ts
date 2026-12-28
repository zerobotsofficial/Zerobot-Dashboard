import { NextResponse } from "next/server";
import type { TeamItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as Partial<TeamItem>;
  const name = String(body.name ?? "").trim();
  const leadId = body.leadId ? String(body.leadId).trim() : null;
  const description = String(body.description ?? "").trim() || `${name} team operations`;

  if (!name) {
    return NextResponse.json({ error: "Team name is required." }, { status: 400 });
  }

  const outcome = await mutateDashboardSnapshot<MutationOutcome<{ team: TeamItem }>>((current) => {
    if (current.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      return {
        result: { status: 409 as const, error: `Team "${name}" already exists.` },
      };
    }

    const newTeam: TeamItem = {
      id: `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      leadId,
      description,
    };

    let nextEmployees = current.employees;
    if (leadId) {
      const adminId =
        current.employees.find((e) => e.role === "admin" && e.reportsTo === null)?.id ?? null;
      nextEmployees = current.employees.map((e) =>
        e.id === leadId && e.role === "employee"
          ? {
              ...e,
              role: "manager" as const,
              roleLabel: e.roleLabel && e.roleLabel !== "Employee" ? e.roleLabel : "Manager",
              department: name,
              reportsTo: e.reportsTo ?? adminId,
            }
          : e
      );
    }

    return {
      patch: { teams: [...current.teams, newTeam], employees: nextEmployees },
      result: { status: 201 as const, team: newTeam },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }

  return NextResponse.json(
    {
      team: outcome.result.team,
      teams: outcome.snapshot.teams,
      employees: outcome.snapshot.employees,
    },
    { status: 201 }
  );
}
