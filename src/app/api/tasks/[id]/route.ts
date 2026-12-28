import { NextResponse } from "next/server";
import { formatShortDate, getTaskType, type TaskItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot, type MutationOutcome } from "@/lib/db";
import { canAssignTaskTo, getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

const VALID_STATUSES = new Set<TaskItem["status"]>(["To Do", "In Progress", "Done"]);
const VALID_PRIORITIES = new Set<TaskItem["priority"]>(["Low", "Medium", "High"]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Partial<TaskItem>;

  const outcome = await mutateDashboardSnapshot<MutationOutcome<{ task: TaskItem }>>((current) => {
    const existing = current.tasks.find((t) => t.id === id);
    if (!existing) {
      return { result: { status: 404, error: "Work item not found." } };
    }

    const itemType = getTaskType(existing);
    const existingAssignee = current.employees.find((e) => e.id === existing.assigneeId);
    const isAssignee = Boolean(ctx.employee && existing.assigneeId === ctx.employee.id);
    const isSelfCreatedStory =
      itemType === "story" &&
      isAssignee &&
      existing.assignedBy.trim().toLowerCase() === ctx.name.trim().toLowerCase();

    const canManageFull =
      ctx.isAdmin ||
      (itemType === "story" &&
        ctx.isManager &&
        Boolean(
          existingAssignee && canAssignTaskTo(ctx, existingAssignee, current.employees)
        ));

    if (!isAssignee && !canManageFull) {
      return {
        result: { status: 403, error: "Not authorized to update this item." },
      };
    }

    const nextStatus = VALID_STATUSES.has(body.status as TaskItem["status"])
      ? (body.status as TaskItem["status"])
      : existing.status;

    if (
      ctx.role === "employee" &&
      body.status !== undefined &&
      body.status !== existing.status
    ) {
      return {
        result: {
          status: 403,
          error:
            "Post a comment / daily update with your requested status so your Manager can approve it.",
        },
      };
    }

    if (!canManageFull && !isSelfCreatedStory) {
      // Assigned Manager on a Feature: status updates allowed directly
      const updatedTask: TaskItem = {
        ...existing,
        status: nextStatus,
        submittedDate:
          nextStatus === "Done" ? existing.submittedDate ?? formatShortDate(new Date()) : null,
      };
      return {
        patch: {
          tasks: current.tasks.map((t) => (t.id === id ? updatedTask : t)),
        },
        result: { status: 200, task: updatedTask },
      };
    }

    let nextAssigneeId = existing.assigneeId;
    if (canManageFull && body.assigneeId && String(body.assigneeId).trim() !== existing.assigneeId) {
      const candidateId = String(body.assigneeId).trim();
      const nextTarget = current.employees.find((e) => e.id === candidateId);
      if (itemType === "feature") {
        if (!ctx.isAdmin || !nextTarget || nextTarget.verificationStatus !== "verified" || nextTarget.role !== "manager") {
          return {
            result: {
              status: 400,
              error: "Features must be assigned to a verified Manager by an Admin.",
            },
          };
        }
      } else if (!nextTarget || !canAssignTaskTo(ctx, nextTarget, current.employees)) {
        return {
          result: {
            status: 403,
            error: "Not authorized to reassign this User Story to that member.",
          },
        };
      }
      nextAssigneeId = candidateId;
    }

    const nextParentFeatureId =
      itemType === "story" && body.parentFeatureId !== undefined
        ? body.parentFeatureId
          ? current.tasks.some(
              (t) => t.id === body.parentFeatureId && getTaskType(t) === "feature"
            )
            ? String(body.parentFeatureId).trim()
            : null
          : null
        : existing.parentFeatureId ?? null;

    const nextSprintId =
      body.sprintId !== undefined
        ? body.sprintId
          ? (current.sprints ?? []).some((s) => s.id === body.sprintId)
            ? String(body.sprintId).trim()
            : null
          : null
        : existing.sprintId ?? null;

    const updatedTask: TaskItem = {
      ...existing,
      type: itemType,
      sprintId: nextSprintId,
      parentFeatureId: nextParentFeatureId,
      title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
      description:
        body.description !== undefined ? String(body.description).trim() : existing.description,
      team:
        canManageFull && body.team !== undefined
          ? String(body.team).trim() || existing.team
          : existing.team,
      assigneeId: nextAssigneeId,
      priority: VALID_PRIORITIES.has(body.priority as TaskItem["priority"])
        ? (body.priority as TaskItem["priority"])
        : existing.priority,
      dueDate:
        body.dueDate !== undefined ? String(body.dueDate).trim() || existing.dueDate : existing.dueDate,
      status: nextStatus,
      submittedDate:
        nextStatus === "Done" ? existing.submittedDate ?? formatShortDate(new Date()) : null,
    };

    return {
      patch: {
        tasks: current.tasks.map((t) => (t.id === id ? updatedTask : t)),
      },
      result: { status: 200, task: updatedTask },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }
  return NextResponse.json({ task: outcome.result.task, tasks: outcome.snapshot.tasks });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const { id } = await context.params;
  const outcome = await mutateDashboardSnapshot<MutationOutcome>((current) => {
    const existing = current.tasks.find((t) => t.id === id);
    if (!existing) {
      return { result: { status: 404, error: "Work item not found." } };
    }
    const itemType = getTaskType(existing);
    const existingAssignee = current.employees.find((e) => e.id === existing.assigneeId);
    const isSelfCreatedStory =
      itemType === "story" &&
      Boolean(ctx.employee && existing.assigneeId === ctx.employee.id) &&
      existing.assignedBy.trim().toLowerCase() === ctx.name.trim().toLowerCase();

    const canDelete =
      ctx.isAdmin ||
      isSelfCreatedStory ||
      (itemType === "story" &&
        ctx.isManager &&
        Boolean(
          existingAssignee && canAssignTaskTo(ctx, existingAssignee, current.employees)
        ));

    if (!canDelete) {
      return {
        result: { status: 403, error: "Not authorized to delete this work item." },
      };
    }

    const nextTasks = current.tasks
      .filter((t) => t.id !== id)
      .map((t) =>
        itemType === "feature" && t.parentFeatureId === id
          ? { ...t, parentFeatureId: null }
          : t
      );

    return {
      patch: { tasks: nextTasks },
      result: { status: 200 },
    };
  });

  if ("error" in outcome.result) {
    return NextResponse.json({ error: outcome.result.error }, { status: outcome.result.status });
  }
  return NextResponse.json({ tasks: outcome.snapshot.tasks });
}
