"use client";

import { useMemo, useState } from "react";
import {
  getTaskType,
  isInReportingSubtree,
  type DailyTaskLog,
  type EmployeeItem,
  type SprintItem,
  type TaskItem,
  type TeamItem,
} from "@/lib/dashboard-data";
import type { EmployeeRole } from "@/types/next-auth";

interface BoardsViewProps {
  currentUserRole: EmployeeRole;
  currentUserName: string;
  loggedInMember: EmployeeItem | null;
  employees: EmployeeItem[];
  teams: TeamItem[];
  sprints: SprintItem[];
  tasks: TaskItem[];
  dailyLogs: DailyTaskLog[];
  searchQuery: string;
  onOpenNewSprint: () => void;
  onEditSprint: (sprint: SprintItem) => void;
  onDeleteSprint: (sprint: SprintItem) => void;
  onOpenNewWorkItem: (opts: {
    type: "feature" | "story";
    sprintId?: string | null;
    parentFeatureId?: string | null;
  }) => void;
  onOpenLogUpdate: (opts: {
    taskId?: string | null;
    requestedStatus?: TaskItem["status"] | null;
  }) => void;
  onUpdateTaskStatus: (taskId: string, status: TaskItem["status"]) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
}

const STATUS_CLASS: Record<SprintItem["status"], string> = {
  Active: "badge-success",
  Planned: "badge-info",
  Completed: "badge-warn",
};

const PRIORITY_CLASS: Record<TaskItem["priority"], string> = {
  High: "badge-danger",
  Medium: "badge-warn",
  Low: "badge-info",
};

function formatDateRange(startDate: string, endDate: string): string {
  if (!startDate && !endDate) return "No dates set";
  const fmt = (raw: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const [y, m, d] = raw.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };
  return `${fmt(startDate)} – ${fmt(endDate)}`;
}

