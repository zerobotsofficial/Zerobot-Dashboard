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

function ClassicPortrait({
  emp,
  colorIndex,
}: {
  emp: EmployeeItem;
  colorIndex: number;
}) {
  if (emp.photoUrl) {
    return (
      <img
        src={emp.photoUrl}
        alt={emp.name}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    );
  }
  const bgColors = ["#0ea5e9", "#ec4899", "#10b981", "#f59e0b", "#06b6d4"];
  const bg = bgColors[colorIndex % bgColors.length];
  const isFemale = emp.gender === "female";

  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <rect width="64" height="64" fill={bg} />
      <path d="M12 64 C14 48 50 48 52 64 Z" fill="#1e293b" />
      <polygon points="27,49 37,49 32,60" fill="#f8fafc" />
      {!isFemale && <polygon points="30.5,51 33.5,51 32.8,61 31.2,61" fill="#00d4ff" />}
      <rect x="28" y="40" width="8" height="10" rx="4" fill="#eab38f" />
      <circle cx="32" cy="30" r="12" fill="#f3c3a1" />
      {isFemale ? (
        <path
          d="M19 31 C19 15 45 15 45 31 L47 45 C43 42 41 36 41 30 C36 27 28 27 23 30 C23 36 21 42 17 45 Z"
          fill="#2d1b14"
        />
      ) : (
        <path
          d="M20 27 C20 15 44 15 44 27 C39 22 25 22 20 27 Z"
          fill="#271c19"
        />
      )}
      <circle cx="27.5" cy="30" r="1.5" fill="#1f2937" />
      <circle cx="36.5" cy="30" r="1.5" fill="#1f2937" />
      <path d="M28 35 Q32 38 36 35" stroke="#9a4e3b" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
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

  const renderPersonCard = (emp: EmployeeItem, _isRoot: boolean, colorIdx = 0) => {
    const isSelf = emp.email.toLowerCase() === normalizedUserEmail;
    const openCount = countOpenTasks(emp.id);
    const parentName = emp.reportsTo
      ? confirmedById.get(emp.reportsTo)?.name ?? "Top Level"
      : "Top Level";

    return (
      <div
        key={emp.id}
        className={`classic-node-wrap ${
          selectedLeadId === emp.id || isSelf ? "selected" : ""
        }`}
      >
        <div className="classic-avatar-ring">
          <div className="classic-avatar-inner">
            <ClassicPortrait emp={emp} colorIndex={colorIdx} />
          </div>
        </div>

        <div
          className="classic-pill-card"
          onClick={() => {
            if (emp.role === "manager" || emp.role === "executive") {
              onSelectLead(selectedLeadId === emp.id ? "all" : emp.id);
            } else {
              onInspectEmployee(emp);
            }
          }}
        >
          <div className="classic-pill-name">
            <span>{emp.name}</span>
            <span className="badge badge-info">{emp.employeeCode}</span>
            {isSelf && <span className="badge badge-success">You</span>}
          </div>
          <div className="classic-pill-role">{formatEmployeeRoleLabel(emp)}</div>
          <div className="classic-pill-divider" />
          <div className="classic-pill-meta">
            {emp.department && emp.department !== "Unassigned" ? `${emp.department} • ` : ""}
            Reports to: <strong>{parentName}</strong>
            <div>{openCount} open tasks</div>
          </div>

          {(currentUserRole === "admin" || canAssignTo(emp)) && (
            <div className="classic-pill-actions">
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
      </div>
    );
  };

  const renderTreeNode = (
    node: EmployeeItem,
    isRoot: boolean,
    visited: Set<string>,
    colorIdx = 0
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

        {renderPersonCard(node, isRoot, colorIdx)}

        {branchChildren.length > 0 && (
          <>
            <div className="org-bus-stem" aria-hidden="true">
              <span className="org-node-dot" />
            </div>
            <div
              className={`org-managers-row ${branchChildren.length > 1 ? "has-bus" : ""}`}
            >
              {branchChildren.map((child, idx) =>
                renderTreeNode(child, false, nextVisited, colorIdx + idx + 1)
              )}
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
                {leafEmployees.map((emp, leafIdx) => renderPersonCard(emp, false, colorIdx + leafIdx + 2))}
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
                {rootNodes.map((root, idx) => renderTreeNode(root, true, new Set(), idx))}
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
