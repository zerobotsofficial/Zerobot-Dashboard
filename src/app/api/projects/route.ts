import { NextResponse } from "next/server";
import type { ProjectItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot } from "@/lib/db";
import { getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_STATUSES = new Set<ProjectItem["status"]>(["On Track", "At Risk", "Completed"]);

export async function POST(req: Request) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  if (!ctx.canManage) {
    return NextResponse.json(
      { error: "Only Admins and Managers can create projects." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as Partial<ProjectItem>;
  const name = String(body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "Project name is required." }, { status: 400 });
  }

  const progress = Math.min(100, Math.max(0, Math.round(Number(body.progress) || 0)));
  const status: ProjectItem["status"] =
    progress === 100
      ? "Completed"
      : VALID_STATUSES.has(body.status as ProjectItem["status"])
        ? (body.status as ProjectItem["status"])
        : "On Track";

  const newProject: ProjectItem = {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    owner: String(body.owner ?? ctx.name).trim() || ctx.name,
    department: String(body.department ?? "General").trim() || "General",
    status,
    progress,
    targetDate: String(body.targetDate ?? "").trim(),
  };

  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { projects: [newProject, ...current.projects] },
    result: newProject,
  }));

  return NextResponse.json({ project: newProject, projects: snapshot.projects }, { status: 201 });
}
