import { NextResponse } from "next/server";
import { formatShortDate, type DailyTaskLog, type TaskItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { canApproveDailyLogEntry, getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_TASK_STATUSES = new Set<TaskItem["status"]>(["To Do", "In Progress", "Done"]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Partial<DailyTaskLog>;

  const outcome = await mutateDashboardSnapshot<
    MutationOutcome<{ log: DailyTaskLog; statusApplied: TaskItem["status"] | null }>
  >((current) => {
    const existing = current.dailyLogs.find((l) => l.id === id);
    if (!existing) {
      return { result: { status: 404, error: "Daily update not found." } };
    }

    const isOwner = Boolean(
      (ctx.employee && existing.employeeId === ctx.employee.id) ||
        existing.employeeId === ctx.email
    );
    const isReviewer = canApproveDailyLogEntry(ctx, existing, current.employees);

    // Review action (approve / request revision)
    if (body.status === "Approved" || body.status === "Needs Revision") {
      if (!isReviewer) {
        return {
          result: {
            status: 403,
            error: "Not authorized to review this update.",
          },
        };
      }
      const clampedPoints =
        body.status === "Approved"
          ? Math.min(10, Math.max(0, Math.round(Number(body.points) || 0)))
          : 0;

      const updatedLog: DailyTaskLog = {
        ...existing,
        status: body.status,
        points: clampedPoints,
        reviewerId: ctx.employee?.id ?? ctx.email,
        reviewerName: ctx.name,
        reviewNote:
          body.reviewNote !== undefined
            ? String(body.reviewNote).trim()
            : body.status === "Needs Revision"
              ? "Please update and resubmit."
              : "",
        reviewedAt: new Date().toISOString(),
      };

      // Atomically apply requested User Story / Feature status change when approved
      let nextTasks = current.tasks;
      let statusApplied: TaskItem["status"] | null = null;
      if (
        body.status === "Approved" &&
        existing.taskId &&
        existing.requestedStatus &&
        VALID_TASK_STATUSES.has(existing.requestedStatus)
      ) {
        const targetTask = current.tasks.find((t) => t.id === existing.taskId);
        if (targetTask) {
          const nextStatus = existing.requestedStatus;
          nextTasks = current.tasks.map((t) =>
            t.id === existing.taskId
              ? {
                  ...t,
                  status: nextStatus,
                  submittedDate:
                    nextStatus === "Done"
                      ? t.submittedDate ?? formatShortDate(new Date())
                      : null,
                }
              : t
          );
          statusApplied = nextStatus;
        }
      }

      return {
        patch: {
          dailyLogs: current.dailyLogs.map((l) => (l.id === id ? updatedLog : l)),
          ...(statusApplied ? { tasks: nextTasks } : {}),
        },
        result: { status: 200, log: updatedLog, statusApplied },
      };
    }

    // Owner edit action (only while not yet approved)
    if (!isOwner) {
      return {
        result: { status: 403, error: "Not authorized to edit this update." },
      };
    }
    if (existing.status === "Approved") {
      return {
        result: {
          status: 400,
          error: "Approved updates cannot be edited.",
        },
      };
    }

    const nextRequestedStatus =
      body.requestedStatus !== undefined
        ? body.requestedStatus && VALID_TASK_STATUSES.has(body.requestedStatus)
          ? body.requestedStatus
          : null
        : existing.requestedStatus ?? null;

    const updatedLog: DailyTaskLog = {
      ...existing,
      title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
      workUpdate:
        body.workUpdate !== undefined
          ? String(body.workUpdate).trim() || existing.workUpdate
          : existing.workUpdate,
      requestedStatus: existing.taskId ? nextRequestedStatus : null,
      status: "Pending Approval",
    };

    return {
      patch: {
        dailyLogs: current.dailyLogs.map((l) => (l.id === id ? updatedLog : l)),
      },
      result: { status: 200, log: updatedLog, statusApplied: null },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }
  return NextResponse.json({
    log: outcome.result.log,
    statusApplied: outcome.result.statusApplied,
    dailyLogs: outcome.snapshot.dailyLogs,
    tasks: outcome.snapshot.tasks,
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const { id } = await context.params;
  const outcome = await mutateDashboardSnapshot<MutationOutcome>((current) => {
    const existing = current.dailyLogs.find((l) => l.id === id);
    if (!existing) {
      return { result: { status: 404, error: "Daily update not found." } };
    }
    const isOwner = Boolean(
      (ctx.employee && existing.employeeId === ctx.employee.id) ||
        existing.employeeId === ctx.email
    );
    if (!isOwner && !ctx.isAdmin) {
      return {
        result: { status: 403, error: "Not authorized to delete this update." },
      };
    }
    return {
      patch: { dailyLogs: current.dailyLogs.filter((l) => l.id !== id) },
      result: { status: 200 },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }
  return NextResponse.json({ dailyLogs: outcome.snapshot.dailyLogs });
}
