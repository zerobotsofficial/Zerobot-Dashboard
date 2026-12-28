import { NextResponse } from "next/server";
import type { DailyTaskLog, TaskItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot } from "@/lib/db";
import { getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_TASK_STATUSES = new Set<TaskItem["status"]>(["To Do", "In Progress", "Done"]);

export async function POST(req: Request) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as Partial<DailyTaskLog>;
  const rawTaskId = body.taskId ? String(body.taskId).trim() : null;
  const linkedTask = rawTaskId
    ? ctx.snapshot.tasks.find((t) => t.id === rawTaskId) ?? null
    : null;

  const workUpdate = String(body.workUpdate ?? "").trim();
  const title =
    String(body.title ?? "").trim() ||
    (linkedTask ? linkedTask.title : "");
  const date = String(body.date ?? new Date().toISOString().slice(0, 10)).trim();

  if (!title || !workUpdate) {
    return NextResponse.json(
      { error: "Update title and comment details are required." },
      { status: 400 }
    );
  }

  // Only allow employees/managers to request a status change when linked to a task
  const requestedStatus: TaskItem["status"] | null =
    linkedTask &&
    body.requestedStatus &&
    VALID_TASK_STATUSES.has(body.requestedStatus as TaskItem["status"])
      ? (body.requestedStatus as TaskItem["status"])
      : null;

  // Ensure employees can only log status-change requests on their own assigned User Stories
  if (
    requestedStatus &&
    ctx.role === "employee" &&
    (!ctx.employee || linkedTask!.assigneeId !== ctx.employee.id)
  ) {
    return NextResponse.json(
      { error: "You can only request status changes on your own assigned User Stories." },
      { status: 403 }
    );
  }

  const newLog: DailyTaskLog = {
    id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
    taskId: linkedTask?.id ?? null,
    requestedStatus,
    employeeId: ctx.employee?.id ?? ctx.email,
    employeeName: ctx.employee?.name ?? ctx.name,
    employeeCode: ctx.employee?.employeeCode ?? "ZB-000",
    team: linkedTask?.team ?? ctx.employee?.department ?? String(body.team ?? "Unassigned"),
    title,
    workUpdate,
    status: "Pending Approval",
    points: 0,
    reviewerId: null,
    reviewerName: null,
    reviewNote: "",
    createdAt: new Date().toISOString(),
    reviewedAt: null,
  };

  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { dailyLogs: [newLog, ...current.dailyLogs] },
    result: newLog,
  }));

  return NextResponse.json(
    { log: newLog, dailyLogs: snapshot.dailyLogs, tasks: snapshot.tasks },
    { status: 201 }
  );
}
