"use client";

import type { DailyTaskLog, TeamItem } from "@/lib/dashboard-data";

function formatTeamLabel(name: string): string {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith("team") ? trimmed : `${trimmed} Team`;
}

export default function TeamDailyGraphs({
  teams,
  dailyLogs,
}: {
  teams: TeamItem[];
  dailyLogs: DailyTaskLog[];
}) {
  const teamNames = Array.from(
    new Set([...teams.map((t) => t.name), ...dailyLogs.map((l) => l.team || "Unassigned")])
  );

  return (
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

      {teamNames.length === 0 && dailyLogs.length === 0 ? (
        <div className="org-empty">
          No teams or daily task updates yet. Once members post daily updates and upper hierarchy
          approves them, each team&apos;s daily points graph will appear here.
        </div>
      ) : (
        <div className="grid-two-col">
          {teamNames.map((teamName) => {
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
              approvedLogs.length > 0 ? (totalPoints / approvedLogs.length).toFixed(1) : "0.0";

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
                      {teamName === "Unassigned"
                        ? "No Team (Unassigned)"
                        : formatTeamLabel(teamName)}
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
  );
}
