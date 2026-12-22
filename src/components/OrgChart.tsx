"use client";

import { useState } from "react";
import {
  formatEmployeeRoleLabel,
  isPermanentAdminEmail,
  type DepartmentName,
  type EmployeeItem,
  type TaskItem,
  type TeamItem,
} from "@/lib/dashboard-data";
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

  const topAdmins = confirmedEmployees.filter(
    (e) => e.reportsTo === null && e.role === "admin"
  );
  const topAdminIds = new Set(topAdmins.map((c) => c.id));
  const confirmedById = new Map(confirmedEmployees.map((e) => [e.id, e]));

  const visibleExecutives = confirmedEmployees.filter((e) => {
    if (e.role !== "executive") return false;
    if (selectedLeadId !== "all" && e.id !== selectedLeadId) return false;
    if (activeDept !== "all" && e.department !== activeDept) {
      const hasDeptChild = confirmedEmployees.some(
        (c) => c.reportsTo === e.id && c.department === activeDept
      );
      if (!hasDeptChild) return false;
    }
    return true;
  });
  const executiveIds = new Set(
    confirmedEmployees.filter((e) => e.role === "executive").map((e) => e.id)
  );

  const allManagers = confirmedEmployees.filter(
    (e) =>
      e.role === "manager" ||
      (e.role === "employee" &&
        confirmedEmployees.some((child) => child.reportsTo === e.id))
  );
  const managerIds = new Set(allManagers.map((m) => m.id));

  // Managers report to Executives or Zerobots Admin (or Top Level); sub-managers nest under their parent manager
  const topTierManagers = allManagers.filter(
    (m) =>
      !m.reportsTo ||
      topAdminIds.has(m.reportsTo) ||
      executiveIds.has(m.reportsTo) ||
      !managerIds.has(m.reportsTo)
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
      if (e.role === "executive") return false;
      if (activeDept !== "all" && e.department !== activeDept) return false;
      return true;
    });

  // Verified employees reporting directly to Zerobots Admin, Executives, or Top Level (not nested under a Manager card)
  const directEmployeesUnderTop =
    selectedLeadId === "all"
      ? confirmedEmployees.filter((e) => {
          if (e.role !== "employee") return false;
          if (e.reportsTo && managerIds.has(e.reportsTo)) return false;
          if (activeDept !== "all" && e.department !== activeDept) return false;
          return true;
        })
      : [];

  const hasBelowAdmin =
    visibleExecutives.length > 0 ||
    visibleManagers.length > 0 ||
    directEmployeesUnderTop.length > 0;
  const hasLowerTier = visibleManagers.length > 0 || directEmployeesUnderTop.length > 0;

  const countOpenTasks = (empId: string) =>
    tasks.filter((t) => t.assigneeId === empId && t.status !== "Done").length;

  // Task assignment hierarchy: Admin -> Executive/Manager, Executive -> Manager/Directs, Manager -> Direct Employees
  const canAssignTo = (target: EmployeeItem): boolean => {
    if (currentUserRole === "admin") {
      return target.role === "executive" || target.role === "manager";
    }
    if (currentUserRole === "executive") {
      return (
        target.role === "manager" ||
        Boolean(loggedInMember && target.reportsTo === loggedInMember.id)
      );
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
          {/* Tier 1: Top-Level System Admin (Zerobots) */}
          {topAdmins.length > 0 && (
            <div className="org-tier-root">
              {topAdmins.map((adminAcc) => {
                const isPermAdmin = isPermanentAdminEmail(adminAcc.email);
                return (
                  <div
                    key={adminAcc.id}
                    className="org-person-card org-person-ceo"
                    onClick={() => onInspectEmployee(adminAcc)}
                  >
                    <div className="avatar">{getInitials(adminAcc.name)}</div>
                    <div className="org-person-text">
                      <div className="org-person-name">
                        {adminAcc.name}
                        <span className="badge badge-info">{adminAcc.employeeCode}</span>
                      </div>
                      <div className="org-person-role">
                        {isPermAdmin ? `${adminAcc.title} • Top Level (No Team)` : adminAcc.title}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Vertical drop from Admin */}
          {topAdmins.length > 0 && hasBelowAdmin && (
            <div className="org-bus-stem" aria-hidden="true">
              <span className="org-node-dot" />
            </div>
          )}

          {/* Tier 2: Executives Assigned by Admin */}
          {visibleExecutives.length > 0 && (
            <>
              <div className={`org-managers-row ${visibleExecutives.length > 1 ? "has-bus" : ""}`}>
                {visibleExecutives.map((exec) => {
                  const openCount = countOpenTasks(exec.id);
                  return (
                    <div key={exec.id} className="org-manager-column">
                      <div className="org-drop-line" aria-hidden="true">
                        <span className="org-node-dot" />
                      </div>
                      <div
                        className={`org-person-card org-person-manager ${
                          selectedLeadId === exec.id ? "selected" : ""
                        }`}
                        onClick={() => onInspectEmployee(exec)}
                      >
                        <div className="org-person-main">
                          <div className="avatar">{getInitials(exec.name)}</div>
                          <div className="org-person-text">
                            <div className="org-person-name">
                              {exec.name}
                              <span className="badge badge-info">{exec.employeeCode}</span>
                            </div>
                            <div className="org-person-role">
                              {formatEmployeeRoleLabel(exec)}
                            </div>
                            <div className="org-person-role">
                              Reports to:{" "}
                              <strong>
                                {exec.reportsTo
                                  ? confirmedById.get(exec.reportsTo)?.name ?? "Zerobots"
                                  : "Top Level"}
                              </strong>
                            </div>
                          </div>
                          <span className="badge badge-info">{openCount} tasks</span>
                        </div>
                        {(currentUserRole === "admin" || canAssignTo(exec)) && (
                          <div className="org-card-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                onInspectEmployee(exec);
                              }}
                            >
                              Edit / Assign
                            </button>
                            {canAssignTo(exec) && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onAssignTask(exec);
                                }}
                              >
                                + Give Task
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {hasLowerTier && (
                <div className="org-bus-stem" aria-hidden="true">
                  <span className="org-node-dot" />
                </div>
              )}
            </>
          )}

          {/* Tier 3: Managers + Direct Employees */}
          {!hasBelowAdmin ? (
            <div className="org-empty" style={{ marginTop: "12px", textAlign: "center" }}>
              {confirmedEmployees.length === 0
                ? "No confirmed organization members yet."
                : "No Executives, Managers, or Employees assigned below Admin yet. Click \"+ Assign People to Org\" above or confirm members in Admin Console."}
            </div>
          ) : hasLowerTier ? (
            <div
              className={`org-managers-row ${
                visibleManagers.length + (directEmployeesUnderTop.length > 0 ? 1 : 0) > 1
                  ? "has-bus"
                  : ""
              }`}
            >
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
                        <div className="org-person-role">{formatEmployeeRoleLabel(manager)}</div>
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
                                  <div className="org-person-role">{formatEmployeeRoleLabel(emp)}</div>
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

            {directEmployeesUnderTop.length > 0 && (
              <div className="org-manager-column">
                <div className="org-drop-line" aria-hidden="true">
                  <span className="org-node-dot" />
                </div>
                <div className="org-group-box">
                  <span className="org-group-pill">Assigned Below Admin</span>
                  <div className="org-employees-grid">
                    {directEmployeesUnderTop.map((emp) => {
                      const empOpen = countOpenTasks(emp.id);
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
                                <span className="badge badge-info">{emp.employeeCode}</span>
                              </div>
                              <div className="org-person-role">
                                {formatEmployeeRoleLabel(emp)}
                                {emp.department && emp.department !== "Unassigned"
                                  ? ` • ${emp.department}`
                                  : ""}
                              </div>
                            </div>
                          </div>
                          <div className="org-emp-foot">
                            <span
                              className={`badge ${empOpen > 0 ? "badge-warn" : "badge-success"}`}
                            >
                              {empOpen} open
                            </span>
                            {currentUserRole === "admin" && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInspectEmployee(emp);
                                }}
                              >
                                Edit / Assign
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            </div>
          ) : null}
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
