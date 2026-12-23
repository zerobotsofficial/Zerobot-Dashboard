"use client";

import { useMemo, useState } from "react";
import {
  evaluateTaskPoints,
  type DailyTaskLog,
  type EmployeeItem,
  type SheetProgressRow,
  type SheetSyncConfig,
  type TaskItem,
  type TeamItem,
} from "@/lib/dashboard-data";
import type { EmployeeRole } from "@/types/next-auth";

interface ProgressViewProps {
  currentUserEmail: string;
  currentUserName: string;
  currentUserRole: EmployeeRole;
  employees: EmployeeItem[];
  teams: TeamItem[];
  tasks: TaskItem[];
  dailyLogs: DailyTaskLog[];
  sheetProgress: SheetProgressRow[];
  sheetConfig: SheetSyncConfig;
  syncingSheet: boolean;
  onRefreshSheet: () => void;
}

interface UnifiedProgressRecord {
  id: string;
  date: string;
  employeeKey: string;
  employeeName: string;
  employeeCode: string;
  employeeEmail: string;
  team: string;
  taskTitle: string;
  status: "Completed" | "In Progress" | "Pending";
  points: number;
  maxPoints: number;
}

function formatTeamLabel(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed === "Unassigned") return "General";
  return trimmed.toLowerCase().endsWith("team") ? trimmed : `${trimmed} Team`;
}

