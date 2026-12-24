"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminConsole from "@/components/AdminConsole";
import {
  AssignOrgMemberModal,
  AssignTaskModal,
  EditEmployeeModal,
  EditMyProfileModal,
  EditTaskModal,
  NewAnnouncementModal,
  NewEmployeeModal,
  NewProjectModal,
} from "@/components/DashboardModals";
import OrgChart from "@/components/OrgChart";
import ProgressView from "@/components/ProgressView";
import ProjectsView, { type ProjectSortField } from "@/components/ProjectsView";
import TeamTasksAccordion from "@/components/TeamTasksAccordion";
import {
  DEFAULT_SHEET_CONFIG,
  evaluateTaskPoints,
  formatEmployeeRoleLabel,
  formatShortDate,
  type AnnouncementItem,
  type DailyTaskLog,
  type DepartmentName,
  type EmployeeItem,
  type ProjectItem,
  type SheetProgressRow,
  type SheetSyncConfig,
  type TaskItem,
  type TeamItem,
} from "@/lib/dashboard-data";
import type { DashboardSnapshot, SecurityPolicyState } from "@/lib/db";
import type { EmployeeRole } from "@/types/next-auth";

type SectionId =
  | "overview"
  | "org"
  | "tasks"
  | "progress"
  | "projects"
  | "announcements"
  | "admin";
type ChartMetric = "velocity" | "progress";

interface DashboardClientProps {
  user: {
    name: string;
    email: string;
    role: EmployeeRole;
    department: string;
    totpEnrolled: boolean;
  };
  allowedDomain: string;
  initialSnapshot: DashboardSnapshot;
  enrolledTotpEmails: string[];
  onSignOut: () => Promise<void>;
}

