"use client";

import { useState } from "react";
import ReportsToOptions from "@/components/ReportsToOptions";
import {
  formatEmployeeRoleLabel,
  inferSystemRoleFromLabel,
  isPermanentAdminEmail,
  type DailyTaskLog,
  type DepartmentName,
  type EmployeeItem,
  type TeamItem,
  type VerificationStatus,
} from "@/lib/dashboard-data";
import type { SecurityPolicyState } from "@/lib/db";

interface AdminConsoleProps {
  employees: EmployeeItem[];
  teamLeads: EmployeeItem[];
  teams: TeamItem[];
  dailyLogs: DailyTaskLog[];
  enrolledTotpEmails: string[];
  allowedDomain: string;
  policy: SecurityPolicyState;
  onCreateTeam: (team: Omit<TeamItem, "id">) => void;
  onUpdateTeam: (teamId: string, patch: Partial<TeamItem>) => void;
  onDeleteTeam: (teamId: string, name: string) => void;
  onConfirmEmployee: (
    empId: string,
    patch: Partial<EmployeeItem>,
    message: string
  ) => void;
  onRejectEmployee: (empId: string, name: string) => void;
  onResetUserTotp: (email: string, name: string) => void;
  onOpenNewEmployee: () => void;
  onEditEmployee: (emp: EmployeeItem) => void;
  onTogglePolicy: (key: keyof SecurityPolicyState, message: string) => void;
  onRefresh?: () => void;
}

function formatTeamLabel(name: string): string {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith("team") ? trimmed : `${trimmed} Team`;
}