function RadialGauge({
  percent,
  label,
  size = 112,
  stroke = 10,
  color = "#00d4ff",
}: {
  percent: number;
  label: string;
  size?: number;
  stroke?: number;
  color?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="radial-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <div className="radial-center">
        <strong>{clamped}%</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

function AreaTrendChart({
  series,
  unit = "pts",
  color = "#00d4ff",
  emptyText = "No dated progress points yet.",
}: {
  series: Array<{ label: string; value: number; subtitle?: string }>;
  unit?: string;
  color?: string;
  emptyText?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (series.length === 0) {
    return <div className="org-empty">{emptyText}</div>;
  }

  const W = 520;
  const H = 185;
  const padL = 36;
  const padR = 20;
  const padT = 22;
  const padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const maxVal = Math.max(...series.map((s) => s.value), 10);

  const pts = series.map((item, idx) => {
    const x =
      series.length === 1
        ? padL + chartW / 2
        : padL + (idx / (series.length - 1)) * chartW;
    const y = padT + chartH - (item.value / maxVal) * chartH;
    return { ...item, x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padT + chartH} L ${pts[0].x} ${padT + chartH} Z`;
  const gradId = `areaGrad-${color.replace(/[^a-z0-9]/gi, "")}`;

  return (
    <div className="trend-svg-wrap">
      <svg className="trend-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Progress trend graph">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.34" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((ratio) => {
          const y = padT + chartH - ratio * chartH;
          const val = Math.round(maxVal * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 4"
              />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)">
                {val}
              </text>
            </g>
          );
        })}

        {series.length > 1 && <path d={areaPath} fill={`url(#${gradId})`} />}
        {series.length > 1 && (
          <path d={linePath} fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {pts.map((p, idx) => {
          const active = hoveredIdx === idx;
          return (
            <g
              key={`${p.label}-${idx}`}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={active ? 6.5 : 4.5}
                fill={color}
                stroke="var(--surface)"
                strokeWidth="2"
              />
              <text
                x={p.x}
                y={p.y - 10}
                textAnchor="middle"
                fontSize="10"
                fontWeight={active ? "700" : "600"}
                fill="var(--text)"
              >
                {p.value}
                {unit === "%" ? "%" : ""}
              </text>
              <text
                x={p.x}
                y={H - 8}
                textAnchor="middle"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
      {hoveredIdx !== null && pts[hoveredIdx] && (
        <div className="chart-footnote">
          <span>
            <strong>{pts[hoveredIdx].label}:</strong> {pts[hoveredIdx].value} {unit}
            {pts[hoveredIdx].subtitle ? ` — ${pts[hoveredIdx].subtitle}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

export default function ProgressView({
  currentUserEmail,
  currentUserRole,
  employees,
  teams,
  tasks,
  dailyLogs,
  sheetProgress,
  sheetConfig,
  syncingSheet,
  onRefreshSheet,
}: ProgressViewProps) {
  const normalizedEmail = currentUserEmail.trim().toLowerCase();
  const loggedInMember = employees.find((e) => e.email.toLowerCase() === normalizedEmail) ?? null;
  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>("all");
  const [selectedEmployeeKey, setSelectedEmployeeKey] = useState<string>("auto");
  const [empChartMetric, setEmpChartMetric] = useState<"points" | "completion">("points");
  const [teamChartMetric, setTeamChartMetric] = useState<"completion" | "points">("completion");

  const usingSpreadsheet = sheetProgress.length > 0;

  // Build unified read-only dataset from Spreadsheet (primary) or existing Tasks + DailyLogs (fallback)
  const allRecords = useMemo<UnifiedProgressRecord[]>(() => {
    if (sheetProgress.length > 0) {
      return sheetProgress.map((r) => ({
        id: r.id,
        date: r.date,
        employeeKey: (r.employeeEmail || r.employeeCode || r.employeeName).toLowerCase(),
        employeeName: r.employeeName,
        employeeCode: r.employeeCode,
        employeeEmail: r.employeeEmail.toLowerCase(),
        team: r.team || "General",
        taskTitle: r.taskTitle,
        status: r.status,
        points: r.points,
        maxPoints: r.maxPoints || 10,
      }));
    }

    const fromDaily: UnifiedProgressRecord[] = dailyLogs.map((l) => {
      const emp = employeeById.get(l.employeeId);
      return {
        id: l.id,
        date: l.date,
        employeeKey: (emp?.email || l.employeeCode || l.employeeName).toLowerCase(),
        employeeName: l.employeeName,
        employeeCode: l.employeeCode,
        employeeEmail: emp?.email.toLowerCase() ?? "",
        team: l.team === "Unassigned" ? "General" : l.team || "General",
        taskTitle: l.title,
        status:
          l.status === "Approved"
            ? "Completed"
            : l.status === "Needs Revision"
              ? "Pending"
              : "In Progress",
        points: l.status === "Approved" ? Math.min(10, Math.max(0, l.points)) : 0,
        maxPoints: 10,
      };
    });

    const fromTasks: UnifiedProgressRecord[] = tasks.map((t) => {
      const emp = employeeById.get(t.assigneeId);
      const evalPts = evaluateTaskPoints(t);
      return {
        id: t.id,
        date: t.submittedDate || t.dueDate || new Date().toISOString().slice(0, 10),
        employeeKey: (emp?.email || emp?.employeeCode || t.assigneeId).toLowerCase(),
        employeeName: emp?.name ?? "Team Member",
        employeeCode: emp?.employeeCode ?? "ZB-000",
        employeeEmail: emp?.email.toLowerCase() ?? "",
        team: t.team === "Unassigned" ? "General" : t.team || "General",
        taskTitle: t.title,
        status:
          t.status === "Done"
            ? "Completed"
            : t.status === "In Progress"
              ? "In Progress"
              : "Pending",
        points: Math.min(10, Math.round(evalPts.totalPoints / 2)),
        maxPoints: 10,
      };
    });

    return [...fromDaily, ...fromTasks];
  }, [sheetProgress, dailyLogs, tasks, employeeById]);

  // Role-scoped records
  const scopedRecords = useMemo(() => {
    if (currentUserRole === "employee" && loggedInMember) {
      const myKey = loggedInMember.email.toLowerCase();
      const myCode = loggedInMember.employeeCode.toLowerCase();
      const myTeam = loggedInMember.department;
      return allRecords.filter(
        (r) =>
          r.employeeEmail === myKey ||
          r.employeeCode.toLowerCase() === myCode ||
          (myTeam && myTeam !== "Unassigned" && r.team.toLowerCase() === myTeam.toLowerCase())
      );
    }
    return allRecords;
  }, [allRecords, currentUserRole, loggedInMember]);

  const availableTeams = useMemo(() => {
    const names = new Set<string>();
    teams.forEach((t) => names.add(t.name));
    scopedRecords.forEach((r) => names.add(r.team || "General"));
    return Array.from(names).filter(Boolean);
  }, [teams, scopedRecords]);

  const filteredRecords = useMemo(() => {
    if (selectedTeamFilter === "all") return scopedRecords;
    return scopedRecords.filter(
      (r) => r.team.toLowerCase() === selectedTeamFilter.toLowerCase()
    );
  }, [scopedRecords, selectedTeamFilter]);

  // Individual Employee Aggregations
  const employeeSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        code: string;
        email: string;
        team: string;
        total: number;
        completed: number;
        inProgress: number;
        pending: number;
        points: number;
        maxPoints: number;
        records: UnifiedProgressRecord[];
      }
    >();

    for (const r of filteredRecords) {
      const existing = map.get(r.employeeKey) ?? {
        key: r.employeeKey,
        name: r.employeeName,
        code: r.employeeCode,
        email: r.employeeEmail,
        team: r.team,
        total: 0,
        completed: 0,
        inProgress: 0,
        pending: 0,
        points: 0,
        maxPoints: 0,
        records: [],
      };
      existing.total += 1;
      if (r.status === "Completed") existing.completed += 1;
      else if (r.status === "In Progress") existing.inProgress += 1;
      else existing.pending += 1;
      existing.points += r.points;
      existing.maxPoints += r.maxPoints;
      existing.records.push(r);
      map.set(r.employeeKey, existing);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        completionPct: item.total ? Math.round((item.completed / item.total) * 100) : 0,
        avgScore: item.total ? Number((item.points / item.total).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.points - a.points || b.completionPct - a.completionPct);
  }, [filteredRecords]);

  // Resolve active spotlight employee
  const activeEmployee = useMemo(() => {
    if (employeeSummaries.length === 0) return null;
    if (selectedEmployeeKey !== "auto") {
      const found = employeeSummaries.find((e) => e.key === selectedEmployeeKey);
      if (found) return found;
    }
    if (loggedInMember) {
      const selfFound = employeeSummaries.find(
        (e) =>
          e.email === loggedInMember.email.toLowerCase() ||
          e.code.toLowerCase() === loggedInMember.employeeCode.toLowerCase()
      );
      if (selfFound) return selfFound;
    }
    return employeeSummaries[0];
  }, [employeeSummaries, selectedEmployeeKey, loggedInMember]);

  const individualTrendSeries = useMemo(() => {
    if (!activeEmployee) return [];
    const byDate = new Map<string, { points: number; completed: number; total: number }>();
    for (const r of activeEmployee.records) {
      const curr = byDate.get(r.date) ?? { points: 0, completed: 0, total: 0 };
      curr.points += r.points;
      curr.total += 1;
      if (r.status === "Completed") curr.completed += 1;
      byDate.set(r.date, curr);
    }
    return Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-7)
      .map(([dateStr, d]) => ({
        label: dateStr.length >= 10 ? dateStr.slice(5) : dateStr,
        value: d.points,
        subtitle: `${d.completed}/${d.total} tasks completed`,
      }));
  }, [activeEmployee]);

  // Team-Wise Aggregations
  const teamSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        team: string;
        total: number;
        completed: number;
        inProgress: number;
        pending: number;
        points: number;
        maxPoints: number;
        members: Set<string>;
      }
    >();

    availableTeams.forEach((t) => {
      map.set(t, {
        team: t,
        total: 0,
        completed: 0,
        inProgress: 0,
        pending: 0,
        points: 0,
        maxPoints: 0,
        members: new Set(),
      });
    });

    for (const r of scopedRecords) {
      const tName = r.team || "General";
      const existing = map.get(tName) ?? {
        team: tName,
        total: 0,
        completed: 0,
        inProgress: 0,
        pending: 0,
        points: 0,
        maxPoints: 0,
        members: new Set<string>(),
      };
      existing.total += 1;
      if (r.status === "Completed") existing.completed += 1;
      else if (r.status === "In Progress") existing.inProgress += 1;
      else existing.pending += 1;
      existing.points += r.points;
      existing.maxPoints += r.maxPoints;
      existing.members.add(r.employeeKey);
      map.set(tName, existing);
    }

    return Array.from(map.values())
      .map((t) => ({
        ...t,
        memberCount: t.members.size,
        completionPct: t.total ? Math.round((t.completed / t.total) * 100) : 0,
        avgScore: t.total ? Number((t.points / t.total).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.points - a.points || b.completionPct - a.completionPct);
  }, [availableTeams, scopedRecords]);

  // Team Daily Trend Series (respects team filter)
  const teamDailyTrend = useMemo(() => {
    const byDate = new Map<string, { points: number; completed: number; total: number }>();
    for (const r of filteredRecords) {
      const curr = byDate.get(r.date) ?? { points: 0, completed: 0, total: 0 };
      curr.points += r.points;
      curr.total += 1;
      if (r.status === "Completed") curr.completed += 1;
      byDate.set(r.date, curr);
    }
    return Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-7)
      .map(([dateStr, d]) => ({
        label: dateStr.length >= 10 ? dateStr.slice(5) : dateStr,
        value: d.points,
        subtitle: `${d.completed}/${d.total} completed`,
      }));
  }, [filteredRecords]);

  // Overall KPI metrics
  const overall = useMemo(() => {
    const total = filteredRecords.length;
    const completed = filteredRecords.filter((r) => r.status === "Completed").length;
    const totalPoints = filteredRecords.reduce((s, r) => s + r.points, 0);
    const completionPct = total ? Math.round((completed / total) * 100) : 0;
    const avgScore = total ? (totalPoints / total).toFixed(1) : "0.0";
    return { total, completed, totalPoints, completionPct, avgScore };
  }, [filteredRecords]);

  const maxEmpPoints = Math.max(...employeeSummaries.map((e) => e.points), 10);
  const maxTeamBar = Math.max(
    ...teamSummaries.map((t) => (teamChartMetric === "points" ? t.points : t.completionPct)),
    10
  );

  return (
    <>
      {/* Live Spreadsheet / Slack Sync Status Strip (Read-only, zero manual data entry) */}
      <section className="progress-sync-bar" aria-label="Spreadsheet sync status">
        <div className="progress-sync-meta">
          <span className="status-dot" />
          <strong>
            {usingSpreadsheet
              ? `Live Spreadsheet Active (${sheetConfig.lastSource || "Slack / Excel"})`
              : "Awaiting Spreadsheet Sync via Slack / Excel"}
          </strong>
          {sheetConfig.lastFileName && (
            <span className="badge badge-info">{sheetConfig.lastFileName}</span>
          )}
          <span className="card-sub">
            {sheetConfig.lastSyncedAt
              ? `Last synced: ${new Date(sheetConfig.lastSyncedAt).toLocaleString()}`
              : "Connect your Excel / Google Sheet or Slack channel in Admin Console"}
          </span>
        </div>

        <div className="chart-controls">
          <select
            className="compact-select"
            value={selectedTeamFilter}
            onChange={(e) => setSelectedTeamFilter(e.target.value)}
            aria-label="Filter progress graphs by team"
          >
            <option value="all">All Teams</option>
            {availableTeams.map((t) => (
              <option key={t} value={t}>
                {formatTeamLabel(t)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={syncingSheet}
            onClick={onRefreshSheet}
          >
            {syncingSheet ? "Syncing..." : "↻ Sync Latest Sheet"}
          </button>
        </div>
      </section>

      {/* Top Visual KPI Summary */}
      <section className="kpi-grid" aria-label="Progress overview metrics">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Overall Completion</span>
            <span className="badge badge-success">
              {overall.completed}/{overall.total}
            </span>
          </div>
          <div className="kpi-value">{overall.completionPct}%</div>
          <div className="progress-bar">
            <span style={{ width: `${overall.completionPct}%` }} />
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Points Awarded</span>
            <span className="badge badge-info">Avg {overall.avgScore} / 10</span>
          </div>
          <div className="kpi-value">{overall.totalPoints} pts</div>
          <div className="kpi-foot">Auto-calculated from spreadsheet</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Tracked Employees</span>
            <span className="badge badge-info">Individual</span>
          </div>
          <div className="kpi-value">{employeeSummaries.length}</div>
          <div className="kpi-foot">Click any bar to inspect trend</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active Teams</span>
            <span className="badge badge-success">Team View</span>
          </div>
          <div className="kpi-value">{teamSummaries.length}</div>
          <div className="kpi-foot">
            {sheetConfig.slackChannel ? `Slack: ${sheetConfig.slackChannel}` : "Live sync enabled"}
          </div>
        </div>
      </section>

      {/* SECTION 1: INDIVIDUAL EMPLOYEE PROGRESS & TASKS GRAPHS */}
      <section className="grid-two-col" aria-label="Individual employee progress graphs">
        {/* 1A: Individual Employee Spotlight + Radial Donut + Daily Trend */}
        <article className="card">
          <div className="progress-section-title">
            <div>
              <h2>Individual Employee Progress</h2>
              <p className="card-sub">
                Task completion gauge, status breakdown &amp; daily score trend
              </p>
            </div>
            {employeeSummaries.length > 0 && (
              <select
                className="compact-select"
                value={activeEmployee?.key ?? ""}
                onChange={(e) => setSelectedEmployeeKey(e.target.value)}
                aria-label="Select employee for individual progress graph"
              >
                {employeeSummaries.map((emp) => (
                  <option key={emp.key} value={emp.key}>
                    {emp.name} ({emp.code})
                  </option>
                ))}
              </select>
            )}
          </div>

          {!activeEmployee ? (
            <div className="org-empty">
              No individual progress data synced yet. Upload or update your Excel sheet via Slack
              to populate individual graphs automatically.
            </div>
          ) : (
            <>
              <div className="spotlight-grid">
                <RadialGauge
                  percent={activeEmployee.completionPct}
                  label="Completed"
                  color="#00d4ff"
                />
                <div className="spotlight-stats">
                  <div>
                    <strong>
                      {activeEmployee.name} ({activeEmployee.code})
                    </strong>
                    <div className="card-sub">
                      {formatTeamLabel(activeEmployee.team)} •{" "}
                      <strong>{activeEmployee.points} pts</strong> (Avg {activeEmployee.avgScore} / 10)
                    </div>
                  </div>

                  <div className="stacked-bar" aria-label="Individual task status distribution">
                    <div
                      className="stacked-seg-done"
                      style={{
                        width: `${activeEmployee.total ? (activeEmployee.completed / activeEmployee.total) * 100 : 0}%`,
                      }}
                      title={`Completed: ${activeEmployee.completed}`}
                    />
                    <div
                      className="stacked-seg-prog"
                      style={{
                        width: `${activeEmployee.total ? (activeEmployee.inProgress / activeEmployee.total) * 100 : 0}%`,
                      }}
                      title={`In Progress: ${activeEmployee.inProgress}`}
                    />
                    <div
                      className="stacked-seg-pend"
                      style={{
                        width: `${activeEmployee.total ? (activeEmployee.pending / activeEmployee.total) * 100 : 0}%`,
                      }}
                      title={`Pending: ${activeEmployee.pending}`}
                    />
                  </div>

                  <div className="chart-legend">
                    <span>
                      <i className="legend-dot" style={{ background: "#00d4ff" }} />
                      Completed ({activeEmployee.completed})
                    </span>
                    <span>
                      <i className="legend-dot" style={{ background: "#f59e0b" }} />
                      In Progress ({activeEmployee.inProgress})
                    </span>
                    <span>
                      <i className="legend-dot" style={{ background: "#94a3b8" }} />
                      Pending ({activeEmployee.pending})
                    </span>
                  </div>
                </div>
              </div>

              <AreaTrendChart
                series={individualTrendSeries}
                unit="pts"
                color="#00d4ff"
                emptyText="No dated entries for this employee yet."
              />
            </>
          )}
        </article>

        {/* 1B: All Employees Comparison Horizontal Bar Graph */}
        <article className="card">
          <div className="progress-section-title">
            <div>
              <h2>Employee Performance Comparison</h2>
              <p className="card-sub">Click any employee bar to inspect their individual trend</p>
            </div>
            <div className="segmented" role="tablist" aria-label="Employee graph metric">
              <button
                type="button"
                className={empChartMetric === "points" ? "active" : ""}
                onClick={() => setEmpChartMetric("points")}
              >
                Points
              </button>
              <button
                type="button"
                className={empChartMetric === "completion" ? "active" : ""}
                onClick={() => setEmpChartMetric("completion")}
              >
                Completion %
              </button>
            </div>
          </div>

          {employeeSummaries.length === 0 ? (
            <div className="org-empty">
              No employee progress records synced yet.
            </div>
          ) : (
            <div className="hbar-list">
              {employeeSummaries.map((emp) => {
                const isSelected = activeEmployee?.key === emp.key;
                const widthPct =
                  empChartMetric === "points"
                    ? Math.max(6, Math.round((emp.points / maxEmpPoints) * 100))
                    : Math.max(4, emp.completionPct);

                return (
                  <div
                    key={emp.key}
                    className={`hbar-row ${isSelected ? "selected" : ""}`}
                    onClick={() => setSelectedEmployeeKey(emp.key)}
                  >
                    <div className="hbar-top">
                      <span>
                        <strong>{emp.name}</strong>{" "}
                        <span className="card-sub">
                          ({emp.code} • {formatTeamLabel(emp.team)})
                        </span>
                      </span>
                      <span className="badge badge-info">
                        {empChartMetric === "points"
                          ? `${emp.points} pts`
                          : `${emp.completionPct}% (${emp.completed}/${emp.total})`}
                      </span>
                    </div>
                    <div className="hbar-track">
                      <div className="hbar-fill" style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>

      {/* SECTION 2: TEAM-WISE TASK PROGRESS & PERFORMANCE GRAPHS */}
      <section className="grid-two-col" aria-label="Team-wise progress graphs">
        {/* 2A: Team Performance Column Bar Chart */}
        <article className="card">
          <div className="progress-section-title">
            <div>
              <h2>Team-Wise Task Performance</h2>
              <p className="card-sub">Click any team column to filter the entire Progress view</p>
            </div>
            <div className="segmented" role="tablist" aria-label="Team chart metric">
              <button
                type="button"
                className={teamChartMetric === "completion" ? "active" : ""}
                onClick={() => setTeamChartMetric("completion")}
              >
                Completion %
              </button>
              <button
                type="button"
                className={teamChartMetric === "points" ? "active" : ""}
                onClick={() => setTeamChartMetric("points")}
              >
                Total Points
              </button>
            </div>
          </div>

          {teamSummaries.length === 0 ? (
            <div className="org-empty">No teams or spreadsheet team data available yet.</div>
          ) : (
            <div className="chart-wrap">
              {teamSummaries.map((team) => {
                const value = teamChartMetric === "points" ? team.points : team.completionPct;
                const isSelected = selectedTeamFilter.toLowerCase() === team.team.toLowerCase();
                return (
                  <div
                    key={team.team}
                    className={`bar-col ${isSelected ? "selected" : ""}`}
                    onClick={() =>
                      setSelectedTeamFilter(isSelected ? "all" : team.team)
                    }
                    title={`${formatTeamLabel(team.team)}: ${team.completed}/${team.total} tasks • ${team.points} pts`}
                  >
                    <span className="bar-val">
                      {value}
                      {teamChartMetric === "completion" ? "%" : ""}
                    </span>
                    <div
                      className="bar"
                      style={{
                        height: `${Math.max(10, Math.round((value / maxTeamBar) * 100))}%`,
                      }}
                    />
                    <span className="bar-label">{team.team}</span>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        {/* 2B: Team-Wise Daily Points Trend */}
        <article className="card">
          <div className="progress-section-title">
            <div>
              <h2>
                {selectedTeamFilter === "all"
                  ? "All Teams Daily Points Trend"
                  : `${formatTeamLabel(selectedTeamFilter)} Daily Trend`}
              </h2>
              <p className="card-sub">
                Daily points progression synced automatically from the spreadsheet
              </p>
            </div>
            <span className="badge badge-success">{overall.totalPoints} pts total</span>
          </div>

          <AreaTrendChart
            series={teamDailyTrend}
            unit="pts"
            color="#10b981"
            emptyText="No dated team progress points synced yet."
          />
        </article>
      </section>

      {/* SECTION 3: TEAM-WISE VISUAL BREAKDOWN CARDS */}
      <section className="card" aria-label="Team breakdown visual cards">
        <div className="progress-section-title">
          <div>
            <h2>Team Progress Visual Breakdown</h2>
            <p className="card-sub">
              Completion ring, task status bar, and average score for every team
            </p>
          </div>
          <span className="badge badge-info">{teamSummaries.length} teams</span>
        </div>

        {teamSummaries.length === 0 ? (
          <div className="org-empty">
            No teams to display yet. Update your spreadsheet via Slack or create teams in Admin
            Console.
          </div>
        ) : (
          <div className="team-visual-grid">
            {teamSummaries.map((team) => {
              const isSelected = selectedTeamFilter.toLowerCase() === team.team.toLowerCase();
              return (
                <div
                  key={team.team}
                  className={`team-visual-card ${isSelected ? "selected" : ""}`}
                  onClick={() => setSelectedTeamFilter(isSelected ? "all" : team.team)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                    <RadialGauge
                      percent={team.completionPct}
                      label="Done"
                      size={78}
                      stroke={8}
                      color="#00d4ff"
                    />
                    <div>
                      <strong>{formatTeamLabel(team.team)}</strong>
                      <div className="card-sub">
                        {team.memberCount} members • {team.completed}/{team.total} tasks
                      </div>
                      <div style={{ marginTop: "4px" }}>
                        <span className="badge badge-success">{team.points} pts</span>{" "}
                        <span className="badge badge-info">Avg {team.avgScore}/10</span>
                      </div>
                    </div>
                  </div>

                  <div className="stacked-bar">
                    <div
                      className="stacked-seg-done"
                      style={{
                        width: `${team.total ? (team.completed / team.total) * 100 : 0}%`,
                      }}
                    />
                    <div
                      className="stacked-seg-prog"
                      style={{
                        width: `${team.total ? (team.inProgress / team.total) * 100 : 0}%`,
                      }}
                    />
                    <div
                      className="stacked-seg-pend"
                      style={{
                        width: `${team.total ? (team.pending / team.total) * 100 : 0}%`,
                      }}
                    />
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
