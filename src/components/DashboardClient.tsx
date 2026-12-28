"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminConsole from "@/components/AdminConsole";
import BoardsView from "@/components/BoardsView";
import {
  AssignOrgMemberModal,
  AssignTaskModal,
  EditEmployeeModal,
  EditMyProfileModal,
  EditTaskModal,
  LogUpdateModal,
  NewAnnouncementModal,
  NewEmployeeModal,
  NewProjectModal,
  SprintModal,
} from "@/components/DashboardModals";
import OrgChart from "@/components/OrgChart";
import ProgressView from "@/components/ProgressView";
import ProjectsView, { type ProjectSortField } from "@/components/ProjectsView";
import TeamDailyGraphs from "@/components/TeamDailyGraphs";
import TeamTasksAccordion from "@/components/TeamTasksAccordion";
import TeamWorkUpdatesView from "@/components/TeamWorkUpdatesView";
import {
  evaluateTaskPoints,
  formatEmployeeRoleLabel,
  formatShortDate,
  getTaskType,
  isInReportingSubtree,
  type AnnouncementItem,
  type DailyTaskLog,
  type DepartmentName,
  type EmployeeItem,
  type ProjectItem,
  type SprintItem,
  type TaskItem,
  type TeamItem,
  type WorkItemType,
} from "@/lib/dashboard-data";
import type { DashboardSnapshot, SecurityPolicyState } from "@/lib/db";
import type { EmployeeRole } from "@/types/next-auth";

