import { NextResponse } from "next/server";
import type { SprintItem, SprintStatus } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_STATUSES = new Set<SprintStatus>(["Planned", "Active", "Completed"]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Partial<SprintItem>;

  const outcome = await mutateDashboardSnapshot<MutationOutcome<{ sprint: SprintItem }>>((current) => {
    const sprints = current.sprints ?? [];
    const existing = sprints.find((s) => s.id === id);
    if (!existing) {
      return { result: { status: 404, error: "Sprint not found." } };
    }

    const nextName =
      body.name !== undefined ? String(body.name).trim() || existing.name : existing.name;
    const nextStart =
      body.startDate !== undefined ? String(body.startDate).trim() || existing.startDate : existing.startDate;
    const nextEnd =
      body.endDate !== undefined ? String(body.endDate).trim() || existing.endDate : existing.endDate;

    if (nextEnd < nextStart) {
      return {
        result: { status: 400, error: "Sprint end date must be on or after start date." },
      };
    }

    const updatedSprint: SprintItem = {
      ...existing,
      name: nextName,
      goal: body.goal !== undefined ? String(body.goal).trim() : existing.goal,
      startDate: nextStart,
      endDate: nextEnd,
      status: VALID_STATUSES.has(body.status as SprintStatus)
        ? (body.status as SprintStatus)
        : existing.status,
    };

    return {
      patch: {
        sprints: sprints.map((s) => (s.id === id ? updatedSprint : s)),
      },
      result: { status: 200, sprint: updatedSprint },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }

  return NextResponse.json({
    sprint: outcome.result.sprint,
    sprints: outcome.snapshot.sprints,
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
    patch: {
      sprints: (current.sprints ?? []).filter((s) => s.id !== id),
      tasks: current.tasks.map((t) =>
        t.sprintId === id ? { ...t, sprintId: null } : t
      ),
    },
    result: null,
  }));

  return NextResponse.json({
    sprints: snapshot.sprints,
    tasks: snapshot.tasks,
  });
}