export default function AdminConsole({
  employees,
  teamLeads,
  teams,
  dailyLogs,
  enrolledTotpEmails,
  allowedDomain,
  policy,
  onCreateTeam,
  onUpdateTeam,
  onDeleteTeam,
  onConfirmEmployee,
  onRejectEmployee,
  onResetUserTotp,
  onOpenNewEmployee,
  onEditEmployee,
  onTogglePolicy,
  onRefresh,
}: AdminConsoleProps) {
  const pendingEmployees = employees.filter((e) => e.verificationStatus === "pending");
  const verifiedEmployees = employees.filter((e) => e.verificationStatus === "verified");
  const verifiedNonLeadEmployees = verifiedEmployees.filter((e) => e.role === "employee");

  const defaultLeadId =
    teamLeads.find((l) => l.role === "manager")?.id ?? teamLeads[0]?.id ?? "";

  const [draftLead, setDraftLead] = useState<Record<string, string>>({});
  const [draftDept, setDraftDept] = useState<Record<string, DepartmentName>>({});
  const [draftRole, setDraftRole] = useState<Record<string, string>>({});
  const [draftAccess, setDraftAccess] = useState<Record<string, EmployeeItem["role"]>>({});
  const [accountFilter, setAccountFilter] = useState<"all" | VerificationStatus>("all");

  const [showTeamForm, setShowTeamForm] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamLeadId, setNewTeamLeadId] = useState(defaultLeadId);
  const [newTeamDesc, setNewTeamDesc] = useState("");

  const filteredAccountRows = employees.filter(
    (e) => accountFilter === "all" || e.verificationStatus === accountFilter
  );

  const handleTeamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTeamName.trim();
    if (!trimmed) return;
    onCreateTeam({
      name: trimmed,
      leadId: newTeamLeadId || null,
      description: newTeamDesc.trim() || `${trimmed} team operations`,
    });
    setNewTeamName("");
    setNewTeamDesc("");
    setShowTeamForm(false);
  };

  return (
    <>
      {/* 1. Team Creation & Management */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Team Creation &amp; Management</h2>
            <p className="card-sub">
              Create teams and assign a Team Lead / Manager (automatically syncs Org Chart &amp; Team Tasks)
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowTeamForm((prev) => !prev)}
          >
            {showTeamForm ? "Close Form" : "+ Create New Team"}
          </button>
        </div>

        {showTeamForm && (
          <form className="task-card" style={{ marginBottom: "16px" }} onSubmit={handleTeamSubmit}>
            <div className="form-grid-two">
              <label className="form-group">
                <span>Team Name</span>
                <input
                  className="input-field"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="e.g. AI Vision, Hardware, QA"
                  required
                />
              </label>
              <label className="form-group">
                <span>Assign Team Lead / Manager</span>
                <select
                  className="input-field"
                  value={newTeamLeadId}
                  onChange={(e) => setNewTeamLeadId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  <optgroup label="Current Managers / Team Leads">
                    {teamLeads.map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.name} ({lead.title})
                      </option>
                    ))}
                  </optgroup>
                  {verifiedNonLeadEmployees.length > 0 && (
                    <optgroup label="Employees (Promotes to Team Lead)">
                      {verifiedNonLeadEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} — {formatEmployeeRoleLabel(emp)} (Promote to Team Lead)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            </div>
            <label className="form-group">
              <span>Team Focus / Description</span>
              <input
                className="input-field"
                value={newTeamDesc}
                onChange={(e) => setNewTeamDesc(e.target.value)}
                placeholder="e.g. Computer vision perception & sensor fusion"
              />
            </label>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowTeamForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Create Team
              </button>
            </div>
          </form>
        )}

        {teams.length === 0 ? (
          <div className="org-empty">
            No teams created yet. Click &ldquo;+ Create New Team&rdquo; to create your first team.
          </div>
        ) : (
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Team Name</th>
                  <th>Description</th>
                  <th>Team Manager</th>
                  <th>Members</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((team) => {
                  const memberCount = employees.filter(
                    (e) => e.department === team.name && e.verificationStatus === "verified"
                  ).length;
                  return (
                    <tr key={team.id}>
                      <td>
                        <strong>{formatTeamLabel(team.name)}</strong>
                      </td>
                      <td>
                        <span className="card-sub">{team.description}</span>
                      </td>
                      <td>
                        <select
                          className="compact-select"
                          value={team.leadId ?? ""}
                          aria-label={`Manager for ${team.name} Team`}
                          onChange={(e) =>
                            onUpdateTeam(team.id, { leadId: e.target.value || null })
                          }
                        >
                          <option value="">Unassigned</option>
                          <optgroup label="Current Managers / Team Leads">
                            {teamLeads.map((lead) => (
                              <option key={lead.id} value={lead.id}>
                                {lead.name}
                              </option>
                            ))}
                          </optgroup>
                          {verifiedNonLeadEmployees.length > 0 && (
                            <optgroup label="Employees (Promote to Team Lead)">
                              {verifiedNonLeadEmployees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} (Promote)
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </td>
                      <td>
                        <span className="badge badge-info">{memberCount} confirmed</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => onDeleteTeam(team.id, team.name)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. New Employee Registration Confirmations */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>New Employee Registration Confirmations</h2>
            <p className="card-sub">
              Confirm newly registered employees and assign their Manager to add them to the Org Chart
            </p>
          </div>
          <div className="chart-controls">
            <span className={`badge ${pendingEmployees.length > 0 ? "badge-warn" : "badge-success"}`}>
              {pendingEmployees.length} pending
            </span>
            {onRefresh && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
                ↻ Refresh
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewEmployee}>
              + Register Employee
            </button>
          </div>
        </div>

        {pendingEmployees.length === 0 ? (
          <div className="org-empty">
            All employee registrations are confirmed. Click &ldquo;+ Register Employee&rdquo; to add a
            new registration.
          </div>
        ) : (
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>New Employee</th>
                  <th>Team</th>
                  <th>Dashboard &amp; Account Role</th>
                  <th>Reports To</th>
                  <th>Confirmation</th>
                </tr>
              </thead>
              <tbody>
                {pendingEmployees.map((emp) => {
                  const chosenLead = draftLead[emp.id] ?? emp.reportsTo ?? defaultLeadId;
                  const chosenDept = draftDept[emp.id] ?? emp.department ?? "Unassigned";
                  const chosenRoleLabel =
                    draftRole[emp.id] ?? formatEmployeeRoleLabel(emp);
                  const chosenSystemRole =
                    draftAccess[emp.id] ??
                    (emp.role === "admin"
                      ? "admin"
                      : inferSystemRoleFromLabel(chosenRoleLabel));
                  const assignedLeadObj = employees.find((l) => l.id === chosenLead);

                  return (
                    <tr key={emp.id}>
                      <td>
                        <strong>
                          {emp.employeeCode} • {emp.name}
                        </strong>
                        <div className="card-sub">
                          {emp.email} • Joined {emp.joinedDate}
                        </div>
                      </td>
                      <td>
                        <select
                          className="compact-select"
                          value={chosenDept}
                          aria-label={`Team for ${emp.name}`}
                          onChange={(e) =>
                            setDraftDept((prev) => ({
                              ...prev,
                              [emp.id]: e.target.value,
                            }))
                          }
                        >
                          <option value="Unassigned">No Team (Unassigned)</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          <select
                            className="compact-select"
                            value={chosenSystemRole}
                            aria-label={`Dashboard access for ${emp.name}`}
                            onChange={(e) =>
                              setDraftAccess((prev) => ({
                                ...prev,
                                [emp.id]: e.target.value as EmployeeItem["role"],
                              }))
                            }
                          >
                            <option value="employee">Employee Dashboard</option>
                            <option value="manager">Manager Dashboard</option>
                            <option value="executive">Executive Dashboard</option>
                          </select>
                          <input
                            type="text"
                            className="compact-select"
                            style={{ minWidth: "150px" }}
                            value={chosenRoleLabel}
                            placeholder="Type role (e.g. CEO, Lead)"
                            aria-label={`Account role for ${emp.name}`}
                            onChange={(e) =>
                              setDraftRole((prev) => ({
                                ...prev,
                                [emp.id]: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </td>
                      <td>
                        <select
                          className="compact-select"
                          value={chosenLead}
                          aria-label={`Assign Manager for ${emp.name}`}
                          onChange={(e) =>
                            setDraftLead((prev) => ({ ...prev, [emp.id]: e.target.value }))
                          }
                        >
                          <ReportsToOptions employees={employees} excludeEmployeeId={emp.id} />
                        </select>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              onConfirmEmployee(
                                emp.id,
                                {
                                  verificationStatus: "verified",
                                  reportsTo: chosenLead || null,
                                  department: chosenDept,
                                  role: chosenSystemRole,
                                  roleLabel: chosenRoleLabel.trim() || "Employee",
                                  title:
                                    emp.title === "Team Member" && chosenRoleLabel.trim()
                                      ? chosenRoleLabel.trim()
                                      : emp.title,
                                },
                                `Confirmed ${emp.name} (${chosenRoleLabel.trim() || "Employee"}) under ${assignedLeadObj?.name ?? "Top Level"}`
                              )
                            }
                          >
                            Confirm &amp; Assign
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => onRejectEmployee(emp.id, emp.name)}
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Unified Employee Accounts, Positions, Verification & Reporting Lines */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Employee Accounts, Verification &amp; Reporting Lines</h2>
            <p className="card-sub">
              Manage account verification, team, position, Manager reporting, and Google Authenticator 2FA
            </p>
          </div>
          <select
            className="compact-select"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value as "all" | VerificationStatus)}
            aria-label="Filter employee accounts"
          >
            <option value="all">All Accounts ({employees.length})</option>
            <option value="verified">Verified ({verifiedEmployees.length})</option>
            <option value="pending">Pending ({pendingEmployees.length})</option>
            <option value="suspended">
              Suspended ({employees.filter((e) => e.verificationStatus === "suspended").length})
            </option>
          </select>
        </div>

        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Dashboard &amp; Role</th>
                <th>Team</th>
                <th>Reports To (Zerobots / Executive / Manager)</th>
                <th>Status &amp; 2FA</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAccountRows.map((emp) => {
                const hasEnrolledTotp = enrolledTotpEmails.includes(emp.email.toLowerCase());
                return (
                  <tr key={emp.id}>
                    <td>
                      <strong>{emp.name}</strong>
                      <div className="card-sub">
                        {emp.employeeCode} • {emp.email}
                      </div>
                    </td>
                    <td>
                      {!isPermanentAdminEmail(emp.email) ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          <input
                            type="text"
                            className="compact-select"
                            style={{ minWidth: "150px" }}
                            defaultValue={formatEmployeeRoleLabel(emp)}
                            key={`${emp.id}-${emp.roleLabel ?? emp.role}`}
                            placeholder="Type role (e.g. CEO, Lead)"
                            aria-label={`Account role label for ${emp.name}`}
                            onBlur={(e) => {
                              const nextLabel = e.target.value.trim() || "Employee";
                              if (nextLabel !== formatEmployeeRoleLabel(emp)) {
                                onConfirmEmployee(
                                  emp.id,
                                  { roleLabel: nextLabel },
                                  `Updated ${emp.name}'s role to ${nextLabel}`
                                );
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.currentTarget.blur();
                              }
                            }}
                          />
                          <select
                            className="compact-select"
                            value={emp.role}
                            aria-label={`Dashboard access for ${emp.name}`}
                            onChange={(e) => {
                              const nextRole = e.target.value as EmployeeItem["role"];
                              const currentLabel = formatEmployeeRoleLabel(emp).trim();
                              const isGenericLabel = ["", "Employee", "Manager", "Executive", "Admin"].includes(
                                currentLabel
                              );
                              const nextLabel =
                                nextRole === "executive"
                                  ? "Executive"
                                  : nextRole === "manager"
                                    ? "Manager"
                                    : nextRole === "admin"
                                      ? "Admin"
                                      : "Employee";
                              onConfirmEmployee(
                                emp.id,
                                {
                                  role: nextRole,
                                  ...(isGenericLabel ? { roleLabel: nextLabel } : {}),
                                },
                                `Updated ${emp.name} to ${
                                  nextRole === "executive"
                                    ? "Executive Dashboard"
                                    : nextRole === "manager"
                                      ? "Manager Dashboard"
                                      : nextRole === "admin"
                                        ? "Admin"
                                        : "Employee Dashboard"
                                }`
                              );
                            }}
                          >
                            <option value="employee">Employee Dashboard</option>
                            <option value="manager">Manager Dashboard</option>
                            <option value="executive">Executive Dashboard</option>
                            <option value="admin">Admin</option>
                          </select>
                        </div>
                      ) : (
                        <>
                          <div>{formatEmployeeRoleLabel(emp)}</div>
                          <div className="card-sub">Admin Console</div>
                        </>
                      )}
                    </td>
                    <td>
                      <select
                        className="compact-select"
                        value={emp.department}
                        aria-label={`Update team for ${emp.name}`}
                        onChange={(e) =>
                          onConfirmEmployee(
                            emp.id,
                            { department: e.target.value },
                            `Moved ${emp.name} to ${
                              e.target.value === "Unassigned"
                                ? "Unassigned"
                                : formatTeamLabel(e.target.value)
                            }`
                          )
                        }
                      >
                        <option value="Unassigned">No Team (Unassigned)</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {isPermanentAdminEmail(emp.email) ? (
                        <span className="card-sub">Top Level (Admin)</span>
                      ) : (
                        <select
                          className="compact-select"
                          value={emp.reportsTo ?? ""}
                          aria-label={`Reports To for ${emp.name}`}
                          onChange={(e) => {
                            const nextLeadId = e.target.value || null;
                            const nextLead = employees.find((l) => l.id === nextLeadId);
                            onConfirmEmployee(
                              emp.id,
                              { reportsTo: nextLeadId },
                              `${emp.name} now reports to ${nextLead?.name ?? "Top Level"}`
                            );
                          }}
                        >
                          <ReportsToOptions employees={employees} excludeEmployeeId={emp.id} />
                        </select>
                      )}
                    </td>
                    <td>
                      <div className="row-actions" style={{ flexWrap: "wrap" }}>
                        <span
                          className={`badge ${
                            emp.verificationStatus === "verified"
                              ? "badge-success"
                              : emp.verificationStatus === "pending"
                                ? "badge-warn"
                                : "badge-danger"
                          }`}
                        >
                          {emp.verificationStatus}
                        </span>
                        <button
                          type="button"
                          className={`btn btn-sm ${emp.twoFactorEnforced ? "btn-primary" : "btn-secondary"}`}
                          onClick={() =>
                            onConfirmEmployee(
                              emp.id,
                              { twoFactorEnforced: !emp.twoFactorEnforced },
                              `2FA ${!emp.twoFactorEnforced ? "required" : "optional"} for ${emp.name}`
                            )
                          }
                        >
                          {emp.twoFactorEnforced ? "2FA Req" : "2FA Opt"}
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="row-actions" style={{ flexWrap: "wrap" }}>
                        {isPermanentAdminEmail(emp.email) ? (
                          <span className="badge badge-info">Permanent Admin</span>
                        ) : emp.verificationStatus !== "verified" ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              onConfirmEmployee(
                                emp.id,
                                { verificationStatus: "verified" },
                                `Verified ${emp.name}`
                              )
                            }
                          >
                            Verify
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() =>
                              onConfirmEmployee(
                                emp.id,
                                { verificationStatus: "suspended" },
                                `Suspended ${emp.name}`
                              )
                            }
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEditEmployee(emp)}
                        >
                          Edit Info
                        </button>
                        {hasEnrolledTotp && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onResetUserTotp(emp.email, emp.name)}
                          >
                            Reset 2FA
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Team Daily Task Points Graphs */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Team Daily Task &amp; Points Graphs</h2>
            <p className="card-sub">
              Daily approved points (max 10 per task) and update volume across each team
            </p>
          </div>
          <span className="badge badge-info">{dailyLogs.length} total logs</span>
        </div>

        {teams.length === 0 && dailyLogs.length === 0 ? (
          <div className="org-empty">
            No teams or daily task updates yet. Once members post daily updates and upper hierarchy
            approves them, each team&apos;s daily points graph will appear here.
          </div>
        ) : (
          <div className="grid-two-col">
            {Array.from(
              new Set([
                ...teams.map((t) => t.name),
                ...dailyLogs.map((l) => l.team || "Unassigned"),
              ])
            ).map((teamName) => {
              const teamLogs = dailyLogs.filter(
                (l) => (l.team || "Unassigned") === teamName
              );
              const approvedLogs = teamLogs.filter((l) => l.status === "Approved");
              const pendingTeamLogs = teamLogs.filter((l) => l.status === "Pending Approval");
              const totalPoints = approvedLogs.reduce(
                (sum, l) => sum + Math.min(10, Math.max(0, l.points)),
                0
              );
              const avgScore =
                approvedLogs.length > 0
                  ? (totalPoints / approvedLogs.length).toFixed(1)
                  : "0.0";

              // Group approved points by date (last 6 dates)
              const dateMap = new Map<string, number>();
              teamLogs.forEach((l) => {
                const current = dateMap.get(l.date) ?? 0;
                const add = l.status === "Approved" ? Math.min(10, Math.max(0, l.points)) : 0;
                dateMap.set(l.date, current + add);
              });
              const dateEntries = Array.from(dateMap.entries())
                .sort((a, b) => a[0].localeCompare(b[0]))
                .slice(-6);
              const maxDayPts = Math.max(...dateEntries.map(([, v]) => v), 10);

              return (
                <article key={teamName} className="task-card">
                  <div className="task-card-top">
                    <div>
                      <strong>
                        {teamName === "Unassigned" ? "No Team (Unassigned)" : formatTeamLabel(teamName)}
                      </strong>
                      <div className="card-sub">
                        {approvedLogs.length} approved • {pendingTeamLogs.length} pending • Avg{" "}
                        {avgScore} / 10 pts
                      </div>
                    </div>
                    <span className="badge badge-success">{totalPoints} pts</span>
                  </div>

                  {dateEntries.length === 0 ? (
                    <div className="org-empty">No daily logs submitted for this team yet.</div>
                  ) : (
                    <div className="chart-wrap" style={{ minHeight: "130px", paddingTop: "10px" }}>
                      {dateEntries.map(([dateStr, pts]) => (
                        <div
                          key={dateStr}
                          className="bar-col"
                          title={`${dateStr}: ${pts} approved points`}
                        >
                          <span className="bar-val">{pts}</span>
                          <div
                            className="bar"
                            style={{
                              height: `${Math.max(10, Math.round((pts / maxDayPts) * 100))}%`,
                            }}
                          />
                          <span className="bar-label">{dateStr.slice(5)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Domain & Google Authenticator Policy */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Domain &amp; Google Authenticator Policy</h2>
            <p className="card-sub">Organization-wide access controls managed by admin</p>
          </div>
          <span className="badge badge-info">Admin Only</span>
        </div>
        <div className="policy-grid">
          <div className="policy-item">
            <strong>Allowed Domain</strong>
            <p>
              <code>@{allowedDomain}</code>
            </p>
            <div className="toggle-row">
              <span className="card-sub">Auto-provision employees</span>
              <button
                type="button"
                className={`btn btn-sm ${policy.autoProvisionDomain ? "btn-primary" : "btn-secondary"}`}
                onClick={() => onTogglePolicy("autoProvisionDomain", "Domain policy updated")}
              >
                {policy.autoProvisionDomain ? "Enabled" : "Disabled"}
              </button>
            </div>
          </div>

          <div className="policy-item">
            <strong>Google Authenticator (TOTP 2FA)</strong>
            <p>6-digit authenticator verification on login</p>
            <div className="toggle-row">
              <span className="card-sub">Require 2FA</span>
              <button
                type="button"
                className={`btn btn-sm ${policy.enforceMfa ? "btn-primary" : "btn-secondary"}`}
                onClick={() => onTogglePolicy("enforceMfa", "Google Authenticator policy updated")}
              >
                {policy.enforceMfa ? "Enforced" : "Optional"}
              </button>
            </div>
          </div>

          <div className="policy-item">
            <strong>Access Audit Logging</strong>
            <p>Track employee confirmations and Team Lead updates</p>
            <div className="toggle-row">
              <span className="card-sub">Audit stream</span>
              <button
                type="button"
                className={`btn btn-sm ${policy.auditLogs ? "btn-primary" : "btn-secondary"}`}
                onClick={() => onTogglePolicy("auditLogs", "Audit setting updated")}
              >
                {policy.auditLogs ? "Active" : "Paused"}
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
