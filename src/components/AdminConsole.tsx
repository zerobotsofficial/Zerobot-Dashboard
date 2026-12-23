"use client";

import { useEffect, useState } from "react";
import ReportsToOptions from "@/components/ReportsToOptions";
import {
  formatEmployeeRoleLabel,
  inferSystemRoleFromLabel,
  isPermanentAdminEmail,
  type DepartmentName,
  type EmployeeItem,
  type SheetProgressRow,
  type SheetSyncConfig,
  type TeamItem,
  type VerificationStatus,
} from "@/lib/dashboard-data";
import type { SecurityPolicyState } from "@/lib/db";

interface AdminConsoleProps {
  employees: EmployeeItem[];
  teamLeads: EmployeeItem[];
  teams: TeamItem[];
  sheetConfig: SheetSyncConfig;
  onSheetUpdated: (rows: SheetProgressRow[], config: SheetSyncConfig) => void;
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
  sheetConfig,
  onSheetUpdated,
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

  // Spreadsheet & Slack Auto-Sync state
  const [sheetUrlInput, setSheetUrlInput] = useState(sheetConfig.sheetUrl ?? "");
  const [slackChannelInput, setSlackChannelInput] = useState(
    sheetConfig.slackChannel ?? "#daily-progress"
  );
  const [autoSyncInput, setAutoSyncInput] = useState(sheetConfig.autoSyncMinutes ?? 5);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetFeedback, setSheetFeedback] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    setSheetUrlInput(sheetConfig.sheetUrl ?? "");
    setSlackChannelInput(sheetConfig.slackChannel ?? "#daily-progress");
    setAutoSyncInput(sheetConfig.autoSyncMinutes ?? 5);
  }, [sheetConfig.sheetUrl, sheetConfig.slackChannel, sheetConfig.autoSyncMinutes]);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/progress-sheet/slack`
      : "/api/progress-sheet/slack";

  const handleSaveAndSyncSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setSheetBusy(true);
    setSheetFeedback(null);
    try {
      const res = await fetch("/api/progress-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetUrl: sheetUrlInput.trim(),
          slackChannel: slackChannelInput.trim() || "#daily-progress",
          autoSyncMinutes: Number(autoSyncInput) || 5,
          syncNow: Boolean(sheetUrlInput.trim()),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        rows?: SheetProgressRow[];
        config?: SheetSyncConfig;
        error?: string;
      };
      if (!res.ok) {
        setSheetFeedback(data.error ?? "Could not save spreadsheet configuration.");
        return;
      }
      if (data.config) {
        onSheetUpdated(Array.isArray(data.rows) ? data.rows : [], data.config);
      }
      setSheetFeedback(
        sheetUrlInput.trim()
          ? `Synced ${Array.isArray(data.rows) ? data.rows.length : 0} rows from spreadsheet.`
          : "Spreadsheet & Slack settings saved."
      );
    } catch {
      setSheetFeedback("Network error while syncing spreadsheet.");
    } finally {
      setSheetBusy(false);
    }
  };

  const handleUploadSpreadsheet = async (file: File | null) => {
    if (!file) return;
    setSheetBusy(true);
    setSheetFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/progress-sheet", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        rows?: SheetProgressRow[];
        config?: SheetSyncConfig;
        error?: string;
      };
      if (!res.ok) {
        setSheetFeedback(data.error ?? "Could not parse uploaded spreadsheet.");
        return;
      }
      if (data.config && Array.isArray(data.rows)) {
        onSheetUpdated(data.rows, data.config);
        setSheetFeedback(`Imported ${data.rows.length} rows from "${file.name}".`);
      }
    } catch {
      setSheetFeedback("Failed to upload spreadsheet.");
    } finally {
      setSheetBusy(false);
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      window.setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setCopiedWebhook(false);
    }
  };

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

      {/* 4. Progress Spreadsheet & Slack Auto-Sync */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Progress Spreadsheet &amp; Slack Auto-Sync</h2>
            <p className="card-sub">
              Connect an Excel / Google Sheet or Slack channel — the Progress tab updates its graphs automatically with zero manual entry
            </p>
          </div>
          <span className={`badge ${sheetConfig.lastRowCount > 0 ? "badge-success" : "badge-info"}`}>
            {sheetConfig.lastRowCount > 0
              ? `${sheetConfig.lastRowCount} rows synced`
              : "Awaiting first sync"}
          </span>
        </div>

        <form onSubmit={handleSaveAndSyncSheet} className="task-card" style={{ marginBottom: "14px" }}>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Live Spreadsheet URL (Excel .xlsx / Google Sheets / OneDrive / CSV)</span>
              <input
                type="url"
                className="input-field"
                value={sheetUrlInput}
                onChange={(e) => setSheetUrlInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/... or https://.../progress.xlsx"
              />
            </label>
            <div className="form-grid-two">
              <label className="form-group">
                <span>Slack Channel</span>
                <input
                  type="text"
                  className="input-field"
                  value={slackChannelInput}
                  onChange={(e) => setSlackChannelInput(e.target.value)}
                  placeholder="#daily-progress"
                />
              </label>
              <label className="form-group">
                <span>Auto-Sync (mins)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  className="input-field"
                  value={autoSyncInput}
                  onChange={(e) => setAutoSyncInput(Number(e.target.value) || 5)}
                />
              </label>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              marginTop: "10px",
            }}
          >
            <div className="row-actions" style={{ flexWrap: "wrap" }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={sheetBusy}>
                {sheetBusy ? "Syncing..." : "Save & Sync Now"}
              </button>
              <a
                href="/api/progress-sheet?template=xlsx"
                download="zerobots-progress-template.xlsx"
                className="btn btn-secondary btn-sm"
              >
                ↓ Download Excel Template (.xlsx)
              </a>
              <label className="btn btn-secondary btn-sm" style={{ cursor: "pointer" }}>
                ↑ Upload Excel / CSV
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: "none" }}
                  disabled={sheetBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    void handleUploadSpreadsheet(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
            <div className="card-sub">
              {sheetConfig.lastSyncedAt
                ? `Last synced ${new Date(sheetConfig.lastSyncedAt).toLocaleString()} (${sheetConfig.lastSource ?? "Spreadsheet"}${sheetConfig.lastFileName ? ` • ${sheetConfig.lastFileName}` : ""})`
                : "Upload a sheet, paste a live link, or post an Excel file in Slack."}
            </div>
          </div>

          {(sheetFeedback || sheetConfig.lastError) && (
            <div
              className="card-sub"
              style={{
                marginTop: "10px",
                color: sheetConfig.lastError ? "var(--danger, #e11d48)" : "var(--accent)",
                fontWeight: 600,
              }}
            >
              {sheetFeedback ?? `Last sync error: ${sheetConfig.lastError}`}
            </div>
          )}
        </form>

        <div className="policy-grid">
          <div className="policy-item" style={{ gridColumn: "1 / -1" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <div>
                <strong>Slack Auto-Sync Webhook Endpoint</strong>
                <p className="card-sub" style={{ marginTop: "4px" }}>
                  Point Slack Events API (<code>file_shared</code> / <code>message.channels</code>), Slack Workflow, or Zapier/Make to this URL. Uploading or updating an Excel/CSV file in Slack automatically updates the Progress graphs.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyWebhook}
              >
                {copiedWebhook ? "✓ Copied URL" : "Copy Webhook URL"}
              </button>
            </div>
            <div style={{ marginTop: "8px" }}>
              <code style={{ wordBreak: "break-all" }}>{webhookUrl}</code>
            </div>
          </div>
        </div>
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
