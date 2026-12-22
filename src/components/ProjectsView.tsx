"use client";

import type { ProjectItem } from "@/lib/dashboard-data";

export type ProjectSortField = "name" | "department" | "status" | "progress";

interface ProjectsViewProps {
  projects: ProjectItem[];
  statusFilter: string;
  sortField: ProjectSortField;
  sortAsc: boolean;
  canManage: boolean;
  onStatusFilterChange: (status: string) => void;
  onToggleSort: (field: ProjectSortField) => void;
  onUpdateProject: (id: string, patch: Partial<ProjectItem>) => void;
  onDeleteProject: (id: string) => void;
  onOpenNewProject: () => void;
}

export default function ProjectsView({
  projects,
  statusFilter,
  sortField,
  sortAsc,
  canManage,
  onStatusFilterChange,
  onToggleSort,
  onUpdateProject,
  onDeleteProject,
  onOpenNewProject,
}: ProjectsViewProps) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Active Initiatives</h2>
          <p className="card-sub">
            Click column headers to sort •{" "}
            {canManage ? "Adjust status or progress inline" : "Read-only employee view"}
          </p>
        </div>
        <div className="chart-controls">
          <select
            className="compact-select"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="On Track">On Track</option>
            <option value="At Risk">At Risk</option>
            <option value="Completed">Completed</option>
          </select>
          {canManage && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewProject}>
              + Add
            </button>
          )}
        </div>
      </div>

      <div className="table-responsive">
        <table>
          <thead>
            <tr>
              <th>
                <button type="button" className="sort-btn" onClick={() => onToggleSort("name")}>
                  Initiative {sortField === "name" ? (sortAsc ? "↑" : "↓") : ""}
                </button>
              </th>
              <th>Owner</th>
              <th>
                <button
                  type="button"
                  className="sort-btn"
                  onClick={() => onToggleSort("department")}
                >
                  Department {sortField === "department" ? (sortAsc ? "↑" : "↓") : ""}
                </button>
              </th>
              <th>
                <button type="button" className="sort-btn" onClick={() => onToggleSort("status")}>
                  Status {sortField === "status" ? (sortAsc ? "↑" : "↓") : ""}
                </button>
              </th>
              <th>
                <button type="button" className="sort-btn" onClick={() => onToggleSort("progress")}>
                  Progress {sortField === "progress" ? (sortAsc ? "↑" : "↓") : ""}
                </button>
              </th>
              <th>Target Date</th>
              {canManage && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {projects.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 7 : 6}>
                  <div className="org-empty">
                    No active projects yet.
                    {canManage ? " Click \"+ Add\" to create your first project." : ""}
                  </div>
                </td>
              </tr>
            ) : (
              projects.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.name}</strong>
                </td>
                <td>{p.owner}</td>
                <td>{p.department}</td>
                <td>
                  {canManage ? (
                    <select
                      className="compact-select"
                      value={p.status}
                      aria-label={`Status for ${p.name}`}
                      onChange={(e) =>
                        onUpdateProject(p.id, {
                          status: e.target.value as ProjectItem["status"],
                        })
                      }
                    >
                      <option value="On Track">On Track</option>
                      <option value="At Risk">At Risk</option>
                      <option value="Completed">Completed</option>
                    </select>
                  ) : (
                    <span
                      className={`badge ${
                        p.status === "Completed"
                          ? "badge-success"
                          : p.status === "On Track"
                            ? "badge-info"
                            : "badge-warn"
                      }`}
                    >
                      {p.status}
                    </span>
                  )}
                </td>
                <td>
                  <div className="inline-progress">
                    {canManage && (
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={p.progress}
                        aria-label={`Progress for ${p.name}`}
                        onChange={(e) =>
                          onUpdateProject(p.id, { progress: Number(e.target.value) })
                        }
                      />
                    )}
                    <span>{p.progress}%</span>
                  </div>
                </td>
                <td>{p.targetDate}</td>
                {canManage && (
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => onDeleteProject(p.id)}
                    >
                      Delete
                    </button>
                  </td>
                )}
              </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
