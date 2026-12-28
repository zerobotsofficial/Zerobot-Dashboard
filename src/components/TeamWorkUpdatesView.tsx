"use client";

import { useMemo, useState } from "react";
import {
  getTaskType,
  isInReportingSubtree,
  type DailyTaskLog,
  type DepartmentName,
  type EmployeeItem,
  type SprintItem,
  type TaskItem,
  type TeamItem,
} from "@/lib/dashboard-data";
import type { EmployeeRole } from "@/types/next-auth";

interface TeamWorkUpdatesViewProps {
  currentUserEmail: string;
  currentUserName: string;
  currentUserRole: EmployeeRole;
  loggedInMember: EmployeeItem | null;
  employees: EmployeeItem[];
  teams: TeamItem[];
  sprints: SprintItem[];
  tasks: TaskItem[];
  allTasksForUser: TaskItem[];
  dailyLogs: DailyTaskLog[];
  assignableEmployees: EmployeeItem[];
  taskAssigneeFilter: string;
  taskStatusFilter: string;
  onTaskAssigneeFilterChange: (value: string) => void;
  onTaskStatusFilterChange: (value: string) => void;
  onOpenAssignTask: (team?: DepartmentName) => void;
  onOpenLogUpdate: (opts: {
    taskId?: string | null;
    requestedStatus?: TaskItem["status"] | null;
  }) => void;
  onUpdateTaskStatus: (taskId: string, status: TaskItem["status"]) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
  onReviewLog: (
    logId: string,
    patch: Partial<DailyTaskLog>,
    message: string
  ) => void;
  onDeleteLog: (logId: string) => void;
}

function formatTeamLabel(name: string): string {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith("team") ? trimmed : `${trimmed} Team`;
}

