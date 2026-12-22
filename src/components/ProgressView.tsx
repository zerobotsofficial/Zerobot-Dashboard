"use client";

import {
  evaluateTaskPoints,
  formatEmployeeRoleLabel,
  type EmployeeItem,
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
  onSubmitTask: (taskId: string) => void;
}

function formatTeamLabel(name: string): string {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith("team") ? trimmed : `${trimmed} Team`;
}

export default function ProgressView({
  currentUserEmail,
  currentUserName,
  currentUserRole,
  employees,
  teams,
  tasks,
  onSubmitTask,
}: ProgressViewProps) {
  const normalizedEmail = currentUserEmail.trim().toLowerCase();
  const loggedInMember = employees.find((e) => e.email.toLowerCase() === normalizedEmail) ?? null;
  const employeeById = new Map(employees.map((e) => [e.id, e]));

  const directTasks = loggedInMember ? tasks.filter((t) => t.assigneeId === loggedInMember.id) : [];
  const myTasks =
    currentUserRole === "employee"
      ? directTasks
      : directTasks.length > 0
        ? directTasks
        : tasks;

  const myStats = myTasks.reduce(
    (acc, task) => {
      const pts = evaluateTaskPoints(task);
      acc.points += pts.totalPoints;
      acc.maxPoints += 20;
      if (pts.submitted) acc.submitted += 1;
      if (pts.onTime) acc.onTime += 1;
      return acc;
    },
    { points: 0, maxPoints: 0, submitted: 0, onTime: 0 }
  );

  const myCompletionPct = myTasks.length
    ? Math.round((myStats.submitted / myTasks.length) * 100)
    : 0;

  // Team-level progress & points
  const teamSummaries = teams.map((team) => {
    const teamTasks = tasks.filter((t) => {
      const taskTeam = t.team ?? employeeById.get(t.assigneeId)?.department;
      return taskTeam === team.name;
    });
    const stats = teamTasks.reduce(
      (acc, task) => {
        const pts = evaluateTaskPoints(task);
        acc.points += pts.totalPoints;
        if (pts.submitted) acc.submitted += 1;
        if (pts.onTime) acc.onTime += 1;
        return acc;
      },
      { points: 0, submitted: 0, onTime: 0 }
    );
    const pct = teamTasks.length ? Math.round((stats.submitted / teamTasks.length) * 100) : 0;
    return {
      team,
      total: teamTasks.length,
      submitted: stats.submitted,
      onTime: stats.onTime,
      points: stats.points,
      pct,
    };
  });

  // Leaderboard across verified org members (excluding System Admin)
  const memberLeaderboard = employees
    .filter((e) => e.verificationStatus === "verified" && e.role !== "admin")
    .map((emp) => {
      const empTasks = tasks.filter((t) => t.assigneeId === emp.id);
      let points = 0;
      let submitted = 0;
      let onTime = 0;
      for (const task of empTasks) {
        const pts = evaluateTaskPoints(task);
        points += pts.totalPoints;
        if (pts.submitted) submitted += 1;
        if (pts.onTime) onTime += 1;
      }
      return { emp, total: empTasks.length, submitted, onTime, points };
    })
    .sort((a, b) => b.points - a.points || b.onTime - a.onTime);

  return (
    <>
      {/* Points Rule Banner */}
      <section className="card">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2>Task Points &amp; On-Date Rewards</h2>
            <p className="card-sub">
              Submit assigned tasks on or before the due date to earn maximum team points
            </p>
          </div>
          <div className="chart-controls">
            <span className="badge badge-info">+10 pts Submitted</span>
            <span className="badge badge-success">+10 pts On-Date Bonus</span>
          </div>
        </div>
      </section>

      {/* Your Progress KPIs */}
      <section className="kpi-grid" aria-label="Your progress metrics">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Your Points</span>
            <span className="badge badge-info">Max {myStats.maxPoints}</span>
          </div>
          <div className="kpi-value">{myStats.points} pts</div>
          <div className="kpi-foot">{loggedInMember?.name ?? currentUserName}</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Tasks Submitted</span>
            <span className="badge badge-success">{myCompletionPct}%</span>
          </div>
          <div className="kpi-value">
            {myStats.submitted} / {myTasks.length}
          </div>
          <div className="progress-bar">
            <span style={{ width: `${myCompletionPct}%` }} />
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Done On Date</span>
            <span className="badge badge-success">+10 bonus each</span>
          </div>
          <div className="kpi-value">{myStats.onTime}</div>
          <div className="kpi-foot">Submitted on or before due date</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Team Points</span>
            <span className="badge badge-info">{teams.length} teams</span>
          </div>
          <div className="kpi-value">
            {teamSummaries.reduce((sum, item) => sum + item.points, 0)} pts
          </div>
          <div className="kpi-foot">Combined ZEROBOTS score</div>
        </div>
      </section>

      {/* Your Progress Table + Team Progress */}
      <section className="grid-two-col">
        <article className="card">
          <div className="card-header">
            <div>
              <h2>Your Progress &amp; Submissions</h2>
              <p className="card-sub">
                Submit pending tasks to lock in your submitted date and earn points
              </p>
            </div>
          </div>

          {myTasks.length === 0 ? (
            <div className="org-empty">No tasks assigned to you yet.</div>
          ) : (
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Due Date</th>
                    <th>Submitted</th>
                    <th>Points</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {myTasks.map((task) => {
                    const pts = evaluateTaskPoints(task);
                    return (
                      <tr key={task.id}>
                        <td>
                          <strong>{task.title}</strong>
                          <div className="card-sub">
                            Assigned by {task.assignedBy} • {task.team}
                          </div>
                        </td>
                        <td>{task.dueDate}</td>
                        <td>{pts.submitted ? task.submittedDate || "Today" : "Pending"}</td>
                        <td>
                          {pts.submitted ? (
                            <span className={`badge ${pts.onTime ? "badge-success" : "badge-info"}`}>
                              +{pts.totalPoints} pts {pts.onTime ? "(On Date)" : "(Late)"}
                            </span>
                          ) : (
                            <span className="badge badge-warn">0 / 20 pts</span>
                          )}
                        </td>
                        <td>
                          {pts.submitted ? (
                            <span className="badge badge-success">Submitted</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => onSubmitTask(task.id)}
                            >
                              Submit Task
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Team Progress</h2>
              <p className="card-sub">Completion &amp; points earned across teams</p>
            </div>
          </div>

          {teamSummaries.length === 0 ? (
            <div className="org-empty">No teams created yet.</div>
          ) : (
            <div className="task-list">
              {teamSummaries.map((item) => (
                <div key={item.team.id} className="task-card">
                  <div className="task-card-top">
                    <div>
                      <strong>{formatTeamLabel(item.team.name)}</strong>
                      <div className="card-sub">
                        {item.submitted}/{item.total} submitted • {item.onTime} on date
                      </div>
                    </div>
                    <span className="badge badge-info">{item.points} pts</span>
                  </div>
                  <div className="progress-bar">
                    <span style={{ width: `${item.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      {/* Team Member Points Leaderboard */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Team Points Leaderboard</h2>
            <p className="card-sub">Points awarded for completed and on-date task submissions</p>
          </div>
        </div>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Team Member</th>
                <th>Team</th>
                <th>Submitted</th>
                <th>On Date</th>
                <th>Total Points</th>
              </tr>
            </thead>
            <tbody>
              {memberLeaderboard.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <div className="org-empty">No verified members yet.</div>
                  </td>
                </tr>
              ) : (
                memberLeaderboard.map((row, idx) => (
                  <tr key={row.emp.id}>
                    <td>
                      <strong>#{idx + 1}</strong>
                    </td>
                    <td>
                      <strong>{row.emp.name}</strong>
                      <div className="card-sub">{formatEmployeeRoleLabel(row.emp)}</div>
                    </td>
                    <td>{row.emp.department}</td>
                    <td>
                      {row.submitted} / {row.total}
                    </td>
                    <td>{row.onTime}</td>
                    <td>
                      <span className="badge badge-success">{row.points} pts</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
