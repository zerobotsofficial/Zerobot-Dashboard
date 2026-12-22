"use client";

import { useState } from "react";
import type { DepartmentName, EmployeeItem, TaskItem, TeamItem } from "@/lib/dashboard-data";

interface TeamTasksAccordionProps {
  teams: TeamItem[];
  tasks: TaskItem[];
  employees: EmployeeItem[];
  employeeById: Map<string, EmployeeItem>;
  canManage: boolean;
  onUpdateStatus: (taskId: string, status: TaskItem["status"]) => void;
  onSubmitTask: (taskId: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
  onAssignForTeam: (team: DepartmentName) => void;
}

function formatTeamLabel(name: string): string {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith("team") ? trimmed : `${trimmed} Team`;
}

export default function TeamTasksAccordion({
  teams,
  tasks,
  employees,
  employeeById,
  canManage,
  onUpdateStatus,
  onSubmitTask,
  onEditTask,
  onDeleteTask,
  onAssignForTeam,
}: TeamTasksAccordionProps) {
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>(() => {
    if (teams.length === 1 && teams[0]) {
      return { [teams[0].name]: true };
    }
    return {};
  });

  const toggleTeam = (teamName: string) => {
    setExpandedTeams((prev) => ({ ...prev, [teamName]: !prev[teamName] }));
  };

  return (
    <div className="team-groups-list">
      {teams.length === 0 ? (
        <div className="org-empty">
          No teams created yet.{" "}
          {canManage ? "Create a team in Admin Console or assign tasks directly once ready." : ""}
        </div>
      ) : (
        teams.map((teamObj) => {
        const team = teamObj.name;
        const teamTasks = tasks.filter((t) => {
          const taskTeam = t.team ?? employeeById.get(t.assigneeId)?.department ?? teams[0]?.name;
          return taskTeam === team;
        });
        const teamMembers = employees.filter((e) => e.department === team);
        const openCount = teamTasks.filter((t) => t.status !== "Done").length;
        const doneCount = teamTasks.filter((t) => t.status === "Done").length;
        const isOpen = Boolean(expandedTeams[team]);

        return (
          <div key={teamObj.id} className={`team-group-card ${isOpen ? "open" : ""}`}>
            <div
              className="team-group-header"
              role="button"
              tabIndex={0}
              aria-expanded={isOpen}
              onClick={() => toggleTeam(team)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggleTeam(team);
                }
              }}
            >
              <div className="team-group-info">
                <div className="team-group-title">
                  <span>{formatTeamLabel(team)}</span>
                  <span className="badge badge-info">{teamMembers.length} members</span>
                </div>
                <div className="card-sub">
                  {openCount} open • {doneCount} completed ({teamTasks.length} total)
                </div>
              </div>

              <div className="team-group-actions">
                <span className={`badge ${openCount > 0 ? "badge-warn" : "badge-success"}`}>
                  {openCount} open
                </span>
                <button
                  type="button"
                  className="team-expand-btn"
                  aria-label={isOpen ? `Collapse ${team} Team tasks` : `Expand ${team} Team tasks`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTeam(team);
                  }}
                >
                  {isOpen ? "−" : "+"}
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="team-group-body">
                {teamTasks.length === 0 ? (
                  <div className="org-empty">No tasks assigned to {team} Team yet.</div>
                ) : (
                  <div className="task-list">
                    {teamTasks.map((task) => {
                      const assignee = employeeById.get(task.assigneeId);
                      const lead = assignee?.reportsTo ? employeeById.get(assignee.reportsTo) : null;
                      return (
                        <div key={task.id} className="task-card">
                          <div className="task-card-top">
                            <div>
                              <strong>{task.title}</strong>
                              {task.description && <p className="card-sub">{task.description}</p>}
                            </div>
                            <span
                              className={`badge ${
                                task.priority === "High"
                                  ? "badge-warn"
                                  : task.priority === "Medium"
                                    ? "badge-info"
                                    : "badge-success"
                              }`}
                            >
                              {task.priority}
                            </span>
                          </div>

                          <div className="task-card-meta">
                            <span>
                              Assignee: <strong>{assignee?.name ?? "Unassigned"}</strong>
                              {lead ? ` (Manager: ${lead.name})` : ""} • Due {task.dueDate}
                            </span>
                            <div className="task-controls">
                              <select
                                className="compact-select"
                                value={task.status}
                                aria-label={`Status for ${task.title}`}
                                onChange={(e) =>
                                  onUpdateStatus(task.id, e.target.value as TaskItem["status"])
                                }
                              >
                                <option value="To Do">To Do</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Done">Done</option>
                              </select>
                              {task.status !== "Done" && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => onSubmitTask(task.id)}
                                >
                                  Submit
                                </button>
                              )}
                              {canManage && (
                                <>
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
                                    Remove
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {canManage && (
                  <div className="team-group-footer">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onAssignForTeam(team)}
                    >
                      + Assign Task to {formatTeamLabel(team)}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })
      )}
    </div>
  );
}
