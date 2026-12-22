"use client";

import { useState, type ReactNode } from "react";
import IsometricOrgChart from "@/components/IsometricOrgChart";
import {
  formatEmployeeRoleLabel,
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
  const [viewMode, setViewMode] = useState<"isometric" | "classic">("isometric");
  const [isoSelectedId, setIsoSelectedId] = useState<string | null>(null);
  const departmentFilters: Array<"all" | DepartmentName> = ["all", ...teams.map((t) => t.name)];

  const confirmedEmployees = employees.filter(
    (e) => e.verificationStatus === "verified" && e.role !== "admin"
  );
  const pendingCount = employees.filter((e) => e.verificationStatus === "pending").length;
  const normalizedUserEmail = currentUserEmail.trim().toLowerCase();
  const loggedInMember = confirmedEmployees.find(
    (e) => e.email.toLowerCase() === normalizedUserEmail
  );

  const confirmedById = new Map(confirmedEmployees.map((e) => [e.id, e]));

  const hasDeptMatchInSubtree = (
    empId: string,
    seen = new Set<string>()
  ): boolean => {
    if (activeDept === "all") return true;
    if (seen.has(empId)) return false;
    seen.add(empId);
    const emp = confirmedById.get(empId);
    if (!emp) return false;
    if (emp.department === activeDept) return true;
    return confirmedEmployees.some(
      (child) => child.reportsTo === empId && hasDeptMatchInSubtree(child.id, seen)
    );
  };

  const getDirectChildren = (parentId: string) =>
    confirmedEmployees.filter(
      (e) =>
        e.reportsTo === parentId &&
        e.id !== parentId &&
        hasDeptMatchInSubtree(e.id)
    );

  // Root nodes: verified non-admin members whose reportsTo is empty, points to System Admin, or is not in confirmed non-admin map
  const rootNodes =
    selectedLeadId !== "all"
      ? confirmedEmployees.filter((e) => e.id === selectedLeadId && hasDeptMatchInSubtree(e.id))
      : confirmedEmployees.filter(
          (e) =>
            (!e.reportsTo || !confirmedById.has(e.reportsTo)) &&
            hasDeptMatchInSubtree(e.id)
        );

  const countOpenTasks = (empId: string) =>
    tasks.filter((t) => t.assigneeId === empId && t.status !== "Done").length;

  const canAssignTo = (target: EmployeeItem): boolean => {
    if (target.role === "admin") return false;
    if (currentUserRole === "admin" || currentUserRole === "executive") {
      return true;
    }
    if (currentUserRole === "manager") {
      if (loggedInMember && loggedInMember.role === "manager") {
        return target.reportsTo === loggedInMember.id;
      }
      return target.role === "employee";
    }
    return false;
  };

  const renderPersonCard = (emp: EmployeeItem, isRoot: boolean) => {
    const isSelf = emp.email.toLowerCase() === normalizedUserEmail;
    const openCount = countOpenTasks(emp.id);
    const parentName = emp.reportsTo
      ? confirmedById.get(emp.reportsTo)?.name ?? "Top Level"
      : "Top Level";
    const cardVariant = isRoot
      ? "org-person-ceo"
      : emp.role === "employee" && getDirectChildren(emp.id).length === 0
        ? "org-person-employee"
        : "org-person-manager";

    return (
      <div
        className={`org-person-card ${cardVariant} ${
          selectedLeadId === emp.id || isSelf ? "selected" : ""
        }`}
        onClick={() => {
          if (emp.role === "manager" || emp.role === "executive") {
            onSelectLead(selectedLeadId === emp.id ? "all" : emp.id);
          } else {
            onInspectEmployee(emp);
          }
        }}
      >
        <div className="org-person-main">
          <div className="avatar">{getInitials(emp.name)}</div>
          <div className="org-person-text">
            <div className="org-person-name">
              {emp.name}
              <span className="badge badge-info">{emp.employeeCode}</span>
              {isSelf && <span className="badge badge-success">You</span>}
            </div>
            <div className="org-person-role">
              {formatEmployeeRoleLabel(emp)}
              {emp.department && emp.department !== "Unassigned" ? ` • ${emp.department}` : ""}
            </div>
            <div className="org-person-role">
              Reports to: <strong>{parentName}</strong>
            </div>
          </div>
          <span className={`badge ${openCount > 0 ? "badge-warn" : "badge-info"}`}>
            {openCount} tasks
          </span>
        </div>

        {(currentUserRole === "admin" || canAssignTo(emp)) && (
          <div className="org-card-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onInspectEmployee(emp);
              }}
            >
              {currentUserRole === "admin" ? "Edit / Assign" : "Profile"}
            </button>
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
        )}
      </div>
    );
  };

  const renderTreeNode = (
    node: EmployeeItem,
    isRoot: boolean,
    visited: Set<string>
  ): ReactNode => {
    if (visited.has(node.id)) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(node.id);

    const children = getDirectChildren(node.id).filter((c) => !nextVisited.has(c.id));
    const branchChildren = children.filter(
      (c) =>
        c.role === "executive" ||
        c.role === "manager" ||
        getDirectChildren(c.id).length > 0
    );
    const leafEmployees = children.filter(
      (c) => c.role === "employee" && getDirectChildren(c.id).length === 0
    );

    const leafGroupLabel =
      activeDept !== "all"
        ? activeDept
        : node.department && node.department !== "Unassigned"
          ? node.department
          : "Direct Team";

    return (
      <div key={node.id} className="org-manager-column">
        {!isRoot && (
          <div className="org-drop-line" aria-hidden="true">
            <span className="org-node-dot" />
          </div>
        )}

        {renderPersonCard(node, isRoot)}

        {branchChildren.length > 0 && (
          <>
            <div className="org-bus-stem" aria-hidden="true">
              <span className="org-node-dot" />
            </div>
            <div
              className={`org-managers-row ${branchChildren.length > 1 ? "has-bus" : ""}`}
            >
              {branchChildren.map((child) => renderTreeNode(child, false, nextVisited))}
            </div>
          </>
        )}

        {leafEmployees.length > 0 && (
          <>
            <div className="org-dashed-drop" aria-hidden="true">
              <span className="org-node-dot" />
            </div>
            <div className="org-group-box">
              <span className="org-group-pill">{leafGroupLabel}</span>
              <div className="org-employees-grid">
                {leafEmployees.map((emp) => {
                  const empOpen = countOpenTasks(emp.id);
                  const empSelf = emp.email.toLowerCase() === normalizedUserEmail;
                  return (
                    <div
                      key={emp.id}
                      className={`org-person-card org-person-employee ${empSelf ? "selected" : ""}`}
                      onClick={() => onInspectEmployee(emp)}
                    >
                      <div className="org-person-main">
                        <div className="avatar avatar-sm">{getInitials(emp.name)}</div>
                        <div className="org-person-text">
                          <div className="org-person-name">
                            {emp.name}
                            <span className="badge badge-info">{emp.employeeCode}</span>
                            {empSelf && <span className="badge badge-success">You</span>}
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
                        <div className="row-actions">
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
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="org-canvas">
      <div className="iso-org-header">
        <span className="card-sub">
          {viewMode === "isometric"
            ? "Interactive 3D isometric chart — hover or click any member to inspect reporting lines"
            : "Classic hierarchical tree view"}
        </span>
        <div className="segmented" role="tablist" aria-label="Org chart style">
          <button
            type="button"
            className={viewMode === "isometric" ? "active" : ""}
            onClick={() => setViewMode("isometric")}
          >
            Isometric 3D
          </button>
          <button
            type="button"
            className={viewMode === "classic" ? "active" : ""}
            onClick={() => setViewMode("classic")}
          >
            Classic Tree
          </button>
        </div>
      </div>

      <div className="org-canvas-body">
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

        {viewMode === "isometric" ? (
          <IsometricOrgChart
            employees={employees}
            allConfirmedById={confirmedById}
            rootNodes={rootNodes}
            getDirectChildren={getDirectChildren}
            countOpenTasks={countOpenTasks}
            canAssignTo={canAssignTo}
            currentUserEmail={currentUserEmail}
            currentUserRole={currentUserRole}
            selectedId={isoSelectedId}
            onSelectId={(id) => setIsoSelectedId((curr) => (curr === id ? null : id))}
            onInspectEmployee={onInspectEmployee}
            onAssignTask={onAssignTask}
          />
        ) : (
          <div className="org-diagram">
            {rootNodes.length === 0 ? (
              <div className="org-empty" style={{ marginTop: "12px", textAlign: "center" }}>
                No organization members in the chart yet. Assign Executives, Managers, or Employees via
                &ldquo;+ Assign People to Org&rdquo; or Admin Console.
              </div>
            ) : (
              <div className={`org-managers-row ${rootNodes.length > 1 ? "has-bus" : ""}`}>
                {rootNodes.map((root) => renderTreeNode(root, true, new Set()))}
              </div>
            )}
          </div>
        )}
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