export default function DashboardClient({
  user,
  allowedDomain,
  initialSnapshot,
  enrolledTotpEmails: initialEnrolledEmails,
  onSignOut,
}: DashboardClientProps) {
  const router = useRouter();
  const [section, setSection] = useState<SectionId>("overview");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [selectedLeadId, setSelectedLeadId] = useState("all");
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState("all");
  const [taskStatusFilter, setTaskStatusFilter] = useState("all");
  const [sortField, setSortField] = useState<ProjectSortField>("progress");
  const [sortAsc, setSortAsc] = useState(false);
  const [chartMetric, setChartMetric] = useState<ChartMetric>("velocity");
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Admin-only dashboard view switcher (lets Admin preview Executive / Manager / Employee views)
  const isRealAdmin = user.role === "admin";
  const [previewRole, setPreviewRole] = useState<EmployeeRole>("admin");
  const [previewMemberId, setPreviewMemberId] = useState<string>("");

  // Shared server-backed state
  const [projects, setProjects] = useState<ProjectItem[]>(initialSnapshot.projects);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(
    initialSnapshot.announcements
  );
  const [employees, setEmployees] = useState<EmployeeItem[]>(initialSnapshot.employees);
  const [tasks, setTasks] = useState<TaskItem[]>(initialSnapshot.tasks);
  const [teams, setTeams] = useState<TeamItem[]>(initialSnapshot.teams);
  const [dailyLogs, setDailyLogs] = useState<DailyTaskLog[]>(initialSnapshot.dailyLogs ?? []);
  const [sheetProgress, setSheetProgress] = useState<SheetProgressRow[]>(
    initialSnapshot.sheetProgress ?? []
  );
  const [sheetConfig, setSheetConfig] = useState<SheetSyncConfig>(
    initialSnapshot.sheetConfig ?? DEFAULT_SHEET_CONFIG
  );
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [policy, setPolicy] = useState<SecurityPolicyState>(initialSnapshot.policy);
  const [acksByEmail, setAcksByEmail] = useState<Record<string, string[]>>(
    initialSnapshot.acksByEmail ?? {}
  );
  const [enrolledTotpEmails, setEnrolledTotpEmails] =
    useState<string[]>(initialEnrolledEmails);

  // Modals & notifications
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [showNewAnnouncementModal, setShowNewAnnouncementModal] = useState(false);
  const [showNewEmployeeModal, setShowNewEmployeeModal] = useState(false);
  const [showAssignOrgModal, setShowAssignOrgModal] = useState(false);
  const [taskModalAssigneeId, setTaskModalAssigneeId] = useState<string | null>(null);
  const [taskModalTeam, setTaskModalTeam] = useState<DepartmentName>(
    initialSnapshot.teams[0]?.name ?? "Unassigned"
  );
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(null);
  const [showMyProfileModal, setShowMyProfileModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const userEmailKey = user.email.trim().toLowerCase();
  const ackedIds = acksByEmail[userEmailKey] ?? [];

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2600);
  };

  const persistPatch = (patch: Partial<DashboardSnapshot>) => {
    void fetch("/api/dashboard", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }).catch(() => {
      notify("Could not sync changes to server");
    });
  };

  const refreshFromServer = async () => {
    const res = await fetch("/api/dashboard", { cache: "no-store" });
    if (!res.ok) return;
    const snap = (await res.json()) as DashboardSnapshot;
    setProjects(snap.projects);
    setAnnouncements(snap.announcements);
    setEmployees(snap.employees);
    setTasks(snap.tasks);
    setTeams(snap.teams);
    setDailyLogs(snap.dailyLogs ?? []);
    setSheetProgress(snap.sheetProgress ?? []);
    setSheetConfig(snap.sheetConfig ?? DEFAULT_SHEET_CONFIG);
    setPolicy(snap.policy);
    setAcksByEmail(snap.acksByEmail ?? {});
  };

  const handleRefreshSheet = async (force = true) => {
    setSyncingSheet(true);
    try {
      const res = await fetch(`/api/progress-sheet${force ? "?refresh=1" : ""}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        rows?: SheetProgressRow[];
        config?: SheetSyncConfig;
        warning?: string;
      };
      if (Array.isArray(data.rows)) setSheetProgress(data.rows);
      if (data.config) setSheetConfig(data.config);
      if (force) {
        if (data.warning) {
          notify(`Sheet sync warning: ${data.warning}`);
        } else {
          notify(
            `Progress synced (${Array.isArray(data.rows) ? data.rows.length : 0} spreadsheet rows)`
          );
        }
      }
    } catch {
      if (force) notify("Could not refresh spreadsheet right now");
    } finally {
      setSyncingSheet(false);
    }
  };

  useEffect(() => {
    const handleFocus = () => {
      void refreshFromServer();
    };
    window.addEventListener("focus", handleFocus);
    const intervalId = window.setInterval(() => {
      void refreshFromServer();
    }, 8000);
    return () => {
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(intervalId);
    };
  }, []);

  const activeRole: EmployeeRole = isRealAdmin ? previewRole : user.role;
  const isPreviewing = isRealAdmin && previewRole !== "admin";

  const canManage =
    activeRole === "admin" || activeRole === "executive" || activeRole === "manager";
  const isAdmin = activeRole === "admin";
  const isTeamLead = activeRole === "manager";

  const loggedInMember = useMemo(() => {
    return employees.find((e) => e.email.toLowerCase() === userEmailKey) ?? null;
  }, [employees, userEmailKey]);

  const previewCandidates = useMemo(() => {
    if (!isPreviewing) return [];
    return employees.filter(
      (e) => e.role === previewRole && e.verificationStatus === "verified"
    );
  }, [employees, isPreviewing, previewRole]);

  const activeMember = useMemo(() => {
    if (!isPreviewing) return loggedInMember;
    const chosen = previewCandidates.find((e) => e.id === previewMemberId);
    return chosen ?? previewCandidates[0] ?? loggedInMember;
  }, [isPreviewing, previewCandidates, previewMemberId, loggedInMember]);

  const activeEmail = activeMember?.email ?? user.email;
  const activeName = activeMember?.name ?? user.name;

  const handleSelectPreviewRole = (nextRole: EmployeeRole) => {
    setPreviewRole(nextRole);
    setTaskAssigneeFilter("all");
    if (nextRole !== "admin") {
      const firstMatch = employees.find(
        (e) => e.role === nextRole && e.verificationStatus === "verified"
      );
      setPreviewMemberId(firstMatch?.id ?? "");
      if (section === "admin") {
        setSection("overview");
      }
      notify(
        `Viewing ${nextRole.charAt(0).toUpperCase() + nextRole.slice(1)} Dashboard${
          firstMatch ? ` (${firstMatch.name})` : ""
        }`
      );
    } else {
      setPreviewMemberId("");
      notify("Returned to Admin Dashboard");
    }
  };

  const initials = useMemo(() => {
    return (
      user.name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("") || "ZB"
    );
  }, [user.name]);

  const query = search.trim().toLowerCase();

  const teamLeads = useMemo(
    () =>
      employees.filter(
        (e) => e.role === "manager" || e.role === "executive" || e.role === "admin"
      ),
    [employees]
  );

  const canAssignTo = (target: EmployeeItem): boolean => {
    if (target.verificationStatus !== "verified" || target.role === "admin") return false;
    if (activeRole === "admin" || activeRole === "executive") {
      return true;
    }
    if (activeRole === "manager") {
      if (activeMember && activeMember.role === "manager") {
        return target.reportsTo === activeMember.id;
      }
      return target.role === "employee";
    }
    return false;
  };

  const assignableEmployees = useMemo(
    () => employees.filter((emp) => canAssignTo(emp)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [employees, activeRole, activeMember]
  );

  const employeeById = useMemo(() => {
    const map = new Map<string, EmployeeItem>();
    employees.forEach((emp) => map.set(emp.id, emp));
    return map;
  }, [employees]);

  const kpis = useMemo(() => {
    const avgProgress = projects.length
      ? Math.round(projects.reduce((sum, p) => sum + p.progress, 0) / projects.length)
      : 0;
    const pendingVerificationCount = employees.filter((e) => e.verificationStatus === "pending").length;
    const verifiedCount = employees.filter((e) => e.verificationStatus === "verified").length;
    const unreadAnnouncements = announcements.filter((a) => !ackedIds.includes(a.id)).length;
    return { avgProgress, pendingVerificationCount, verifiedCount, unreadAnnouncements };
  }, [projects, employees, announcements, ackedIds]);

  const myTeam = activeMember?.department ?? null;

  const visibleTaskTeams = useMemo(() => {
    if (activeRole === "employee" && myTeam) {
      return teams.filter((t) => t.name === myTeam);
    }
    if (activeRole === "manager" && activeMember && activeMember.role === "manager") {
      const myTeamNames = new Set(
        assignableEmployees.map((e) => e.department).concat(activeMember.department)
      );
      const filtered = teams.filter(
        (t) => t.leadId === activeMember.id || myTeamNames.has(t.name)
      );
      return filtered.length > 0 ? filtered : teams;
    }
    return teams;
  }, [teams, activeRole, myTeam, activeMember, assignableEmployees]);

  const filteredTasks = useMemo(() => {
    const leaderNames = new Set(
      employees
        .filter((e) => e.role === "manager" || e.role === "executive")
        .map((e) => e.name.trim().toLowerCase())
    );
    const myLeadName =
      activeMember?.reportsTo
        ? employeeById.get(activeMember.reportsTo)?.name.trim().toLowerCase() ?? null
        : null;

    return tasks.filter((task) => {
      const assignee = employeeById.get(task.assigneeId);
      const taskTeam = task.team ?? assignee?.department;

      if (activeRole === "employee") {
        if (myTeam && taskTeam !== myTeam) return false;
        const assignedByLower = task.assignedBy.trim().toLowerCase();
        const isMyTask = Boolean(activeMember && task.assigneeId === activeMember.id);
        if (!isMyTask && !leaderNames.has(assignedByLower)) return false;
        if (!isMyTask && activeMember && activeMember.role === "employee") {
          const isFromMyLead = myLeadName ? assignedByLower === myLeadName : true;
          if (!isFromMyLead) return false;
        }
      }

      if (activeRole === "manager" && activeMember && activeMember.role === "manager") {
        const isMyMemberTask = assignee?.reportsTo === activeMember.id;
        const isAssignedToMe = task.assigneeId === activeMember.id;
        const isAssignedByMe =
          task.assignedBy.trim().toLowerCase() === activeMember.name.trim().toLowerCase();
        if (!isMyMemberTask && !isAssignedToMe && !isAssignedByMe) return false;
      }

      const matchesAssignee = taskAssigneeFilter === "all" || task.assigneeId === taskAssigneeFilter;
      const matchesStatus = taskStatusFilter === "all" || task.status === taskStatusFilter;
      const matchesLead =
        selectedLeadId === "all" ||
        assignee?.reportsTo === selectedLeadId ||
        assignee?.id === selectedLeadId;
      const matchesQuery =
        !query ||
        task.title.toLowerCase().includes(query) ||
        task.description.toLowerCase().includes(query) ||
        (assignee?.name.toLowerCase().includes(query) ?? false);
      return matchesAssignee && matchesStatus && matchesLead && matchesQuery;
    });
  }, [
    tasks,
    employees,
    employeeById,
    activeRole,
    activeMember,
    myTeam,
    taskAssigneeFilter,
    taskStatusFilter,
    selectedLeadId,
    query,
  ]);

  const filteredProjects = useMemo(() => {
    const filtered = projects.filter((p) => {
      const matchesStatus = statusFilter === "all" || p.status === statusFilter;
      const matchesQuery =
        !query ||
        p.name.toLowerCase().includes(query) ||
        p.owner.toLowerCase().includes(query) ||
        p.department.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });

    return [...filtered].sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      if (typeof valA === "number" && typeof valB === "number") {
        return sortAsc ? valA - valB : valB - valA;
      }
      return sortAsc
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });
  }, [projects, query, statusFilter, sortField, sortAsc]);

  const filteredAnnouncements = useMemo(() => {
    return announcements.filter(
      (a) => !query || a.title.toLowerCase().includes(query) || a.body.toLowerCase().includes(query)
    );
  }, [announcements, query]);

  const chartBars = useMemo(() => {
    if (chartMetric === "velocity") {
      if (deptFilter !== "all") {
        const teamTasks = tasks.filter((t) => {
          const teamName = t.team ?? employeeById.get(t.assigneeId)?.department;
          return teamName === deptFilter;
        });
        return (["To Do", "In Progress", "Done"] as const).map((status) => ({
          label: status,
          value: teamTasks.filter((t) => t.status === status).length,
          unit: "tasks",
        }));
      }
      return teams.map((t) => {
        const doneCount = tasks.filter((task) => {
          const teamName = task.team ?? employeeById.get(task.assigneeId)?.department;
          return teamName === t.name && task.status === "Done";
        }).length;
        return { label: t.name, value: doneCount, unit: "done" };
      });
    }
    return teams.map((t) => {
      const list = projects.filter((p) => p.department === t.name);
      const avg = list.length ? Math.round(list.reduce((s, p) => s + p.progress, 0) / list.length) : 0;
      return { label: t.name, value: avg, unit: "%" };
    });
  }, [chartMetric, deptFilter, projects, teams, tasks, employeeById]);

  const maxChartValue = Math.max(...chartBars.map((b) => b.value), 1);

  const toggleSort = (field: ProjectSortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === "name");
    }
  };

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
  };

  const handleUpdateProject = (id: string, patch: Partial<ProjectItem>) => {
    const nextProjects = projects.map((p) => {
      if (p.id !== id) return p;
      const next = { ...p, ...patch };
      if (patch.progress === 100) next.status = "Completed";
      else if (patch.status === "Completed" && patch.progress === undefined) next.progress = 100;
      return next;
    });
    setProjects(nextProjects);
    persistPatch({ projects: nextProjects });
    notify("Initiative updated");
  };

  const handleUpdateEmployee = (empId: string, patch: Partial<EmployeeItem>, message?: string) => {
    const nextEmployees = employees.map((e) => (e.id === empId ? { ...e, ...patch } : e));
    setEmployees(nextEmployees);
    setEditingEmployee((curr) => (curr && curr.id === empId ? { ...curr, ...patch } : curr));
    persistPatch({ employees: nextEmployees });
    if (message) notify(message);
  };

  const handleUpdateTaskStatus = (taskId: string, status: TaskItem["status"]) => {
    const todayStr = formatShortDate(new Date());
    let earnedMessage = `Task marked ${status}`;

    const nextTasks = tasks.map((t) => {
      if (t.id !== taskId) return t;
      const next: TaskItem = {
        ...t,
        status,
        submittedDate: status === "Done" ? t.submittedDate ?? todayStr : null,
      };
      if (status === "Done") {
        const pts = evaluateTaskPoints(next);
        earnedMessage = pts.onTime
          ? `Task submitted on date! +${pts.totalPoints} pts`
          : `Task submitted! +${pts.totalPoints} pts`;
      }
      return next;
    });
    setTasks(nextTasks);
    persistPatch({ tasks: nextTasks });
    notify(earnedMessage);
  };

  const handleSubmitTask = (taskId: string) => {
    handleUpdateTaskStatus(taskId, "Done");
  };

  const handleDeleteTask = (taskId: string) => {
    const nextTasks = tasks.filter((t) => t.id !== taskId);
    setTasks(nextTasks);
    persistPatch({ tasks: nextTasks });
    notify("Task removed");
  };

  const handleToggleAck = (id: string) => {
    const nextList = ackedIds.includes(id)
      ? ackedIds.filter((x) => x !== id)
      : [...ackedIds, id];
    const nextMap = { ...acksByEmail, [userEmailKey]: nextList };
    setAcksByEmail(nextMap);
    persistPatch({ acksByEmail: nextMap });
  };

  const handleSetupAuthenticator = async () => {
    await fetch("/api/totp/setup", { method: "DELETE" });
    router.push("/authenticator");
    router.refresh();
  };

  const exportCsv = () => {
    const headers = ["Task", "Assignee", "Assigned By", "Priority", "Status", "Due Date"];
    const rows = [
      headers.join(","),
      ...filteredTasks.map((t) => {
        const assignee = employeeById.get(t.assigneeId)?.name ?? "Unassigned";
        return [t.title, assignee, t.assignedBy, t.priority, t.status, t.dueDate].join(",");
      }),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "zerobots-team-tasks.csv";
    link.click();
    URL.revokeObjectURL(url);
    notify("Exported Team Tasks CSV");
  };

  const openAssignModal = (assignee?: EmployeeItem, team?: DepartmentName) => {
    if (assignableEmployees.length === 0) {
      notify(
        activeRole === "admin" || activeRole === "executive"
          ? "No verified Executives, Managers, or Employees available to assign tasks."
          : "No verified team Employees available under your team."
      );
      return;
    }

    const validTarget = assignee && canAssignTo(assignee) ? assignee : undefined;
    const resolvedTeam =
      team ?? validTarget?.department ?? assignableEmployees[0]?.department ?? "Unassigned";
    const fallbackTarget =
      validTarget ??
      assignableEmployees.find((e) => e.department === resolvedTeam) ??
      assignableEmployees[0];

    setTaskModalTeam(resolvedTeam);
    setTaskModalAssigneeId(fallbackTarget?.id ?? "");
  };

  const sectionTitles: Record<SectionId, string> = {
    overview: "ZEROBOTS Overview",
    org: "Organizational Chart",
    tasks: "Team Task Assignments",
    progress: "Progress & Performance Analytics",
    projects: "Projects",
    announcements: "Company Announcements",
    admin: "Admin Console — Teams, Accounts & Access",
  };

  const roleLabel = isTeamLead ? "Team Lead" : activeRole;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`} aria-label="Main navigation">
        <div className="brand-card">
          <img
            src="/zerobots-brand.png"
            alt="ZEROBOTS — Robotics. Reimagined."
            className="brand-logo-img"
          />
          <div className="brand-portal-tag">Employee Command Portal</div>
        </div>

        <nav className="nav-list">
          {(
            [
              ["overview", "◈", "Overview", null],
              ["org", "☍", "Org Chart", null],
              ["tasks", "✓", "Team Tasks", filteredTasks.filter((t) => t.status !== "Done").length],
              ["progress", "★", "Progress", null],
              ["projects", "◫", "Projects", projects.length],
              ["announcements", "◈", "Announcements", kpis.unreadAnnouncements || null],
            ] as const
          ).map(([id, icon, label, count]) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${section === id ? "active" : ""}`}
              onClick={() => {
                setSection(id);
                setSidebarOpen(false);
                if (id === "progress") {
                  void handleRefreshSheet(false);
                }
              }}
            >
              <span className="nav-item-left">
                <span>{icon}</span>
                <span>{label}</span>
              </span>
              {count !== null && <span className="nav-count">{count}</span>}
            </button>
          ))}

          {isAdmin && (
            <button
              type="button"
              className={`nav-item ${section === "admin" ? "active" : ""}`}
              onClick={() => {
                setSection("admin");
                setSidebarOpen(false);
              }}
            >
              <span className="nav-item-left">
                <span>⚙</span>
                <span>Admin Console</span>
              </span>
              {kpis.pendingVerificationCount > 0 && (
                <span className="nav-count">{kpis.pendingVerificationCount}</span>
              )}
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="auth-status-card">
            <div className="status-dot" />
            <div>
              <div className="status-title">
                {user.totpEnrolled ? "Google Auth Linked" : "Shared DB Active"}
              </div>
              <div className="status-sub">@{allowedDomain}</div>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleSetupAuthenticator}>
            {user.totpEnrolled ? "Re-link Google Auth" : "Link Google Authenticator"}
          </button>
        </div>
      </aside>

      <div className="main-wrapper">
        {isRealAdmin && (
          <div className={`admin-preview-bar ${isPreviewing ? "previewing" : ""}`} role="region" aria-label="Admin dashboard view switcher">
            <div className="admin-preview-left">
              <span className="admin-preview-label">
                {isPreviewing ? "👁 Previewing Dashboard:" : "⚙ Admin View Switcher:"}
              </span>
              <div className="admin-preview-pills" role="tablist" aria-label="Switch dashboard view">
                {(
                  [
                    ["admin", "Admin"],
                    ["executive", "Executive"],
                    ["manager", "Manager"],
                    ["employee", "Employee"],
                  ] as const
                ).map(([roleKey, label]) => (
                  <button
                    key={roleKey}
                    type="button"
                    role="tab"
                    aria-selected={previewRole === roleKey}
                    className={`admin-preview-pill ${previewRole === roleKey ? "active" : ""}`}
                    onClick={() => handleSelectPreviewRole(roleKey)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="admin-preview-right">
              {isPreviewing && previewCandidates.length > 0 && (
                <label className="admin-preview-member">
                  <span>As:</span>
                  <select
                    className="compact-select"
                    value={activeMember?.id ?? ""}
                    onChange={(e) => setPreviewMemberId(e.target.value)}
                    aria-label="Preview as specific member"
                  >
                    {previewCandidates.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.department})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isPreviewing && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleSelectPreviewRole("admin")}
                >
                  ← Back to Admin
                </button>
              )}
            </div>
          </div>
        )}

        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label="Toggle menu"
            >
              ☰
            </button>
            <div className="search-box">
              <span>⌕</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search people, tasks, or projects..."
                aria-label="Search dashboard"
              />
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={refreshFromServer}
              aria-label="Sync shared data"
              title="Sync latest tasks & updates"
            >
              ↻
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              title={theme === "light" ? "Switch to Obsidian Dark Mode" : "Switch to Light Mode"}
            >
              {theme === "light" ? "☾" : "☀"}
            </button>

            <div className="user-pill">
              <div className="avatar">
                {loggedInMember?.photoUrl ? (
                  <img
                    src={loggedInMember.photoUrl}
                    alt={loggedInMember.name}
                    style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                  />
                ) : (
                  initials
                )}
              </div>
              <div>
                <div className="user-name">{loggedInMember?.name ?? user.name}</div>
                <div className="user-role">
                  {roleLabel} • {user.email}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowMyProfileModal(true)}
            >
              Edit Profile
            </button>

            <form action={onSignOut}>
              <button type="submit" className="btn btn-secondary">
                Sign out
              </button>
            </form>
          </div>
        </header>

        <main className="content">
          <section className="page-header">
            <div>
              <h1>{sectionTitles[section]}</h1>
              <p className="subtitle">
                {isPreviewing
                  ? `Previewing ${roleLabel} Dashboard as ${activeName} (${activeEmail}) • Logged in as Admin`
                  : `Signed in as ${user.name} (${roleLabel}) • ${
                      user.totpEnrolled ? "Google Authenticator active" : "Shared SQLite workspace"
                    }`}
              </p>
            </div>
            <div className="header-actions">
              <button type="button" className="btn btn-secondary" onClick={exportCsv}>
                Export Tasks CSV
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowNewEmployeeModal(true)}
                >
                  + Add Employee
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => openAssignModal()}
                >
                  + Assign Task
                </button>
              )}
            </div>
          </section>

          {section === "overview" && (
            <>
              <section className="kpi-grid" aria-label="Key metrics">
                <button
                  type="button"
                  className="card kpi-card"
                  onClick={() => setSection("org")}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">Org Members</span>
                    <span className="badge badge-info">
                      {employees.filter((e) => e.role === "manager" || e.role === "executive").length} leads
                    </span>
                  </div>
                  <div className="kpi-value">{employees.filter((e) => e.role !== "admin").length}</div>
                  <div className="kpi-foot">Open Org Chart tab →</div>
                </button>

                <button
                  type="button"
                  className="card kpi-card"
                  onClick={() => setSection("tasks")}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">Open Team Tasks</span>
                    <span className="badge badge-warn">
                      {filteredTasks.filter((t) => t.status === "Done").length} done
                    </span>
                  </div>
                  <div className="kpi-value">
                    {filteredTasks.filter((t) => t.status !== "Done").length}
                  </div>
                  <div className="kpi-foot">
                    {canManage ? "Assign tasks to team members" : "Update progress below"}
                  </div>
                </button>

                {isAdmin ? (
                  <button
                    type="button"
                    className="card kpi-card"
                    onClick={() => setSection("admin")}
                  >
                    <div className="kpi-top">
                      <span className="kpi-label">Pending Verifications</span>
                      <span
                        className={`badge ${kpis.pendingVerificationCount > 0 ? "badge-warn" : "badge-success"}`}
                      >
                        {kpis.verifiedCount} verified
                      </span>
                    </div>
                    <div className="kpi-value">{kpis.pendingVerificationCount}</div>
                    <div className="kpi-foot">Open Admin Console →</div>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="card kpi-card"
                    onClick={() => setSection("progress")}
                  >
                    <div className="kpi-top">
                      <span className="kpi-label">Your Progress</span>
                      <span className="badge badge-success">Points</span>
                    </div>
                    <div className="kpi-value">
                      {filteredTasks.filter((t) => t.status === "Done").length} /{" "}
                      {filteredTasks.length}
                    </div>
                    <div className="kpi-foot">View points &amp; leaderboard →</div>
                  </button>
                )}

                <button
                  type="button"
                  className="card kpi-card"
                  onClick={() => setSection("announcements")}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">Announcements</span>
                    <span className="badge badge-info">{kpis.unreadAnnouncements} unread</span>
                  </div>
                  <div className="kpi-value">{announcements.length}</div>
                  <div className="kpi-foot">Read &amp; acknowledge updates</div>
                </button>
              </section>

              <section className="grid-two-col">
                <article className="card">
                  <div className="card-header">
                    <div>
                      <h2>Team Tasks by Department</h2>
                      <p className="card-sub">
                        {activeRole === "employee"
                          ? "Showing tasks assigned by your Team Lead • Click + to view or submit"
                          : "Click the + icon on any team to view, edit, or assign tasks"}
                      </p>
                    </div>
                    <div className="chart-controls">
                      {canManage && (
                        <select
                          className="compact-select"
                          value={taskAssigneeFilter}
                          onChange={(e) => setTaskAssigneeFilter(e.target.value)}
                          aria-label="Filter tasks by team member"
                        >
                          <option value="all">{isTeamLead ? "All My Members" : "All Members"}</option>
                          {(isTeamLead ? assignableEmployees : employees).map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        className="compact-select"
                        value={taskStatusFilter}
                        onChange={(e) => setTaskStatusFilter(e.target.value)}
                        aria-label="Filter tasks by status"
                      >
                        <option value="all">All Statuses</option>
                        <option value="To Do">To Do</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Done">Done</option>
                      </select>
                    </div>
                  </div>

                  <TeamTasksAccordion
                    teams={visibleTaskTeams}
                    tasks={filteredTasks}
                    employees={employees}
                    employeeById={employeeById}
                    canManage={canManage}
                    onUpdateStatus={handleUpdateTaskStatus}
                    onSubmitTask={handleSubmitTask}
                    onEditTask={(task) => setEditingTask(task)}
                    onDeleteTask={handleDeleteTask}
                    onAssignForTeam={(team) => openAssignModal(undefined, team)}
                  />
                </article>

                <article className="card">
                  <div className="card-header">
                    <div>
                      <h2>
                        {chartMetric === "velocity" ? "Team Task Completion" : "Live Project Progress"}
                      </h2>
                      <p className="card-sub">
                        {chartMetric === "velocity"
                          ? "Computed live from completed team tasks"
                          : "Computed live from active projects"}
                      </p>
                    </div>
                    <div className="chart-controls">
                      <div className="segmented" role="tablist" aria-label="Chart metric">
                        <button
                          type="button"
                          className={chartMetric === "velocity" ? "active" : ""}
                          onClick={() => {
                            setChartMetric("velocity");
                            setSelectedWeekIdx(null);
                          }}
                        >
                          Tasks
                        </button>
                        <button
                          type="button"
                          className={chartMetric === "progress" ? "active" : ""}
                          onClick={() => {
                            setChartMetric("progress");
                            setSelectedWeekIdx(null);
                          }}
                        >
                          Project %
                        </button>
                      </div>
                      {chartMetric === "velocity" && (
                        <select
                          className="compact-select"
                          value={deptFilter}
                          onChange={(e) => setDeptFilter(e.target.value)}
                          aria-label="Filter department"
                        >
                          <option value="all">All Departments</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {chartBars.length === 0 ? (
                    <div className="org-empty">
                      No teams created yet. Create a team in Admin Console to view team metrics.
                    </div>
                  ) : (
                    <>
                      <div className="chart-wrap">
                        {chartBars.map((bar, idx) => (
                          <div
                            key={bar.label}
                            className={`bar-col ${selectedWeekIdx === idx ? "selected" : ""}`}
                            onClick={() => setSelectedWeekIdx(selectedWeekIdx === idx ? null : idx)}
                            title={`${bar.label}: ${bar.value} ${bar.unit}`}
                          >
                            <span className="bar-val">
                              {bar.value}
                              {bar.unit === "%" ? "%" : ""}
                            </span>
                            <div
                              className="bar"
                              style={{
                                height: `${Math.max(8, Math.round((bar.value / maxChartValue) * 100))}%`,
                              }}
                            />
                            <span className="bar-label">{bar.label}</span>
                          </div>
                        ))}
                      </div>
                      <div className="chart-footnote">
                        <span>
                          {selectedWeekIdx !== null && chartBars[selectedWeekIdx]
                            ? `Selected ${chartBars[selectedWeekIdx].label}: ${chartBars[selectedWeekIdx].value} ${chartBars[selectedWeekIdx].unit}`
                            : "Tip: Click any bar or toggle Tasks / Project %"}
                        </span>
                      </div>
                    </>
                  )}
                </article>
              </section>
            </>
          )}

          {section === "org" && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>ZEROBOTS Organizational Chart</h2>
                  <p className="card-sub">
                    View who reports under each Team Lead{" "}
                    {canManage
                      ? "• Click \"+ Give Task\" to assign work"
                      : "• Click any person to inspect details"}
                  </p>
                </div>
                <div className="chart-controls">
                  <select
                    className="compact-select"
                    value={selectedLeadId}
                    onChange={(e) => setSelectedLeadId(e.target.value)}
                    aria-label="Filter org chart by Team Lead"
                  >
                    <option value="all">All Team Leads</option>
                    {employees
                      .filter((e) => e.role === "manager")
                      .map((lead) => (
                        <option key={lead.id} value={lead.id}>
                          {lead.name}&apos;s Team
                        </option>
                      ))}
                  </select>
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowAssignOrgModal(true)}
                    >
                      + Assign People to Org
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openAssignModal()}
                    >
                      + Assign Task
                    </button>
                  )}
                </div>
              </div>

              <OrgChart
                employees={employees}
                teams={teams}
                tasks={tasks}
                currentUserEmail={activeEmail}
                currentUserRole={activeRole}
                selectedLeadId={selectedLeadId}
                onSelectLead={setSelectedLeadId}
                onInspectEmployee={(emp) => setEditingEmployee(emp)}
                onAssignTask={(emp) => openAssignModal(emp)}
              />
            </section>
          )}

          {section === "tasks" && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>Team Lead Task Board</h2>
                  <p className="card-sub">
                    {activeRole === "employee"
                      ? "Showing tasks assigned by your Team Lead • Click + to expand and submit tasks"
                      : "Click the + icon on any team to expand, edit, or assign team tasks"}
                  </p>
                </div>
                <div className="chart-controls">
                  {canManage && (
                    <select
                      className="compact-select"
                      value={taskAssigneeFilter}
                      onChange={(e) => setTaskAssigneeFilter(e.target.value)}
                      aria-label="Filter tasks by assignee"
                    >
                      <option value="all">{isTeamLead ? "All My Members" : "All Members"}</option>
                      {(isTeamLead ? assignableEmployees : employees).map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    className="compact-select"
                    value={taskStatusFilter}
                    onChange={(e) => setTaskStatusFilter(e.target.value)}
                    aria-label="Filter tasks by status"
                  >
                    <option value="all">All Statuses</option>
                    <option value="To Do">To Do</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Done">Done</option>
                  </select>
                  {canManage && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openAssignModal()}
                    >
                      + Assign Task
                    </button>
                  )}
                </div>
              </div>

              <TeamTasksAccordion
                teams={visibleTaskTeams}
                tasks={filteredTasks}
                employees={employees}
                employeeById={employeeById}
                canManage={canManage}
                onUpdateStatus={handleUpdateTaskStatus}
                onSubmitTask={handleSubmitTask}
                onEditTask={(task) => setEditingTask(task)}
                onDeleteTask={handleDeleteTask}
                onAssignForTeam={(team) => openAssignModal(undefined, team)}
              />
            </section>
          )}

          {section === "progress" && (
            <ProgressView
              currentUserEmail={activeEmail}
              currentUserName={activeName}
              currentUserRole={activeRole}
              employees={employees}
              teams={teams}
              tasks={tasks}
              dailyLogs={dailyLogs}
              sheetProgress={sheetProgress}
              sheetConfig={sheetConfig}
              syncingSheet={syncingSheet}
              onRefreshSheet={() => void handleRefreshSheet(true)}
            />
          )}

          {section === "projects" && (
            <ProjectsView
              projects={filteredProjects}
              statusFilter={statusFilter}
              sortField={sortField}
              sortAsc={sortAsc}
              canManage={canManage}
              onStatusFilterChange={setStatusFilter}
              onToggleSort={toggleSort}
              onUpdateProject={handleUpdateProject}
              onDeleteProject={(id) => {
                const nextProjects = projects.filter((x) => x.id !== id);
                setProjects(nextProjects);
                persistPatch({ projects: nextProjects });
                notify("Initiative removed");
              }}
              onOpenNewProject={() => setShowNewProjectModal(true)}
            />
          )}

          {section === "announcements" && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>All Announcements</h2>
                  <p className="card-sub">Company-wide updates &amp; acknowledgements</p>
                </div>
                {canManage && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowNewAnnouncementModal(true)}
                  >
                    + Post Update
                  </button>
                )}
              </div>
              {filteredAnnouncements.length === 0 ? (
                <div className="org-empty">
                  No announcements posted yet.
                  {canManage ? " Click \"+ Post Update\" to publish an announcement." : ""}
                </div>
              ) : (
                <ul className="announcement-list">
                  {filteredAnnouncements.map((item) => {
                    const isAcked = ackedIds.includes(item.id);
                    return (
                      <li key={item.id} className="announcement-item">
                        <div className="announcement-head">
                          <h3>{item.title}</h3>
                          <span className="card-sub">{item.date}</span>
                        </div>
                        <p>{item.body}</p>
                        <div className="announcement-actions">
                          <button
                            type="button"
                            className={`btn btn-sm ${isAcked ? "btn-primary" : "btn-secondary"}`}
                            onClick={() => handleToggleAck(item.id)}
                          >
                            {isAcked ? "✓ Acknowledged" : "Acknowledge"}
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => {
                                const nextAnnouncements = announcements.filter((a) => a.id !== item.id);
                                setAnnouncements(nextAnnouncements);
                                persistPatch({ announcements: nextAnnouncements });
                                notify("Announcement removed");
                              }}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {section === "admin" && isAdmin && (
            <AdminConsole
              employees={employees}
              teamLeads={teamLeads}
              teams={teams}
              sheetConfig={sheetConfig}
              onSheetUpdated={(rows, config) => {
                setSheetProgress(rows);
                setSheetConfig(config);
                notify(`Progress spreadsheet synced (${rows.length} rows)`);
              }}
              enrolledTotpEmails={enrolledTotpEmails}
              allowedDomain={allowedDomain}
              policy={policy}
              onRefresh={() => void refreshFromServer()}
              onCreateTeam={(newTeam) => {
                if (teams.some((t) => t.name.toLowerCase() === newTeam.name.toLowerCase())) {
                  notify(`Team "${newTeam.name}" already exists`);
                  return;
                }
                const nextTeams = [...teams, { id: `team-${Date.now()}`, ...newTeam }];
                let nextEmployees = employees;
                if (newTeam.leadId) {
                  const ceoId =
                    employees.find((e) => e.role === "admin" && e.reportsTo === null)?.id ?? null;
                  nextEmployees = employees.map((e) =>
                    e.id === newTeam.leadId && e.role === "employee"
                      ? { ...e, role: "manager", department: newTeam.name, reportsTo: ceoId }
                      : e
                  );
                  setEmployees(nextEmployees);
                }
                setTeams(nextTeams);
                persistPatch({ teams: nextTeams, employees: nextEmployees });
                notify(`Created ${newTeam.name} Team`);
              }}
              onUpdateTeam={(teamId, patch) => {
                const targetTeam = teams.find((t) => t.id === teamId);
                const nextTeams = teams.map((t) => (t.id === teamId ? { ...t, ...patch } : t));
                let nextEmployees = employees;
                if (patch.leadId) {
                  const ceoId =
                    employees.find((e) => e.role === "admin" && e.reportsTo === null)?.id ?? null;
                  nextEmployees = employees.map((e) =>
                    e.id === patch.leadId && e.role === "employee"
                      ? {
                          ...e,
                          role: "manager",
                          department: targetTeam?.name ?? e.department,
                          reportsTo: ceoId,
                        }
                      : e
                  );
                  setEmployees(nextEmployees);
                }
                setTeams(nextTeams);
                persistPatch({ teams: nextTeams, employees: nextEmployees });
                notify("Team updated");
              }}
              onDeleteTeam={(teamId, name) => {
                const nextTeams = teams.filter((t) => t.id !== teamId);
                setTeams(nextTeams);
                persistPatch({ teams: nextTeams });
                notify(`Removed ${name} Team`);
              }}
              onConfirmEmployee={(empId, patch, message) =>
                handleUpdateEmployee(empId, patch, message)
              }
              onRejectEmployee={(empId, name) => {
                const nextEmployees = employees.filter((e) => e.id !== empId);
                setEmployees(nextEmployees);
                persistPatch({ employees: nextEmployees });
                notify(`Removed registration for ${name}`);
              }}
              onResetUserTotp={(email, name) => {
                setEnrolledTotpEmails((prev) =>
                  prev.filter((e) => e !== email.toLowerCase())
                );
                void fetch("/api/dashboard", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ resetTotpEmail: email }),
                });
                notify(`Reset Google Authenticator 2FA for ${name}`);
              }}
              onOpenNewEmployee={() => setShowNewEmployeeModal(true)}
              onEditEmployee={(emp) => setEditingEmployee(emp)}
              onTogglePolicy={(key, message) => {
                const nextPolicy = { ...policy, [key]: !policy[key] };
                setPolicy(nextPolicy);
                persistPatch({ policy: nextPolicy });
                notify(message);
              }}
            />
          )}
        </main>
      </div>

      {taskModalAssigneeId !== null && (
        <AssignTaskModal
          userRole={activeRole}
          userName={activeName}
          initialTeam={taskModalTeam}
          initialAssigneeId={taskModalAssigneeId}
          visibleTeams={visibleTaskTeams}
          assignableEmployees={assignableEmployees}
          onClose={() => setTaskModalAssigneeId(null)}
          onAssign={(newTask, assigneeName) => {
            const nextTasks = [newTask, ...tasks];
            setTasks(nextTasks);
            persistPatch({ tasks: nextTasks });
            setTaskModalAssigneeId(null);
            notify(`Assigned "${newTask.title}" to ${assigneeName}`);
          }}
        />
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          visibleTeams={visibleTaskTeams}
          assignableEmployees={assignableEmployees}
          employeeById={employeeById}
          onClose={() => setEditingTask(null)}
          onSave={(updated) => {
            const nextTasks = tasks.map((t) => (t.id === updated.id ? updated : t));
            setTasks(nextTasks);
            persistPatch({ tasks: nextTasks });
            setEditingTask(null);
            notify(`Updated "${updated.title}"`);
          }}
        />
      )}

      {showNewProjectModal && (
        <NewProjectModal
          userName={user.name}
          teams={teams}
          onClose={() => setShowNewProjectModal(false)}
          onCreate={(item) => {
            const nextProjects = [item, ...projects];
            setProjects(nextProjects);
            persistPatch({ projects: nextProjects });
            setShowNewProjectModal(false);
            notify(`Added "${item.name}"`);
          }}
        />
      )}

      {showNewAnnouncementModal && (
        <NewAnnouncementModal
          onClose={() => setShowNewAnnouncementModal(false)}
          onPublish={(item) => {
            const nextAnnouncements = [item, ...announcements];
            setAnnouncements(nextAnnouncements);
            persistPatch({ announcements: nextAnnouncements });
            setShowNewAnnouncementModal(false);
            notify("Announcement posted");
          }}
        />
      )}

      {showNewEmployeeModal && (
        <NewEmployeeModal
          employeeCount={employees.length}
          allowedDomain={allowedDomain}
          teams={teams}
          employees={employees}
          onClose={() => setShowNewEmployeeModal(false)}
          onCreate={async (emp, password) => {
            const res = await fetch("/api/dashboard", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ employee: emp, password }),
            });
            const data = (await res.json().catch(() => ({}))) as DashboardSnapshot & {
              error?: string;
            };
            if (!res.ok) {
              notify(data.error ?? "Failed to create employee account");
              return;
            }
            if (Array.isArray(data.employees)) {
              setEmployees(data.employees);
            } else {
              setEmployees([...employees, emp]);
            }
            setShowNewEmployeeModal(false);
            notify(`Added ${emp.name} (${emp.employeeCode} • ${emp.verificationStatus})`);
          }}
        />
      )}

      {showAssignOrgModal && (
        <AssignOrgMemberModal
          employees={employees}
          teams={teams}
          onClose={() => setShowAssignOrgModal(false)}
          onAssign={(empId, patch) => {
            handleUpdateEmployee(
              empId,
              patch,
              "Assigned member in Organizational Chart"
            );
            setShowAssignOrgModal(false);
          }}
        />
      )}

      {editingEmployee && (
        <EditEmployeeModal
          employee={editingEmployee}
          isAdmin={isAdmin}
          teams={teams}
          employees={employees}
          openTaskCount={
            tasks.filter((t) => t.assigneeId === editingEmployee.id && t.status !== "Done").length
          }
          canAssignToEmployee={canAssignTo(editingEmployee)}
          onClose={() => setEditingEmployee(null)}
          onSave={async (patch, newPassword) => {
            const res = await fetch("/api/dashboard", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                employeeId: editingEmployee.id,
                patch,
                newPassword,
              }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              snapshot?: DashboardSnapshot;
              enrolledTotpEmails?: string[];
              error?: string;
            };
            if (!res.ok || !data.snapshot) {
              notify(data.error ?? "Failed to save account updates");
              return;
            }
            setEmployees(data.snapshot.employees);
            setAcksByEmail(data.snapshot.acksByEmail ?? {});
            if (Array.isArray(data.enrolledTotpEmails)) {
              setEnrolledTotpEmails(data.enrolledTotpEmails);
            }
            setEditingEmployee(null);
            notify(`Saved ${patch.name ?? editingEmployee.name} (${patch.employeeCode ?? editingEmployee.employeeCode})`);
          }}
          onAssignTask={() => {
            const target = editingEmployee;
            setEditingEmployee(null);
            openAssignModal(target);
          }}
        />
      )}

      {showMyProfileModal && (
        <EditMyProfileModal
          profile={{
            name: loggedInMember?.name ?? user.name,
            email: user.email,
            employeeCode: loggedInMember?.employeeCode,
            roleLabel: loggedInMember ? formatEmployeeRoleLabel(loggedInMember) : roleLabel,
            department: loggedInMember?.department ?? user.department,
            phone: loggedInMember?.phone ?? "",
            location: loggedInMember?.location ?? "",
            gender: loggedInMember?.gender ?? "male",
            photoUrl: loggedInMember?.photoUrl ?? "",
          }}
          onClose={() => setShowMyProfileModal(false)}
          onSave={async (payload) => {
            const res = await fetch("/api/profile", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            const data = (await res.json().catch(() => ({}))) as {
              employees?: EmployeeItem[];
              error?: string;
            };
            if (!res.ok) {
              notify(data.error ?? "Unable to update profile");
              return;
            }
            if (Array.isArray(data.employees)) {
              setEmployees(data.employees);
            }
            setShowMyProfileModal(false);
            notify("Personal details updated");
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