export default function BoardsView({
  currentUserRole,
  currentUserName,
  loggedInMember,
  employees,
  teams,
  sprints,
  tasks,
  dailyLogs,
  searchQuery,
  onOpenNewSprint,
  onEditSprint,
  onDeleteSprint,
  onOpenNewWorkItem,
  onOpenLogUpdate,
  onUpdateTaskStatus,
  onEditTask,
  onDeleteTask,
}: BoardsViewProps) {
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const isAdmin = currentUserRole === "admin";
  const isManager = currentUserRole === "manager";
  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleItems = useMemo(() => {
    return tasks.filter((task) => {
      if (teamFilter !== "all" && task.team !== teamFilter) return false;
      if (normalizedQuery) {
        const assigneeName = employeeById.get(task.assigneeId)?.name ?? "";
        const hay = `${task.title} ${task.description} ${task.team} ${assigneeName}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [tasks, teamFilter, normalizedQuery, employeeById]);

  const sortedSprints = useMemo(() => {
    return [...sprints].sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [sprints]);

  const sprintIds = useMemo(() => new Set(sortedSprints.map((s) => s.id)), [sortedSprints]);

  const logsByTaskId = useMemo(() => {
    const map = new Map<string, DailyTaskLog[]>();
    for (const log of dailyLogs) {
      if (!log.taskId) continue;
      const list = map.get(log.taskId) ?? [];
      list.push(log);
      map.set(log.taskId, list);
    }
    return map;
  }, [dailyLogs]);

  // Only Admin and Managers in scope can directly change status. Employees submit comment + status request for Manager approval.
  const canChangeStatus = (task: TaskItem): boolean => {
    if (isAdmin) return true;
    if (isManager && loggedInMember) {
      if (task.assigneeId === loggedInMember.id) return true;
      return (
        getTaskType(task) === "story" &&
        isInReportingSubtree(loggedInMember.id, task.assigneeId, employees)
      );
    }
    return false;
  };

  const canEditItem = (task: TaskItem): boolean => {
    const type = getTaskType(task);
    if (isAdmin) return true;
    if (type === "feature") return false;
    const isSelfCreated =
      Boolean(loggedInMember && task.assigneeId === loggedInMember.id) &&
      task.assignedBy.trim().toLowerCase() === currentUserName.trim().toLowerCase();
    if (isSelfCreated) return true;
    if (isManager && loggedInMember) {
      return (
        task.assigneeId === loggedInMember.id ||
        isInReportingSubtree(loggedInMember.id, task.assigneeId, employees)
      );
    }
    return false;
  };

  const renderStoryCard = (story: TaskItem, nested = false) => {
    const assignee = employeeById.get(story.assigneeId);
    const editable = canEditItem(story);
    const statusEditable = canChangeStatus(story);
    const isAssignee = Boolean(loggedInMember && story.assigneeId === loggedInMember.id);
    const linkedLogs = logsByTaskId.get(story.id) ?? [];
    const pendingReq = linkedLogs.find(
      (l) => l.status === "Pending Approval" && l.requestedStatus
    );

    return (
      <div
        key={story.id}
        className={`board-item-card board-story-card ${nested ? "nested" : ""}`}
      >
        <div className="board-item-top">
          <div className="row-actions" style={{ flexWrap: "wrap" }}>
            <span className="board-type-pill story">User Story</span>
            {pendingReq?.requestedStatus && (
              <span className="badge badge-warn">
                Pending → {pendingReq.requestedStatus}
              </span>
            )}
          </div>
          <span className={`badge ${PRIORITY_CLASS[story.priority]}`}>{story.priority}</span>
        </div>

        <div className="board-item-title">{story.title}</div>
        {story.description && (
          <div className="board-item-desc">{story.description}</div>
        )}

        <div className="board-item-meta">
          <span>{assignee?.name ?? "Unassigned"}</span>
          <span>
            {linkedLogs.length > 0 ? `${linkedLogs.length} updates • ` : ""}
            Due {story.dueDate}
          </span>
        </div>

        <div className="board-item-footer">
          {statusEditable ? (
            <select
              className="compact-select"
              value={story.status}
              aria-label={`Status for ${story.title}`}
              onChange={(e) =>
                onUpdateTaskStatus(story.id, e.target.value as TaskItem["status"])
              }
            >
              <option value="To Do">To Do</option>
              <option value="In Progress">In Progress</option>
              <option value="Done">Done</option>
            </select>
          ) : (
            <span className="badge badge-info">{story.status}</span>
          )}

          <div className="row-actions" style={{ flexWrap: "wrap" }}>
            {(isAssignee || isAdmin || isManager) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onOpenLogUpdate({
                    taskId: story.id,
                    requestedStatus:
                      !statusEditable && story.status !== "Done"
                        ? story.status === "To Do"
                          ? "In Progress"
                          : "Done"
                        : null,
                  })
                }
              >
                {statusEditable ? "+ Update" : "Update Status"}
              </button>
            )}
            {editable && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onEditTask(story)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onDeleteTask(story.id)}
                >
                  ×
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderColumn = (
    columnKey: string,
    title: string,
    sprint: SprintItem | null,
    columnItems: TaskItem[]
  ) => {
    const features = columnItems.filter((t) => getTaskType(t) === "feature");
    const featureIdSet = new Set(features.map((f) => f.id));
    const stories = columnItems.filter((t) => getTaskType(t) === "story");
    const standaloneStories = stories.filter(
      (s) => !s.parentFeatureId || !featureIdSet.has(s.parentFeatureId)
    );
    const doneCount = columnItems.filter((t) => t.status === "Done").length;
    const progressPct = columnItems.length
      ? Math.round((doneCount / columnItems.length) * 100)
      : 0;

    return (
      <div key={columnKey} className="board-column">
        <div className="board-column-header">
          <div className="board-column-title-row">
            <h3>{title}</h3>
            {sprint ? (
              <span className={`badge ${STATUS_CLASS[sprint.status]}`}>
                {sprint.status}
              </span>
            ) : (
              <span className="badge badge-info">Unscheduled</span>
            )}
          </div>

          {sprint && (
            <>
              <div className="board-sprint-dates">
                {formatDateRange(sprint.startDate, sprint.endDate)}
              </div>
              {sprint.goal && <p className="board-sprint-goal">{sprint.goal}</p>}
            </>
          )}

          <div className="board-column-stats">
            <span>
              {features.length} {features.length === 1 ? "Feature" : "Features"} •{" "}
              {stories.length} {stories.length === 1 ? "Story" : "Stories"}
            </span>
            <span>{progressPct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="board-column-actions">
            {isAdmin && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onOpenNewWorkItem({
                    type: "feature",
                    sprintId: sprint?.id ?? null,
                  })
                }
              >
                + Feature
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                onOpenNewWorkItem({
                  type: "story",
                  sprintId: sprint?.id ?? null,
                })
              }
            >
              + Story
            </button>
            {isAdmin && sprint && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onEditSprint(sprint)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onDeleteSprint(sprint)}
                >
                  ×
                </button>
              </>
            )}
          </div>
        </div>

        <div className="board-column-body">
          {columnItems.length === 0 ? (
            <div className="board-empty-col">
              No features or user stories mapped to this sprint yet.
            </div>
          ) : (
            <>
              {features.map((feature) => {
                const assignee = employeeById.get(feature.assigneeId);
                const childStories = stories.filter(
                  (s) => s.parentFeatureId === feature.id
                );
                const statusEditable = canChangeStatus(feature);

                return (
                  <div key={feature.id} className="board-item-card board-feature-card">
                    <div className="board-item-top">
                      <span className="board-type-pill feature">Feature</span>
                      <span className={`badge ${PRIORITY_CLASS[feature.priority]}`}>
                        {feature.priority}
                      </span>
                    </div>

                    <div className="board-item-title">{feature.title}</div>
                    {feature.description && (
                      <div className="board-item-desc">{feature.description}</div>
                    )}

                    <div className="board-item-meta">
                      <span>Mgr: <strong>{assignee?.name ?? "Unassigned"}</strong></span>
                      <span>
                        {feature.team !== "Unassigned" ? `${feature.team} • ` : ""}
                        Due {feature.dueDate}
                      </span>
                    </div>

                    <div className="board-item-footer">
                      {statusEditable ? (
                        <select
                          className="compact-select"
                          value={feature.status}
                          aria-label={`Status for ${feature.title}`}
                          onChange={(e) =>
                            onUpdateTaskStatus(
                              feature.id,
                              e.target.value as TaskItem["status"]
                            )
                          }
                        >
                          <option value="To Do">To Do</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Done">Done</option>
                        </select>
                      ) : (
                        <span className="badge badge-info">{feature.status}</span>
                      )}

                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            onOpenNewWorkItem({
                              type: "story",
                              sprintId: sprint?.id ?? null,
                              parentFeatureId: feature.id,
                            })
                          }
                        >
                          + Story
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onEditTask(feature)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => onDeleteTask(feature.id)}
                            >
                              ×
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {childStories.length > 0 && (
                      <div className="board-nested-stories">
                        <div className="board-section-label">
                          User Stories ({childStories.length})
                        </div>
                        {childStories.map((story) => renderStoryCard(story, true))}
                      </div>
                    )}
                  </div>
                );
              })}

              {standaloneStories.length > 0 && (
                <div className="board-standalone-group">
                  <div className="board-section-label">
                    User Stories ({standaloneStories.length})
                  </div>
                  {standaloneStories.map((story) => renderStoryCard(story, false))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  const backlogItems = visibleItems.filter(
    (item) => !item.sprintId || !sprintIds.has(item.sprintId)
  );

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Sprint Boards — Features &amp; User Stories</h2>
          <p className="card-sub">
            {isAdmin
              ? "Create Sprints, assign Features (main projects) to Managers, and track User Stories"
              : isManager
                ? "Track assigned Features and assign User Stories to employees across Sprints"
                : "View Sprint timelines and create or update your own User Stories"}
          </p>
        </div>

        <div className="chart-controls" style={{ flexWrap: "wrap" }}>
          <select
            className="compact-select"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Filter board by team"
          >
            <option value="all">All Teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>

          {isAdmin && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onOpenNewSprint}
            >
              + Create Sprint
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onOpenNewWorkItem({ type: "feature" })}
            >
              + New Feature
            </button>
          )}
          <button
            type="button"
            className={isAdmin ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm"}
            onClick={() => onOpenNewWorkItem({ type: "story" })}
          >
            {currentUserRole === "employee" ? "+ My User Story" : "+ New User Story"}
          </button>
        </div>
      </div>

      {sortedSprints.length === 0 && backlogItems.length === 0 ? (
        <div className="org-empty">
          {isAdmin
            ? "No Sprints yet. Click \"+ Create Sprint\" to define your first Sprint timeline, then map Features and User Stories into it."
            : "No Sprints or work items have been added yet. Click \"+ My User Story\" or \"+ New User Story\" to get started."}
        </div>
      ) : (
        <div className="board-table-scroll" role="region" aria-label="Sprint board columns">
          {sortedSprints.map((sprint) => {
            const sprintItems = visibleItems.filter((item) => item.sprintId === sprint.id);
            return renderColumn(sprint.id, sprint.name, sprint, sprintItems);
          })}

          {(backlogItems.length > 0 || sortedSprints.length === 0) &&
            renderColumn("backlog", "Backlog / Unscheduled", null, backlogItems)}
        </div>
      )}
    </section>
  );
}
