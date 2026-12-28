import { NextResponse } from "next/server";
import type { SprintItem, SprintStatus } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_STATUSES = new Set<SprintStatus>(["Planned", "Active", "Completed"]);

export async function POST(req: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as Partial<SprintItem>;
  const name = String(body.name ?? "").trim();
  const goal = String(body.goal ?? "").trim();
  const startDate = String(body.startDate ?? "").trim();
  const endDate = String(body.endDate ?? "").trim();
  const status: SprintStatus = VALID_STATUSES.has(body.status as SprintStatus)
    ? (body.status as SprintStatus)
    : "Planned";

  if (!name || !startDate || !endDate) {
    return NextResponse.json(
      { error: "Sprint name, start date, and end date are required." },
      { status: 400 }
    );
  }
  if (endDate < startDate) {
    return NextResponse.json(
      { error: "Sprint end date must be on or after start date." },
      { status: 400 }
    );
  }

  const outcome = await mutateDashboardSnapshot<MutationOutcome<{ sprint: SprintItem }>>((current) => {
    const sprints = current.sprints ?? [];
    if (sprints.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      return {
        result: { status: 409, error: `Sprint "${name}" already exists.` },
      };
    }

    const newSprint: SprintItem = {
      id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      goal,
      startDate,
      endDate,
      status,
    };

    return {
      patch: { sprints: [...sprints, newSprint] },
      result: { status: 201, sprint: newSprint },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }

  return NextResponse.json(
    { sprint: outcome.result.sprint, sprints: outcome.snapshot.sprints },
    { status: 201 }
  );
}
