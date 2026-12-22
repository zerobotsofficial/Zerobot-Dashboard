"use client";

import { useState } from "react";
import type { DepartmentName, EmployeeItem, TaskItem, TeamItem } from "@/lib/dashboard-data";
import type { EmployeeRole } from "@/types/next-auth";

interface OrgChartProps {
  employees: EmployeeItem[];
  teams: TeamItem[];
  tasks: TaskItem[];
  currentUserEmail: string;
  currentUserRole: EmployeeRole;
  selectedLeadId: string;
  onSelectLead: (leadId: string) => void;
  onInspectEmployee: (employee: EmployeeItem) => void;
  onAssignTask: (employee: EmployeeItem) => void;
}

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "ZB"
  );
}

export default function OrgChart({
  employees,
  teams,
  tasks,
  currentUserEmail,
  currentUserRole,
  selectedLeadId,
  onSelectLead,
  onInspectEmployee,
  onAssignTask,
}: OrgChartProps) {
  const [activeDept, setActiveDept] = useState<"all" | DepartmentName>("all");
  const departmentFilters: Array<"all" | DepartmentName> = ["all", ...teams.map((t) => t.name)];

  const confirmedEmployees = employees.filter((e) => e.verificationStatus === "verified");
  const pendingCount = employees.filter((e) => e.verificationStatus === "pending").length;
  const normalizedUserEmail = currentUserEmail.trim().toLowerCase();
  const loggedInMember = confirmedEmployees.find(
    (e) => e.email.toLowerCase() === normalizedUserEmail
  );

  const ceos = confirmedEmployees.filter((e) => e.reportsTo === null && e.role === "admin");
  const ceoIds = new Set(ceos.map((c) => c.id));
  const confirmedById = new Map(confirmedEmployees.map((e) => [e.id, e]));

  const allManagers = confirmedEmployees.filter(
    (e) =>
      e.role === "manager" ||
      (e.reportsTo !== null && confirmedEmployees.some((child) => child.reportsTo === e.id))
  );
  const managerIds = new Set(allManagers.map((m) => m.id));

  // Tier 2 Managers report to CEO/Executive (or Top Level); managers reporting to another manager nest under them
  const topTierManagers = allManagers.filter(
    (m) => !m.reportsTo || ceoIds.has(m.reportsTo) || !managerIds.has(m.reportsTo)
  );

  const visibleManagers = topTierManagers.filter((mgr) => {
    if (selectedLeadId !== "all" && mgr.id !== selectedLeadId) return false;
    if (activeDept === "all") return true;
    const hasDeptReport = confirmedEmployees.some(
      (c) => c.reportsTo === mgr.id && c.department === activeDept
    );
    return mgr.department === activeDept || hasDeptReport;
  });

  const getDirectReports = (managerId: string) =>
    confirmedEmployees.filter((e) => {
      if (e.reportsTo !== managerId || e.id === managerId) return false;
      if (activeDept !== "all" && e.department !== activeDept) return false;
      return true;
    });

  const countOpenTasks = (empId: string) =>
    tasks.filter((t) => t.assigneeId === empId && t.status !== "Done").length;

  // Strict downward hierarchy: CEO -> Manager -> Employee (and Manager -> Sub-Manager/Employee)
  const canAssignTo = (target: EmployeeItem): boolean => {
    if (currentUserRole === "admin") {
      return target.role === "manager";
    }
    if (currentUserRole === "manager") {
      if (loggedInMember && loggedInMember.role === "manager") {
        return target.reportsTo === loggedInMember.id;
      }
      return target.role === "employee";
    }
    return false;
  };

  return (
    <div className="org-canvas">
      <div className="org-canvas-body">
        {/* Left Department Filter Rail */}
        <aside className="org-dept-rail" aria-label="Filter org chart by department">
          {departmentFilters.map((dept) => (
            <button
              key={dept}
              type="button"
              className={`org-dept-pill ${activeDept === dept ? "active" : ""}`}
              onClick={() => setActiveDept(dept)}
            >
              {dept === "all" ? "All Teams" : dept}
            </button>
          ))}
        </aside>

        {/* Main Org Tree Canvas */}
        <div className="org-diagram">
          {/* Tier 1: CEO / Founders */}
          {ceos.length > 0 && (
            <div className="org-tier-root">
              {ceos.map((ceo) => (
                <div
                  key={ceo.id}
                  className="org-person-card org-person-ceo"
                  onClick={() => onInspectEmployee(ceo)}
                >
                  <div className="avatar">{getInitials(ceo.name)}</div>
                  <div className="org-person-text">
                    <div className="org-person-name">{ceo.name}</div>
                    <div className="org-person-role">{ceo.title}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Vertical drop from CEO to horizontal bus */}
          {ceos.length > 0 && visibleManagers.length > 0 && (
            <div className="org-bus-stem" aria-hidden="true">
              <span className="org-node-dot" />
            </div>
          )}

          {/* Tier 2: Managers + Tier 3: Dashed Department Groups of Employees */}
          {visibleManagers.length === 0 ? (
            <div className="org-empty" style={{ marginTop: "12px", textAlign: "center" }}>
              {confirmedEmployees.length === 0
                ? "No confirmed organization members yet."
                : "No Team Leads / Managers assigned yet. Confirm employees and assign Team Leads in Admin Console."}
            </div>
          ) : (
            <div className={`org-managers-row ${visibleManagers.length > 1 ? "has-bus" : ""}`}>
            {visibleManagers.map((manager) => {
              const reports = getDirectReports(manager.id);
              const isCurrentManager = manager.email.toLowerCase() === normalizedUserEmail;
              const openCount = countOpenTasks(manager.id);
              const groupLabel =
                activeDept !== "all" ? activeDept : `${manager.department}`;

              return (
                <div key={manager.id} className="org-manager-column">
                  <div className="org-drop-line" aria-hidden="true">
                    <span className="org-node-dot" />
                  </div>

                  {/* Manager Card */}
                  <div
                    className={`org-person-card org-person-manager ${
                      selectedLeadId === manager.id || isCurrentManager ? "selected" : ""
                    }`}
                    onClick={() => onSelectLead(selectedLeadId === manager.id ? "all" : manager.id)}
                  >
                    <div className="org-person-main">
                      <div className="avatar">{getInitials(manager.name)}</div>
                      <div className="org-person-text">
                        <div className="org-person-name">
                          {manager.name}
                          {isCurrentManager && <span className="badge badge-success">You</span>}
                        </div>
                        <div className="org-person-role">{manager.title}</div>
                        <div className="org-person-role">
                          Reports to:{" "}
                          <strong>
                            {manager.reportsTo
                              ? confirmedById.get(manager.reportsTo)?.name ?? "Executive"
                              : "Top Level"}
                          </strong>
                        </div>
                      </div>
                      <span className="badge badge-info">{openCount} tasks</span>
                    </div>

                    {canAssignTo(manager) && (
                      <div className="org-card-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectEmployee(manager);
                          }}
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAssignTask(manager);
                          }}
                        >
                          + Give Task
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Dashed Connector into Department Group Box */}
                  <div className="org-dashed-drop" aria-hidden="true">
                    <span className="org-node-dot" />
                  </div>

                  {/* Dashed Group Container */}
                  <div className="org-group-box">
                    <span className="org-group-pill">{groupLabel}</span>

                    {reports.length === 0 ? (
                      <div className="org-empty">No employees in this view.</div>
                    ) : (
                      <div className="org-employees-grid">
                        {reports.map((emp) => {
                          const empOpen = countOpenTasks(emp.id);
                          const subReports =
                            emp.role === "manager" ? getDirectReports(emp.id) : [];
                          return (
                            <div
                              key={emp.id}
                              className="org-person-card org-person-employee"
                              onClick={() => onInspectEmployee(emp)}
                            >
                              <div className="org-person-main">
                                <div className="avatar avatar-sm">{getInitials(emp.name)}</div>
                                <div className="org-person-text">
                                  <div className="org-person-name">
                                    {emp.name}
                                    {emp.role === "manager" && (
                                      <span className="badge badge-info">Manager</span>
                                    )}
                                  </div>
                                  <div className="org-person-role">{emp.title}</div>
                                  {subReports.length > 0 && (
                                    <div className="org-person-role">
                                      Manages: {subReports.map((s) => s.name).join(", ")}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="org-emp-foot">
                                <span
                                  className={`badge ${empOpen > 0 ? "badge-warn" : "badge-success"}`}
                                >
                                  {empOpen} open
                                </span>
                                {canAssignTo(emp) && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onAssignTask(emp);
                                    }}
                                  >
                                    + Give Task
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      </div>

      {pendingCount > 0 && (
        <div className="org-empty" style={{ textAlign: "center" }}>
          <strong>{pendingCount}</strong> newly registered{" "}
          {pendingCount === 1 ? "employee is" : "employees are"} awaiting confirmation &amp; Manager
          assignment in the <strong>Admin Console</strong> tab.
        </div>
      )}
    </div>
  );
}
