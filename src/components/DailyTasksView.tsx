"use client";

import { useMemo, useState } from "react";
import TeamDailyGraphs from "@/components/TeamDailyGraphs";
import type { DailyTaskLog, EmployeeItem, TeamItem } from "@/lib/dashboard-data";
import type { EmployeeRole } from "@/types/next-auth";

interface DailyTasksViewProps {
  currentUserEmail: string;
  currentUserName: string;
  currentUserRole: EmployeeRole;
  employees: EmployeeItem[];
  teams: TeamItem[];
  dailyLogs: DailyTaskLog[];
  onCreateLog: (log: DailyTaskLog) => void;
  onUpdateLog: (logId: string, patch: Partial<DailyTaskLog>, message: string) => void;
  onDeleteLog: (logId: string) => void;
}

export default function DailyTasksView({
  currentUserEmail,
  currentUserName,
  currentUserRole,
  employees,
  teams,
  dailyLogs,
  onCreateLog,
  onUpdateLog,
  onDeleteLog,
}: DailyTasksViewProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const normalizedEmail = currentUserEmail.trim().toLowerCase();
  const loggedInMember = employees.find((e) => e.email.toLowerCase() === normalizedEmail) ?? null;
  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const [logDate, setLogDate] = useState(todayIso);
  const [title, setTitle] = useState("");
  const [workUpdate, setWorkUpdate] = useState("");
  const [selectedTeam, setSelectedTeam] = useState(
    loggedInMember?.department ?? teams[0]?.name ?? "Unassigned"
  );
  const [filterMode, setFilterMode] = useState<"all" | "mine" | "pending">("all");
  const [draftPoints, setDraftPoints] = useState<Record<string, number>>({});
  const [draftNote, setDraftNote] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editUpdate, setEditUpdate] = useState("");

  // Upper hierarchy check: direct manager/executive, any executive (for managers/employees), or admin. Never self-approve.
  const canApproveLog = (log: DailyTaskLog): boolean => {
    if (loggedInMember && log.employeeId === loggedInMember.id) return false;
    if (currentUserRole === "admin") return true;
    const submitter = employeeById.get(log.employeeId);
    if (!submitter) return false;
    if (currentUserRole === "executive") {
      return submitter.role === "manager" || submitter.role === "employee" || submitter.reportsTo === loggedInMember?.id;
    }
    if (currentUserRole === "manager" && loggedInMember) {
      return submitter.reportsTo === loggedInMember.id;
    }
    return false;
  };

  const myLogs = useMemo(() => {
    if (!loggedInMember) return [];
    return dailyLogs.filter((l) => l.employeeId === loggedInMember.id);
  }, [dailyLogs, loggedInMember]);

  const approvalQueue = useMemo(() => {
    return dailyLogs.filter((l) => canApproveLog(l) && l.status === "Pending Approval");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyLogs, loggedInMember, currentUserRole, employeeById]);

  const visibleLogs = useMemo(() => {
    return dailyLogs.filter((l) => {
      const isMine = loggedInMember ? l.employeeId === loggedInMember.id : false;
      const canReview = canApproveLog(l);
      if (currentUserRole === "employee" && !isMine) return false;
      if (currentUserRole === "manager" && !isMine && !canReview) return false;
      if (filterMode === "mine") return isMine;
      if (filterMode === "pending") return l.status === "Pending Approval";
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyLogs, loggedInMember, currentUserRole, filterMode, employeeById]);

  const myApprovedPoints = myLogs
    .filter((l) => l.status === "Approved")
    .reduce((sum, l) => sum + Math.min(10, Math.max(0, l.points)), 0);

  const todayApprovedPoints = myLogs
    .filter((l) => l.date === todayIso && l.status === "Approved")
    .reduce((sum, l) => sum + Math.min(10, Math.max(0, l.points)), 0);

  const handlePostDailyTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !workUpdate.trim()) return;
    const newLog: DailyTaskLog = {
      id: `dl-${Date.now()}`,
      date: logDate,
      employeeId: loggedInMember?.id ?? currentUserEmail,
      employeeName: loggedInMember?.name ?? currentUserName,
      employeeCode: loggedInMember?.employeeCode ?? "ZB-000",
      team: loggedInMember?.department ?? selectedTeam ?? "Unassigned",
      title: title.trim(),
      workUpdate: workUpdate.trim(),
      status: "Pending Approval",
      points: 0,
      reviewerId: null,
      reviewerName: null,
      reviewNote: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    onCreateLog(newLog);
    setTitle("");
    setWorkUpdate("");
  };

  if (currentUserRole === "admin") {
    return <TeamDailyGraphs teams={teams} dailyLogs={dailyLogs} />;
  }

  return (
    <>
      {/* KPI Summary */}
      <section className="kpi-grid" aria-label="Daily task metrics">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Today&apos;s Daily Points</span>
            <span className="badge badge-success">Max 10 / task</span>
          </div>
          <div className="kpi-value">{todayApprovedPoints} pts</div>
          <div className="kpi-foot">Approved by upper hierarchy</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Daily Points</span>
            <span className="badge badge-info">{myLogs.length} logs</span>
          </div>
          <div className="kpi-value">{myApprovedPoints} pts</div>
          <div className="kpi-foot">Cumulative daily work score</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Awaiting Your Approval</span>
            <span className={`badge ${approvalQueue.length > 0 ? "badge-warn" : "badge-success"}`}>
              Review
            </span>
          </div>
          <div className="kpi-value">{approvalQueue.length}</div>
          <div className="kpi-foot">Award 0–10 pts based on work</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Team Logs</span>
            <span className="badge badge-info">Active</span>
          </div>
          <div className="kpi-value">{dailyLogs.length}</div>
          <div className="kpi-foot">Tracked across all teams</div>
        </div>
      </section>

      {/* Post Daily Task Form */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Post Daily Task &amp; Work Update</h2>
            <p className="card-sub">
              Log your daily tasks and updates for upper hierarchy approval (max 10 points per task)
            </p>
          </div>
          <span className="badge badge-info">Max 10 Points / Daily Task</span>
        </div>

        <form className="modal-form" onSubmit={handlePostDailyTask}>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Date</span>
              <input
                type="date"
                className="input-field"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                required
              />
            </label>
            <label className="form-group">
              <span>Team</span>
              <select
                className="input-field"
                value={loggedInMember?.department ?? selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                disabled={Boolean(loggedInMember)}
              >
                <option value="Unassigned">No Team (Unassigned)</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="form-group">
            <span>Daily Task Title</span>
            <input
              type="text"
              className="input-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Calibrated motor controller PID loop & ran Bay 2 test"
              required
            />
          </label>

          <label className="form-group">
            <span>Daily Work Update / Details</span>
            <textarea
              className="input-field"
              rows={3}
              value={workUpdate}
              onChange={(e) => setWorkUpdate(e.target.value)}
              placeholder="Summarize completed deliverables, blockers resolved, and metrics..."
              required
            />
          </label>

          <div className="modal-footer">
            <button type="submit" className="btn btn-primary">
              Submit Daily Update
            </button>
          </div>
        </form>
      </section>

      {/* Upper Hierarchy Approval & Logs */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Daily Task Updates &amp; Hierarchy Approvals</h2>
            <p className="card-sub">
              {currentUserRole === "employee"
                ? "Track your submitted daily tasks, feedback, and awarded points"
                : "Review reports below you, approve updates, and award up to 10 points per task"}
            </p>
          </div>
          <div className="segmented" role="tablist" aria-label="Filter daily logs">
            <button
              type="button"
              className={filterMode === "all" ? "active" : ""}
              onClick={() => setFilterMode("all")}
            >
              All Visible
            </button>
            <button
              type="button"
              className={filterMode === "mine" ? "active" : ""}
              onClick={() => setFilterMode("mine")}
            >
              My Updates
            </button>
            <button
              type="button"
              className={filterMode === "pending" ? "active" : ""}
              onClick={() => setFilterMode("pending")}
            >
              Pending ({approvalQueue.length})
            </button>
          </div>
        </div>

        {visibleLogs.length === 0 ? (
          <div className="org-empty">
            No daily task updates in this view yet. Post your first daily task above!
          </div>
        ) : (
          <div className="task-list">
            {visibleLogs.map((log) => {
              const isMine = loggedInMember ? log.employeeId === loggedInMember.id : false;
              const reviewerEligible = canApproveLog(log);
              const scoreDraft = draftPoints[log.id] ?? (log.points > 0 ? log.points : 10);
              const noteDraft = draftNote[log.id] ?? log.reviewNote ?? "";
              const isEditing = editingId === log.id;

              return (
                <div key={log.id} className="task-card">
                  <div className="task-card-top">
                    <div>
                      <strong>
                        {log.date} • {log.title}
                      </strong>
                      <div className="card-sub">
                        {log.employeeName} ({log.employeeCode}) •{" "}
                        {log.team === "Unassigned" ? "No Team" : log.team}
                      </div>
                    </div>
                    <div className="row-actions">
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

                  {isEditing ? (
                    <div className="modal-form" style={{ marginTop: "6px" }}>
                      <input
                        className="input-field"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                      <textarea
                        className="input-field"
                        rows={2}
                        value={editUpdate}
                        onChange={(e) => setEditUpdate(e.target.value)}
                      />
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            onUpdateLog(
                              log.id,
                              {
                                title: editTitle.trim() || log.title,
                                workUpdate: editUpdate.trim() || log.workUpdate,
                                status: "Pending Approval",
                              },
                              "Updated daily task & resubmitted for approval"
                            );
                            setEditingId(null);
                          }}
                        >
                          Save Update
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p style={{ margin: "4px 0", fontSize: "0.88rem" }}>{log.workUpdate}</p>
                  )}

                  {log.reviewNote && (
                    <div className="card-sub">
                      <strong>Feedback ({log.reviewerName ?? "Reviewer"}):</strong> {log.reviewNote}
                    </div>
                  )}

                  <div className="task-card-meta">
                    <div className="row-actions" style={{ flexWrap: "wrap" }}>
                      {isMine && log.status !== "Approved" && !isEditing && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setEditingId(log.id);
                            setEditTitle(log.title);
                            setEditUpdate(log.workUpdate);
                          }}
                        >
                          Edit Update
                        </button>
                      )}
                      {isMine && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => onDeleteLog(log.id)}
                        >
                          Delete
                        </button>
                      )}
                    </div>

                    {reviewerEligible && (
                      <div className="row-actions" style={{ flexWrap: "wrap" }}>
                        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8rem" }}>
                          <span>Points (0–10):</span>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            className="compact-select"
                            style={{ width: "68px" }}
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
                          style={{ minWidth: "160px" }}
                          placeholder="Approval note (optional)"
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
                            onUpdateLog(
                              log.id,
                              {
                                status: "Approved",
                                points: awarded,
                                reviewerId: loggedInMember?.id ?? currentUserEmail,
                                reviewerName: loggedInMember?.name ?? currentUserName,
                                reviewNote: noteDraft.trim(),
                                reviewedAt: new Date().toISOString(),
                              },
                              `Approved "${log.title}" (+${awarded} pts)`
                            );
                          }}
                        >
                          Approve &amp; Award {Math.min(10, Math.max(0, scoreDraft))} pts
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            onUpdateLog(
                              log.id,
                              {
                                status: "Needs Revision",
                                points: 0,
                                reviewerId: loggedInMember?.id ?? currentUserEmail,
                                reviewerName: loggedInMember?.name ?? currentUserName,
                                reviewNote: noteDraft.trim() || "Please update and resubmit.",
                                reviewedAt: new Date().toISOString(),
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
            })}
          </div>
        )}
      </section>
    </>
  );
}