type SectionId =
  | "overview"
  | "boards"
  | "org"
  | "tasks"
  | "daily"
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

  // Shared server-backed state
  const [projects, setProjects] = useState<ProjectItem[]>(initialSnapshot.projects);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(
    initialSnapshot.announcements
  );
  const [employees, setEmployees] = useState<EmployeeItem[]>(initialSnapshot.employees);
  const [sprints, setSprints] = useState<SprintItem[]>(initialSnapshot.sprints ?? []);
  const [tasks, setTasks] = useState<TaskItem[]>(initialSnapshot.tasks);
  const [teams, setTeams] = useState<TeamItem[]>(initialSnapshot.teams);
  const [dailyLogs, setDailyLogs] = useState<DailyTaskLog[]>(initialSnapshot.dailyLogs ?? []);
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
  const [showSprintModal, setShowSprintModal] = useState(false);
  const [editingSprint, setEditingSprint] = useState<SprintItem | null>(null);
  const [logUpdateModal, setLogUpdateModal] = useState<{
    taskId: string | null;
    requestedStatus: TaskItem["status"] | null;
  } | null>(null);
  const [taskModalAssigneeId, setTaskModalAssigneeId] = useState<string | null>(null);
  const [taskModalType, setTaskModalType] = useState<WorkItemType>("story");
  const [taskModalSprintId, setTaskModalSprintId] = useState<string | null>(null);
  const [taskModalParentFeatureId, setTaskModalParentFeatureId] = useState<string | null>(null);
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

  const apiRequest = async <T,>(
    url: string,
    method: "POST" | "PATCH" | "PUT" | "DELETE",
    body?: unknown
  ): Promise<T | null> => {
    try {
      const res = await fetch(url, {
        method,
        headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) {
        notify(data.error ?? "Request failed");
        void refreshFromServer();
        return null;
      }
      return data;
    } catch {
      notify("Could not sync changes to server");
      return null;
    }
  };

  const refreshFromServer = async () => {
    const res = await fetch("/api/dashboard", { cache: "no-store" });
    if (!res.ok) return;
    const snap = (await res.json()) as DashboardSnapshot & {
      enrolledTotpEmails?: string[];
    };
    setProjects(snap.projects);
    setAnnouncements(snap.announcements);
    setEmployees(snap.employees);
    setSprints(snap.sprints ?? []);
    setTasks(snap.tasks);
    setTeams(snap.teams);
    setDailyLogs(snap.dailyLogs ?? []);
    setPolicy(snap.policy);
    setAcksByEmail(snap.acksByEmail ?? {});
    if (Array.isArray(snap.enrolledTotpEmails)) {
      setEnrolledTotpEmails(snap.enrolledTotpEmails);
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

  const canManage = user.role === "admin" || user.role === "manager";
  const isAdmin = user.role === "admin";
  const isTeamLead = user.role === "manager";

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
    () => employees.filter((e) => e.role === "manager" || e.role === "admin"),
    [employees]
  );

  const loggedInMember = useMemo(() => {
    return employees.find((e) => e.email.toLowerCase() === userEmailKey) ?? null;
  }, [employees, userEmailKey]);

  const managers = useMemo(
    () =>
      employees.filter(
        (e) => e.role === "manager" && e.verificationStatus === "verified"
      ),
    [employees]
  );

  const features = useMemo(
    () => tasks.filter((t) => getTaskType(t) === "feature"),
    [tasks]
  );

  const canAssignTo = (target: EmployeeItem): boolean => {
    if (target.verificationStatus !== "verified" || target.role === "admin") return false;
    if (user.role === "admin") {
      return true;
    }
    if (user.role === "manager" && loggedInMember) {
      return (
        target.id === loggedInMember.id ||
        isInReportingSubtree(loggedInMember.id, target.id, employees)
      );
    }
    return false;
  };

  const assignableEmployees = useMemo(
    () => employees.filter((emp) => canAssignTo(emp)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [employees, user.role, loggedInMember]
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

  const myTeam = loggedInMember?.department ?? null;

  const visibleTaskTeams = useMemo(() => {
    if (user.role === "employee" && myTeam) {
      return teams.filter((t) => t.name === myTeam);
    }
    if (user.role === "manager" && loggedInMember && loggedInMember.role === "manager") {
      const myTeamNames = new Set(
        assignableEmployees.map((e) => e.department).concat(loggedInMember.department)
      );
      const filtered = teams.filter(
        (t) => t.leadId === loggedInMember.id || myTeamNames.has(t.name)
      );
      return filtered.length > 0 ? filtered : teams;
    }
    return teams;
  }, [teams, user.role, myTeam, loggedInMember, assignableEmployees]);

  const filteredTasks = useMemo(() => {
    const leaderNames = new Set(
      employees
        .filter((e) => e.role === "manager" || e.role === "admin")
        .map((e) => e.name.trim().toLowerCase())
    );
    const myLeadName =
      loggedInMember?.reportsTo
        ? employeeById.get(loggedInMember.reportsTo)?.name.trim().toLowerCase() ?? null
        : null;

    return tasks.filter((task) => {
      const assignee = employeeById.get(task.assigneeId);
      const taskTeam = task.team ?? assignee?.department;

      if (user.role === "employee") {
        if (myTeam && taskTeam !== myTeam) return false;
        const assignedByLower = task.assignedBy.trim().toLowerCase();
        const isMyTask = Boolean(loggedInMember && task.assigneeId === loggedInMember.id);
        if (!isMyTask && !leaderNames.has(assignedByLower)) return false;
        if (!isMyTask && loggedInMember && loggedInMember.role === "employee") {
          const isFromMyLead = myLeadName ? assignedByLower === myLeadName : true;
          if (!isFromMyLead) return false;
        }
      }

      if (user.role === "manager" && loggedInMember && loggedInMember.role === "manager") {
        const isMyMemberTask = assignee?.reportsTo === loggedInMember.id;
        const isAssignedToMe = task.assigneeId === loggedInMember.id;
        const isAssignedByMe =
          task.assignedBy.trim().toLowerCase() === loggedInMember.name.trim().toLowerCase();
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
    user.role,
    loggedInMember,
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

  const handleUpdateProject = async (id: string, patch: Partial<ProjectItem>) => {
    const data = await apiRequest<{ projects: ProjectItem[] }>(
      `/api/projects/${encodeURIComponent(id)}`,
      "PATCH",
      patch
    );
    if (!data) return;
    setProjects(data.projects);
    notify("Initiative updated");
  };

  const handleUpdateEmployee = async (
    empId: string,
    patch: Partial<EmployeeItem>,
    message?: string
  ) => {
    const data = await apiRequest<{
      snapshot: DashboardSnapshot;
      enrolledTotpEmails: string[];
    }>("/api/dashboard", "PUT", { employeeId: empId, patch });
    if (!data?.snapshot) return;
    setEmployees(data.snapshot.employees);
    setAcksByEmail(data.snapshot.acksByEmail ?? {});
    if (Array.isArray(data.enrolledTotpEmails)) {
      setEnrolledTotpEmails(data.enrolledTotpEmails);
    }
    setEditingEmployee((curr) =>
      curr && curr.id === empId
        ? data.snapshot.employees.find((e) => e.id === empId) ?? null
        : curr
    );
    if (message) notify(message);
  };

  const handleUpdateTaskStatus = async (taskId: string, status: TaskItem["status"]) => {
    const data = await apiRequest<{ task: TaskItem; tasks: TaskItem[] }>(
      `/api/tasks/${encodeURIComponent(taskId)}`,
      "PATCH",
      { status }
    );
    if (!data) return;
    setTasks(data.tasks);
    if (status === "Done") {
      const pts = evaluateTaskPoints(data.task);
      notify(
        pts.onTime
          ? `Task submitted on date! +${pts.totalPoints} pts`
          : `Task submitted! +${pts.totalPoints} pts`
      );
    } else {
      notify(`Task marked ${status}`);
    }
  };

  const handleSubmitTask = (taskId: string) => {
    if (user.role === "employee") {
      setLogUpdateModal({ taskId, requestedStatus: "Done" });
      return;
    }
    void handleUpdateTaskStatus(taskId, "Done");
  };

  const handleDeleteTask = async (taskId: string) => {
    const data = await apiRequest<{ tasks: TaskItem[] }>(
      `/api/tasks/${encodeURIComponent(taskId)}`,
      "DELETE"
    );
    if (!data) return;
    setTasks(data.tasks);
    notify("Task removed");
  };

  const handleToggleAck = async (id: string) => {
    const data = await apiRequest<{ acksByEmail: Record<string, string[]> }>(
      `/api/announcements/${encodeURIComponent(id)}`,
      "PATCH"
    );
    if (!data) return;
    setAcksByEmail(data.acksByEmail);
  };

  const handleSetupAuthenticator = () => {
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
    if (user.role === "employee") {
      setTaskModalType("story");
      setTaskModalSprintId(null);
      setTaskModalParentFeatureId(null);
      setTaskModalTeam(loggedInMember?.department ?? "Unassigned");
      setTaskModalAssigneeId(loggedInMember?.id ?? "");
      return;
    }

    if (assignableEmployees.length === 0) {
      notify(
        user.role === "admin"
          ? "No verified Managers or Employees available to assign tasks."
          : "No verified team members available under your reporting line."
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

    setTaskModalType("story");
    setTaskModalSprintId(null);
    setTaskModalParentFeatureId(null);
    setTaskModalTeam(resolvedTeam);
    setTaskModalAssigneeId(fallbackTarget?.id ?? "");
  };

  const openNewWorkItemModal = (opts: {
    type: WorkItemType;
    sprintId?: string | null;
    parentFeatureId?: string | null;
  }) => {
    const resolvedType: WorkItemType = user.role === "admin" ? opts.type : "story";
    if (resolvedType === "feature" && managers.length === 0) {
      notify("No verified Managers available. Create or promote a Manager first.");
      return;
    }
    if (user.role === "employee") {
      setTaskModalType("story");
      setTaskModalSprintId(opts.sprintId ?? null);
      setTaskModalParentFeatureId(opts.parentFeatureId ?? null);
      setTaskModalTeam(loggedInMember?.department ?? "Unassigned");
      setTaskModalAssigneeId(loggedInMember?.id ?? "");
      return;
    }
    const candidates = resolvedType === "feature" ? managers : assignableEmployees;
    if (candidates.length === 0) {
      notify(
        resolvedType === "feature"
          ? "No verified Managers available to assign this Feature."
          : "No verified team members available to assign this User Story."
      );
      return;
    }
    setTaskModalType(resolvedType);
    setTaskModalSprintId(opts.sprintId ?? null);
    setTaskModalParentFeatureId(opts.parentFeatureId ?? null);
    setTaskModalTeam(candidates[0]?.department ?? teams[0]?.name ?? "Unassigned");
    setTaskModalAssigneeId(candidates[0]?.id ?? "");
  };

  const pendingApprovalsCount = useMemo(() => {
    if (user.role === "admin") {
      return dailyLogs.filter((l) => l.status === "Pending Approval").length;
    }
    if (user.role === "manager" && loggedInMember) {
      return dailyLogs.filter(
        (l) =>
          l.status === "Pending Approval" &&
          l.employeeId !== loggedInMember.id &&
          isInReportingSubtree(loggedInMember.id, l.employeeId, employees)
      ).length;
    }
    return dailyLogs.filter(
      (l) =>
        l.status === "Pending Approval" &&
        (loggedInMember
          ? l.employeeId === loggedInMember.id
          : l.employeeId === userEmailKey)
    ).length;
  }, [dailyLogs, user.role, loggedInMember, employees, userEmailKey]);

  const sectionTitles: Record<SectionId, string> = {
    overview: "ZEROBOTS Overview",
    boards: "Sprint Boards — Features & User Stories",
    org: "Organizational Chart",
    tasks: "Team Work & Daily Updates",
    daily: "Team Work & Daily Updates",
    progress: "Your Progress & Team Points",
    projects: "Projects",
    announcements: "Company Announcements",
    admin: "Admin Console — Teams, Accounts & Access",
  };

  const roleLabel = isTeamLead ? "Team Lead" : user.role;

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
              ["boards", "▦", "Boards", sprints.length || null],
              ["tasks", "✓", "Work & Updates", pendingApprovalsCount || filteredTasks.filter((t) => t.status !== "Done").length || null],
              ["org", "☍", "Org Chart", null],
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
                Signed in as {user.name} ({roleLabel}) •{" "}
                {user.totpEnrolled ? "Google Authenticator active" : "Shared SQLite workspace"}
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
                      {employees.filter((e) => e.role === "manager").length} leads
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
                        {user.role === "employee"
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
                    onUpdateStatus={(taskId, status) => {
                      if (user.role === "employee") {
                        setLogUpdateModal({ taskId, requestedStatus: status });
                        return;
                      }
                      void handleUpdateTaskStatus(taskId, status);
                    }}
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
                currentUserEmail={user.email}
                currentUserRole={user.role}
                selectedLeadId={selectedLeadId}
                onSelectLead={setSelectedLeadId}
                onInspectEmployee={(emp) => setEditingEmployee(emp)}
                onAssignTask={(emp) => openAssignModal(emp)}
              />
            </section>
          )}

          {(section === "tasks" || section === "daily") && (
            <TeamWorkUpdatesView
              currentUserEmail={user.email}
              currentUserName={loggedInMember?.name ?? user.name}
              currentUserRole={user.role}
              loggedInMember={loggedInMember}
              employees={employees}
              teams={visibleTaskTeams}
              sprints={sprints}
              tasks={filteredTasks}
              allTasksForUser={tasks}
              dailyLogs={dailyLogs}
              assignableEmployees={assignableEmployees}
              taskAssigneeFilter={taskAssigneeFilter}
              taskStatusFilter={taskStatusFilter}
              onTaskAssigneeFilterChange={setTaskAssigneeFilter}
              onTaskStatusFilterChange={setTaskStatusFilter}
              onOpenAssignTask={(team) => openAssignModal(undefined, team)}
              onOpenLogUpdate={(opts) =>
                setLogUpdateModal({
                  taskId: opts.taskId ?? null,
                  requestedStatus: opts.requestedStatus ?? null,
                })
              }
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onEditTask={(task) => setEditingTask(task)}
              onDeleteTask={handleDeleteTask}
              onReviewLog={async (logId, patch, message) => {
                const data = await apiRequest<{
                  dailyLogs: DailyTaskLog[];
                  tasks?: TaskItem[];
                }>(`/api/daily-logs/${encodeURIComponent(logId)}`, "PATCH", patch);
                if (!data) return;
                setDailyLogs(data.dailyLogs);
                if (Array.isArray(data.tasks)) {
                  setTasks(data.tasks);
                }
                notify(message);
              }}
              onDeleteLog={async (logId) => {
                const data = await apiRequest<{ dailyLogs: DailyTaskLog[] }>(
                  `/api/daily-logs/${encodeURIComponent(logId)}`,
                  "DELETE"
                );
                if (!data) return;
                setDailyLogs(data.dailyLogs);
                notify("Daily update removed");
              }}
            />
          )}

          {section === "boards" && (
            <BoardsView
              currentUserRole={user.role}
              currentUserName={loggedInMember?.name ?? user.name}
              loggedInMember={loggedInMember}
              employees={employees}
              teams={teams}
              sprints={sprints}
              tasks={tasks}
              dailyLogs={dailyLogs}
              searchQuery={search}
              onOpenNewSprint={() => {
                setEditingSprint(null);
                setShowSprintModal(true);
              }}
              onEditSprint={(sprint) => {
                setEditingSprint(sprint);
                setShowSprintModal(true);
              }}
              onDeleteSprint={async (sprint) => {
                const data = await apiRequest<{
                  sprints: SprintItem[];
                  tasks: TaskItem[];
                }>(`/api/sprints/${encodeURIComponent(sprint.id)}`, "DELETE");
                if (!data) return;
                setSprints(data.sprints);
                setTasks(data.tasks);
                notify(`Removed "${sprint.name}"`);
              }}
              onOpenNewWorkItem={openNewWorkItemModal}
              onOpenLogUpdate={(opts) =>
                setLogUpdateModal({
                  taskId: opts.taskId ?? null,
                  requestedStatus: opts.requestedStatus ?? null,
                })
              }
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onEditTask={(task) => setEditingTask(task)}
              onDeleteTask={handleDeleteTask}
            />
          )}

          {section === "progress" && (
            <>
              <ProgressView
                currentUserEmail={user.email}
                currentUserName={user.name}
                currentUserRole={user.role}
                employees={employees}
                teams={teams}
                tasks={tasks}
                onSubmitTask={handleSubmitTask}
              />
              {canManage && <TeamDailyGraphs teams={teams} dailyLogs={dailyLogs} />}
            </>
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
              onDeleteProject={async (id) => {
                const data = await apiRequest<{ projects: ProjectItem[] }>(
                  `/api/projects/${encodeURIComponent(id)}`,
                  "DELETE"
                );
                if (!data) return;
                setProjects(data.projects);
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
                              onClick={async () => {
                                const data = await apiRequest<{
                                  announcements: AnnouncementItem[];
                                }>(
                                  `/api/announcements/${encodeURIComponent(item.id)}`,
                                  "DELETE"
                                );
                                if (!data) return;
                                setAnnouncements(data.announcements);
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
              dailyLogs={dailyLogs}
              enrolledTotpEmails={enrolledTotpEmails}
              allowedDomain={allowedDomain}
              policy={policy}
              onRefresh={() => void refreshFromServer()}
              onCreateTeam={async (newTeam) => {
                const data = await apiRequest<{
                  teams: TeamItem[];
                  employees: EmployeeItem[];
                }>("/api/teams", "POST", newTeam);
                if (!data) return;
                setTeams(data.teams);
                setEmployees(data.employees);
                notify(`Created ${newTeam.name} Team`);
              }}
              onUpdateTeam={async (teamId, patch) => {
                const data = await apiRequest<{
                  teams: TeamItem[];
                  employees: EmployeeItem[];
                }>(`/api/teams/${encodeURIComponent(teamId)}`, "PATCH", patch);
                if (!data) return;
                setTeams(data.teams);
                setEmployees(data.employees);
                notify("Team updated");
              }}
              onDeleteTeam={async (teamId, name) => {
                const data = await apiRequest<{ teams: TeamItem[] }>(
                  `/api/teams/${encodeURIComponent(teamId)}`,
                  "DELETE"
                );
                if (!data) return;
                setTeams(data.teams);
                notify(`Removed ${name} Team`);
              }}
              onConfirmEmployee={(empId, patch, message) =>
                void handleUpdateEmployee(empId, patch, message)
              }
              onRejectEmployee={async (empId, name) => {
                const data = await apiRequest<{
                  employees: EmployeeItem[];
                  teams: TeamItem[];
                }>(`/api/employees/${encodeURIComponent(empId)}`, "DELETE");
                if (!data) return;
                setEmployees(data.employees);
                setTeams(data.teams);
                notify(`Removed account for ${name}`);
              }}
              onResetUserTotp={async (email, name) => {
                const data = await apiRequest<{ enrolledTotpEmails: string[] }>(
                  "/api/dashboard",
                  "PATCH",
                  { resetTotpEmail: email }
                );
                if (!data) return;
                if (Array.isArray(data.enrolledTotpEmails)) {
                  setEnrolledTotpEmails(data.enrolledTotpEmails);
                }
                notify(`Reset Google Authenticator 2FA for ${name}`);
              }}
              onOpenNewEmployee={() => setShowNewEmployeeModal(true)}
              onEditEmployee={(emp) => setEditingEmployee(emp)}
              onTogglePolicy={async (key, message) => {
                const nextPolicy = { ...policy, [key]: !policy[key] };
                const data = await apiRequest<DashboardSnapshot>(
                  "/api/dashboard",
                  "PATCH",
                  { policy: nextPolicy }
                );
                if (!data) return;
                setPolicy(data.policy);
                notify(message);
              }}
            />
          )}
        </main>
      </div>

      {logUpdateModal && (
        <LogUpdateModal
          userRole={user.role}
          tasks={user.role === "employee" && loggedInMember
            ? tasks.filter((t) => t.assigneeId === loggedInMember.id)
            : tasks}
          initialTaskId={logUpdateModal.taskId}
          initialRequestedStatus={logUpdateModal.requestedStatus}
          onClose={() => setLogUpdateModal(null)}
          onSubmit={async (payload) => {
            const data = await apiRequest<{
              dailyLogs: DailyTaskLog[];
              tasks?: TaskItem[];
            }>("/api/daily-logs", "POST", payload);
            if (!data) return;
            setDailyLogs(data.dailyLogs);
            if (Array.isArray(data.tasks)) setTasks(data.tasks);
            setLogUpdateModal(null);
            notify(
              payload.requestedStatus
                ? `Submitted update & requested status "${payload.requestedStatus}" for approval`
                : `Posted daily update: "${payload.title}"`
            );
          }}
        />
      )}

      {showSprintModal && (
        <SprintModal
          sprint={editingSprint}
          onClose={() => {
            setShowSprintModal(false);
            setEditingSprint(null);
          }}
          onSave={async (payload) => {
            if (editingSprint) {
              const data = await apiRequest<{ sprints: SprintItem[] }>(
                `/api/sprints/${encodeURIComponent(editingSprint.id)}`,
                "PATCH",
                payload
              );
              if (!data) return;
              setSprints(data.sprints);
              notify(`Updated "${payload.name}"`);
            } else {
              const data = await apiRequest<{ sprints: SprintItem[] }>(
                "/api/sprints",
                "POST",
                payload
              );
              if (!data) return;
              setSprints(data.sprints);
              notify(`Created "${payload.name}"`);
            }
            setShowSprintModal(false);
            setEditingSprint(null);
          }}
        />
      )}

      {taskModalAssigneeId !== null && (
        <AssignTaskModal
          userRole={user.role}
          userName={loggedInMember?.name ?? user.name}
          currentEmployeeId={loggedInMember?.id ?? null}
          initialType={taskModalType}
          initialSprintId={taskModalSprintId}
          initialParentFeatureId={taskModalParentFeatureId}
          initialTeam={taskModalTeam}
          initialAssigneeId={taskModalAssigneeId}
          visibleTeams={visibleTaskTeams}
          assignableEmployees={assignableEmployees}
          managers={managers}
          sprints={sprints}
          features={features}
          onClose={() => setTaskModalAssigneeId(null)}
          onAssign={async (newTask, assigneeName) => {
            const data = await apiRequest<{ tasks: TaskItem[] }>(
              "/api/tasks",
              "POST",
              newTask
            );
            if (!data) return;
            setTasks(data.tasks);
            setTaskModalAssigneeId(null);
            const kindLabel = getTaskType(newTask) === "feature" ? "Feature" : "User Story";
            notify(`Created ${kindLabel} "${newTask.title}" for ${assigneeName}`);
          }}
        />
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          visibleTeams={visibleTaskTeams}
          assignableEmployees={
            getTaskType(editingTask) === "feature" ? managers : assignableEmployees
          }
          employeeById={employeeById}
          sprints={sprints}
          features={features}
          isAdmin={isAdmin}
          onClose={() => setEditingTask(null)}
          onSave={async (updated) => {
            const data = await apiRequest<{ tasks: TaskItem[] }>(
              `/api/tasks/${encodeURIComponent(updated.id)}`,
              "PATCH",
              updated
            );
            if (!data) return;
            setTasks(data.tasks);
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
          onCreate={async (item) => {
            const data = await apiRequest<{ projects: ProjectItem[] }>(
              "/api/projects",
              "POST",
              item
            );
            if (!data) return;
            setProjects(data.projects);
            setShowNewProjectModal(false);
            notify(`Added "${item.name}"`);
          }}
        />
      )}

      {showNewAnnouncementModal && (
        <NewAnnouncementModal
          onClose={() => setShowNewAnnouncementModal(false)}
          onPublish={async (item) => {
            const data = await apiRequest<{ announcements: AnnouncementItem[] }>(
              "/api/announcements",
              "POST",
              item
            );
            if (!data) return;
            setAnnouncements(data.announcements);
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
            void handleUpdateEmployee(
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
