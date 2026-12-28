import { NextResponse } from "next/server";
import { getTaskType, type TaskItem, type WorkItemType } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot } from "@/lib/db";
import { canAssignTaskTo, getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_PRIORITIES = new Set<TaskItem["priority"]>(["Low", "Medium", "High"]);

export async function POST(req: Request) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as Partial<TaskItem>;
  const type: WorkItemType = getTaskType(body);
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const dueDate = String(body.dueDate ?? "").trim();
  const priority: TaskItem["priority"] = VALID_PRIORITIES.has(body.priority as TaskItem["priority"])
    ? (body.priority as TaskItem["priority"])
    : "Medium";

  if (!title || !dueDate) {
    return NextResponse.json(
      { error: "Title and due date are required." },
      { status: 400 }
    );
  }

  let resolvedAssigneeId = String(body.assigneeId ?? "").trim();
  let targetTeam = String(body.team ?? "").trim();

  if (type === "feature") {
    if (!ctx.isAdmin) {
      return NextResponse.json(
        { error: "Only Admins can create Features and assign them to Managers." },
        { status: 403 }
      );
    }
    const target = ctx.snapshot.employees.find((e) => e.id === resolvedAssigneeId);
    if (!target || target.verificationStatus !== "verified" || target.role !== "manager") {
      return NextResponse.json(
        { error: "Features must be assigned to a verified Manager." },
        { status: 400 }
      );
    }
    targetTeam = targetTeam || target.department || "Unassigned";
  } else {
    // User Story
    if (ctx.role === "employee") {
      if (!ctx.employee) {
        return NextResponse.json(
          { error: "Employee profile not found." },
          { status: 403 }
        );
      }
      // Employees can only create User Stories for themselves
      resolvedAssigneeId = ctx.employee.id;
      targetTeam = ctx.employee.department || "Unassigned";
    } else {
      const target = ctx.snapshot.employees.find((e) => e.id === resolvedAssigneeId);
      if (!target) {
        return NextResponse.json({ error: "Assignee not found." }, { status: 404 });
      }
      if (!canAssignTaskTo(ctx, target, ctx.snapshot.employees)) {
        return NextResponse.json(
          { error: "You are not authorized to assign a User Story to this member." },
          { status: 403 }
        );
      }
      targetTeam = targetTeam || target.department || "Unassigned";
    }
  }

  const rawParentId =
    type === "story" && body.parentFeatureId ? String(body.parentFeatureId).trim() : null;
  const parentFeature = rawParentId
    ? ctx.snapshot.tasks.find(
        (t) => t.id === rawParentId && getTaskType(t) === "feature"
      ) ?? null
    : null;

  const rawSprintId =
    body.sprintId !== undefined
      ? body.sprintId
        ? String(body.sprintId).trim()
        : null
      : parentFeature?.sprintId ?? null;
  const sprintExists = rawSprintId
    ? (ctx.snapshot.sprints ?? []).some((s) => s.id === rawSprintId)
    : false;

  const newTask: TaskItem = {
    id: `${type === "feature" ? "f" : "us"}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    sprintId: sprintExists ? rawSprintId : null,
    parentFeatureId: parentFeature?.id ?? null,
    title,
    description,
    team: targetTeam || "Unassigned",
    assigneeId: resolvedAssigneeId,
    assignedBy: ctx.name,
    priority,
    status: "To Do",
    dueDate,
    submittedDate: null,
  };

  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { tasks: [newTask, ...current.tasks] },
    result: newTask,
  }));

  return NextResponse.json({ task: newTask, tasks: snapshot.tasks }, { status: 201 });
}