export default function TeamWorkUpdatesView({
  currentUserEmail,
  currentUserName,
  currentUserRole,
  loggedInMember,
  employees,
  teams,
  sprints,
  tasks,
  allTasksForUser,
  dailyLogs,
  assignableEmployees,
  taskAssigneeFilter,
  taskStatusFilter,
  onTaskAssigneeFilterChange,
  onTaskStatusFilterChange,
  onOpenAssignTask,
  onOpenLogUpdate,
  onUpdateTaskStatus,
  onEditTask,
  onDeleteTask,
  onReviewLog,
  onDeleteLog,
}: TeamWorkUpdatesViewProps) {
  const isAdmin = currentUserRole === "admin";
  const isManager = currentUserRole === "manager";
  const canManage = isAdmin || isManager;

  const [subTab, setSubTab] = useState<"team" | "approvals" | "feed">("team");
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>(() => {
    if (teams.length === 1 && teams[0]) {
      return { [teams[0].name]: true };
    }
    return {};
  });
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [draftPoints, setDraftPoints] = useState<Record<string, number>>({});
  const [draftNote, setDraftNote] = useState<Record<string, string>>({});

  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );
  const sprintById = useMemo(
    () => new Map(sprints.map((s) => [s.id, s])),
    [sprints]
  );
  const taskById = useMemo(
    () => new Map(allTasksForUser.map((t) => [t.id, t])),
    [allTasksForUser]
  );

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

  const canApproveLog = (log: DailyTaskLog): boolean => {
    if (loggedInMember && log.employeeId === loggedInMember.id) return false;
    if (isAdmin) return true;
    if (isManager && loggedInMember) {
      return isInReportingSubtree(loggedInMember.id, log.employeeId, employees);
    }
    return false;
  };

  const canEditTask = (task: TaskItem): boolean => {
    const itemType = getTaskType(task);
    if (isAdmin) return true;
    if (itemType === "feature") return false;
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

  const canDirectChangeStatus = (task: TaskItem): boolean => {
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

  const approvalQueue = useMemo(
    () =>
      dailyLogs.filter(
        (l) => l.status === "Pending Approval" && canApproveLog(l)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dailyLogs, loggedInMember, currentUserRole, employees]
  );

  const visibleFeedLogs = useMemo(() => {
    return dailyLogs.filter((l) => {
      const isMine = loggedInMember
        ? l.employeeId === loggedInMember.id
        : l.employeeId === currentUserEmail.trim().toLowerCase();
      if (currentUserRole === "employee") return isMine;
      if (isManager) return isMine || canApproveLog(l);
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyLogs, loggedInMember, currentUserRole, currentUserEmail, employees]);

  const myPendingLogs = useMemo(
    () =>
      dailyLogs.filter(
        (l) =>
          l.status === "Pending Approval" &&
          (loggedInMember
            ? l.employeeId === loggedInMember.id
            : l.employeeId === currentUserEmail.trim().toLowerCase())
      ),
    [dailyLogs, loggedInMember, currentUserEmail]
  );

  const renderLogItem = (log: DailyTaskLog, showTaskTitle: boolean) => {
    const isMine = loggedInMember
      ? log.employeeId === loggedInMember.id
      : log.employeeId === currentUserEmail.trim().toLowerCase();
    const reviewerEligible = canApproveLog(log);
    const linkedTask = log.taskId ? taskById.get(log.taskId) : null;
    const scoreDraft = draftPoints[log.id] ?? (log.points > 0 ? log.points : 10);
    const noteDraft = draftNote[log.id] ?? log.reviewNote ?? "";

    return (
      <div key={log.id} className="work-log-entry">
        <div className="task-card-top">
          <div>
            <strong>
              {log.date} • {showTaskTitle ? log.title : log.employeeName}
            </strong>
            <div className="card-sub">
              {showTaskTitle ? `${log.employeeName} (${log.employeeCode}) • ` : ""}
              {log.team !== "Unassigned" ? `${log.team}` : "No Team"}
              {linkedTask ? ` • Story: ${linkedTask.status}` : " • Ad-hoc update"}
            </div>
          </div>
          <div className="row-actions" style={{ flexWrap: "wrap" }}>
            {log.requestedStatus && (
              <span className="badge badge-info">
                Requested → {log.requestedStatus}
              </span>
            )}
            <span
              className={`badge ${
                log.status === "Approved"
                  ? "badge-success"
                  : log.status === "Needs Revision"
                    ? "badge-danger"
                    : "badge-warn"
              }`}
            >
              {log.status}
            </span>
            <span className="badge badge-info">{log.points} / 10 pts</span>
          </div>
        </div>

        <p style={{ fontSize: "0.86rem", margin: "4px 0" }}>{log.workUpdate}</p>

        {log.reviewNote && (
          <div className="card-sub">
            <strong>Feedback ({log.reviewerName ?? "Manager"}):</strong> {log.reviewNote}
          </div>
        )}

        <div className="task-card-meta">
          <div className="row-actions" style={{ flexWrap: "wrap" }}>
            {(isMine || isAdmin) && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onDeleteLog(log.id)}
              >
                Delete
              </button>
            )}
          </div>

          {reviewerEligible && log.status !== "Approved" && (
            <div className="row-actions" style={{ flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem" }}>
                <span>Pts (0–10):</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  className="compact-select"
                  style={{ width: "64px" }}
                  value={scoreDraft}
                  onChange={(e) => {
                    const clamped = Math.min(10, Math.max(0, Number(e.target.value) || 0));
                    setDraftPoints((prev) => ({ ...prev, [log.id]: clamped }));
                  }}
                />
              </label>
              <input
                type="text"
                className="compact-select"
                style={{ minWidth: "150px" }}
                placeholder="Manager feedback..."
                value={noteDraft}
                onChange={(e) =>
                  setDraftNote((prev) => ({ ...prev, [log.id]: e.target.value }))
                }
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const awarded = Math.min(10, Math.max(0, scoreDraft));
                  const statusNote = log.requestedStatus
                    ? ` & moved to ${log.requestedStatus}`
                    : "";
                  onReviewLog(
                    log.id,
                    {
                      status: "Approved",
                      points: awarded,
                      reviewNote: noteDraft.trim(),
                    },
                    `Approved "${log.title}" (+${awarded} pts${statusNote})`
                  );
                }}
              >
                {log.requestedStatus
                  ? `Approve → ${log.requestedStatus} (+${Math.min(10, Math.max(0, scoreDraft))} pts)`
                  : `Approve (+${Math.min(10, Math.max(0, scoreDraft))} pts)`}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onReviewLog(
                    log.id,
                    {
                      status: "Needs Revision",
                      points: 0,
                      reviewNote: noteDraft.trim() || "Please update and resubmit.",
                    },
                    `Requested revision on "${log.title}"`
                  )
                }
              >
                Needs Revision
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Team Work &amp; Daily Updates</h2>
          <p className="card-sub">
            {currentUserRole === "employee"
              ? "Post comments on User Stories to log daily updates & request status changes for Manager approval"
              : "Manage Features/User Stories, review employee comments, and approve status updates in one place"}
          </p>
        </div>

        <div className="chart-controls" style={{ flexWrap: "wrap" }}>
          <div className="segmented" role="tablist" aria-label="Work and updates view">
            <button
              type="button"
              className={subTab === "team" ? "active" : ""}
              onClick={() => setSubTab("team")}
            >
              Team Tasks
            </button>
            <button
              type="button"
              className={subTab === "approvals" ? "active" : ""}
              onClick={() => setSubTab("approvals")}
            >
              {canManage
                ? `Approvals (${approvalQueue.length})`
                : `My Pending (${myPendingLogs.length})`}
            </button>
            <button
              type="button"
              className={subTab === "feed" ? "active" : ""}
              onClick={() => setSubTab("feed")}
            >
              All Updates ({visibleFeedLogs.length})
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onOpenLogUpdate({})}
          >
            + Daily Update
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenAssignTask()}
          >
            {currentUserRole === "employee" ? "+ My User Story" : "+ Assign Work"}
          </button>
        </div>
      </div>

      {subTab === "team" && (
        <>
          <div className="chart-controls" style={{ marginBottom: "14px", flexWrap: "wrap" }}>
            {canManage && (
              <select
                className="compact-select"
                value={taskAssigneeFilter}
                onChange={(e) => onTaskAssigneeFilterChange(e.target.value)}
                aria-label="Filter tasks by assignee"
              >
                <option value="all">{isManager ? "All My Members" : "All Members"}</option>
                {(isManager ? assignableEmployees : employees).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            )}
            <select
              className="compact-select"
              value={taskStatusFilter}
              onChange={(e) => onTaskStatusFilterChange(e.target.value)}
              aria-label="Filter tasks by status"
            >
              <option value="all">All Statuses</option>
              <option value="To Do">To Do</option>
              <option value="In Progress">In Progress</option>
              <option value="Done">Done</option>
            </select>
          </div>

          <div className="team-groups-list">
            {teams.length === 0 ? (
              <div className="org-empty">
                No teams created yet.{" "}
                {isAdmin ? "Create a team in Admin Console or assign work on Boards." : ""}
              </div>
            ) : (
              teams.map((teamObj) => {
                const team = teamObj.name;
                const teamTasks = tasks.filter((t) => {
                  const taskTeam =
                    t.team ?? employeeById.get(t.assigneeId)?.department ?? teams[0]?.name;
                  return taskTeam === team;
                });
                const openCount = teamTasks.filter((t) => t.status !== "Done").length;
                const doneCount = teamTasks.filter((t) => t.status === "Done").length;
                const teamPendingCount = teamTasks.reduce((sum, t) => {
                  const logs = logsByTaskId.get(t.id) ?? [];
                  return sum + logs.filter((l) => l.status === "Pending Approval").length;
                }, 0);
                const isOpen = Boolean(expandedTeams[team]);

                return (
                  <div key={teamObj.id} className={`team-group-card ${isOpen ? "open" : ""}`}>
                    <div
                      className="team-group-header"
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedTeams((prev) => ({ ...prev, [team]: !prev[team] }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedTeams((prev) => ({ ...prev, [team]: !prev[team] }));
                        }
                      }}
                    >
                      <div className="team-group-info">
                        <div className="team-group-title">
                          <span>{formatTeamLabel(team)}</span>
                          {teamPendingCount > 0 && (
                            <span className="badge badge-warn">
                              {teamPendingCount} awaiting approval
                            </span>
                          )}
                        </div>
                        <div className="card-sub">
                          {openCount} open • {doneCount} completed ({teamTasks.length} total)
                        </div>
                      </div>
                      <div className="team-group-actions">
                        {canManage && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenAssignTask(team);
                            }}
                          >
                            + Add
                          </button>
                        )}
                        <button
                          type="button"
                          className="team-expand-btn"
                          aria-label={isOpen ? `Collapse ${team}` : `Expand ${team}`}
                        >
                          {isOpen ? "−" : "+"}
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="team-group-body">
                        {teamTasks.length === 0 ? (
                          <div className="org-empty">No work items in {team} Team yet.</div>
                        ) : (
                          <div className="task-list">
                            {teamTasks.map((task) => {
                              const type = getTaskType(task);
                              const assignee = employeeById.get(task.assigneeId);
                              const sprint = task.sprintId ? sprintById.get(task.sprintId) : null;
                              const linkedLogs = logsByTaskId.get(task.id) ?? [];
                              const pendingLogs = linkedLogs.filter(
                                (l) => l.status === "Pending Approval"
                              );
                              const pendingStatusReq = pendingLogs.find((l) => l.requestedStatus)
                                ?.requestedStatus;
                              const historyOpen =
                                Boolean(expandedHistory[task.id]) || pendingLogs.length > 0;
                              const isAssignee = Boolean(
                                loggedInMember && task.assigneeId === loggedInMember.id
                              );

                              return (
                                <div key={task.id} className="task-card">
                                  <div className="task-card-top">
                                    <div>
                                      <div className="row-actions" style={{ flexWrap: "wrap", marginBottom: "4px" }}>
                                        <span className={`board-type-pill ${type}`}>
                                          {type === "feature" ? "Feature" : "User Story"}
                                        </span>
                                        {sprint && (
                                          <span className="badge badge-info">{sprint.name}</span>
                                        )}
                                        <span
                                          className={`badge ${
                                            task.priority === "High"
                                              ? "badge-danger"
                                              : task.priority === "Medium"
                                                ? "badge-warn"
                                                : "badge-info"
                                          }`}
                                        >
                                          {task.priority}
                                        </span>
                                        {pendingStatusReq && (
                                          <span className="badge badge-warn">
                                            Pending → {pendingStatusReq}
                                          </span>
                                        )}
                                      </div>
                                      <strong>{task.title}</strong>
                                      <div className="card-sub">
                                        Assigned to <strong>{assignee?.name ?? "Unassigned"}</strong> •
                                        By {task.assignedBy} • Due {task.dueDate}
                                      </div>
                                    </div>

                                    <div className="row-actions" style={{ flexWrap: "wrap" }}>
                                      {canDirectChangeStatus(task) ? (
                                        <select
                                          className="compact-select"
                                          value={task.status}
                                          onChange={(e) =>
                                            onUpdateTaskStatus(
                                              task.id,
                                              e.target.value as TaskItem["status"]
                                            )
                                          }
                                        >
                                          <option value="To Do">To Do</option>
                                          <option value="In Progress">In Progress</option>
                                          <option value="Done">Done</option>
                                        </select>
                                      ) : (
                                        <span
                                          className={`badge ${
                                            task.status === "Done"
                                              ? "badge-success"
                                              : task.status === "In Progress"
                                                ? "badge-warn"
                                                : "badge-info"
                                          }`}
                                        >
                                          {task.status}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {task.description && (
                                    <p style={{ fontSize: "0.86rem", color: "var(--text-muted)" }}>
                                      {task.description}
                                    </p>
                                  )}

                                  <div className="task-card-meta">
                                    <div className="row-actions" style={{ flexWrap: "wrap" }}>
                                      {(isAssignee || canManage) && (
                                        <button
                                          type="button"
                                          className="btn btn-primary btn-sm"
                                          onClick={() =>
                                            onOpenLogUpdate({
                                              taskId: task.id,
                                              requestedStatus:
                                                !canDirectChangeStatus(task) &&
                                                task.status !== "Done"
                                                  ? task.status === "To Do"
                                                    ? "In Progress"
                                                    : "Done"
                                                  : null,
                                            })
                                          }
                                        >
                                          {currentUserRole === "employee"
                                            ? "+ Comment / Request Status"
                                            : "+ Add Update"}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() =>
                                          setExpandedHistory((prev) => ({
                                            ...prev,
                                            [task.id]: !historyOpen,
                                          }))
                                        }
                                      >
                                        Updates ({linkedLogs.length})
                                      </button>
                                    </div>

                                    {canEditTask(task) && (
                                      <div className="row-actions">
                                        <button
                                          type="button"
                                          className="btn btn-secondary btn-sm"
                                          onClick={() => onEditTask(task)}
                                        >
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm"
                                          onClick={() => onDeleteTask(task.id)}
                                        >
                                          Delete
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {historyOpen && linkedLogs.length > 0 && (
                                    <div className="work-log-thread">
                                      {linkedLogs.map((log) => renderLogItem(log, false))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {subTab === "approvals" && (
        <div className="task-list">
          {(canManage ? approvalQueue : myPendingLogs).length === 0 ? (
            <div className="org-empty">
              {canManage
                ? "All caught up! No employee comments or status updates are awaiting approval."
                : "You have no pending status-change requests right now."}
            </div>
          ) : (
            (canManage ? approvalQueue : myPendingLogs).map((log) =>
              renderLogItem(log, true)
            )
          )}
        </div>
      )}

      {subTab === "feed" && (
        <div className="task-list">
          {visibleFeedLogs.length === 0 ? (
            <div className="org-empty">
              No daily updates posted yet. Click &ldquo;+ Daily Update&rdquo; to log your work.
            </div>
          ) : (
            visibleFeedLogs.map((log) => renderLogItem(log, true))
          )}
        </div>
      )}
    </section>
  );
}
