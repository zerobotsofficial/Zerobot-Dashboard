import { NextResponse } from "next/server";
import type { ProjectItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_STATUSES = new Set<ProjectItem["status"]>(["On Track", "At Risk", "Completed"]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  if (!ctx.canManage) {
    return NextResponse.json(
      { error: "Only Admins and Managers can update projects." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Partial<ProjectItem>;

  const outcome = await mutateDashboardSnapshot<MutationOutcome<{ project: ProjectItem }>>((current) => {
    const existing = current.projects.find((p) => p.id === id);
    if (!existing) {
      return { result: { status: 404 as const, error: "Project not found." } };
    }

    const next: ProjectItem = { ...existing };
    if (body.name !== undefined) next.name = String(body.name).trim() || existing.name;
    if (body.owner !== undefined) next.owner = String(body.owner).trim() || existing.owner;
    if (body.department !== undefined)
      next.department = String(body.department).trim() || existing.department;
    if (body.targetDate !== undefined) next.targetDate = String(body.targetDate).trim();
    if (body.progress !== undefined) {
      next.progress = Math.min(100, Math.max(0, Math.round(Number(body.progress) || 0)));
    }
    if (body.status !== undefined && VALID_STATUSES.has(body.status as ProjectItem["status"])) {
      next.status = body.status as ProjectItem["status"];
    }
    if (body.progress === 100) next.status = "Completed";
    else if (body.status === "Completed" && body.progress === undefined) next.progress = 100;

    return {
      patch: { projects: current.projects.map((p) => (p.id === id ? next : p)) },
      result: { status: 200 as const, project: next },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }
  return NextResponse.json({ project: outcome.result.project, projects: outcome.snapshot.projects });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  if (!ctx.canManage) {
    return NextResponse.json(
      { error: "Only Admins and Managers can delete projects." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { projects: current.projects.filter((p) => p.id !== id) },
    result: null,
  }));

  return NextResponse.json({ projects: snapshot.projects });
}
