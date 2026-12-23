export interface ProjectItem {
  id: string;
  name: string;
  owner: string;
  department: string;
  status: "On Track" | "At Risk" | "Completed";
  progress: number;
  targetDate: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  date: string;
}

export type VerificationStatus = "verified" | "pending" | "suspended";

export const PERMANENT_ADMIN_EMAILS = ["zerobots.official@gmail.com"] as const;

export function isPermanentAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (PERMANENT_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export interface EmployeeItem {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  role: "employee" | "manager" | "executive" | "admin";
  roleLabel?: string;
  gender?: "male" | "female";
  photoUrl?: string;
  department: string;
  location: string;
  joinedDate: string;
  verificationStatus: VerificationStatus;
  twoFactorEnforced: boolean;
  reportsTo: string | null;
}

export function inferSystemRoleFromLabel(
  typedRole?: string | null
): "employee" | "manager" | "executive" {
  const val = (typedRole ?? "").trim().toLowerCase();
  if (
    /\b(exec|executive|ceo|founder|co-founder|coo|cto|cfo|president|director|vp)\b/i.test(
      val
    )
  ) {
    return "executive";
  }
  if (/\b(manager|lead|team lead|head|supervisor)\b/i.test(val)) {
    return "manager";
  }
  return "employee";
}

export function formatEmployeeRoleLabel(
  emp: Pick<EmployeeItem, "role" | "roleLabel">
): string {
  const custom = emp.roleLabel?.trim();
  if (custom) return custom;
  if (emp.role === "admin") return "Admin";
  if (emp.role === "executive") return "Executive";
  if (emp.role === "manager") return "Manager";
  return "Employee";
}

export type DepartmentName = string;

export interface TeamItem {
  id: string;
  name: string;
  leadId: string | null;
  description: string;
}

export const INITIAL_TEAMS: TeamItem[] = [];

export interface DailyTaskLog {
  id: string;
  date: string; // YYYY-MM-DD
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  team: DepartmentName;
  title: string;
  workUpdate: string;
  status: "Pending Approval" | "Approved" | "Needs Revision";
  points: number; // 0..10 max per daily task
  reviewerId?: string | null;
  reviewerName?: string | null;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string | null;
}

export const INITIAL_DAILY_LOGS: DailyTaskLog[] = [];

export interface SheetProgressRow {
  id: string;
  date: string; // YYYY-MM-DD
  employeeCode: string;
  employeeEmail: string;
  employeeName: string;
  team: string;
  taskTitle: string;
  status: "Completed" | "In Progress" | "Pending";
  points: number; // 0..maxPoints
  maxPoints: number;
  source?: "slack-excel" | "sheet-url" | "file-upload";
}

export interface SheetSyncConfig {
  sheetUrl: string;
  slackChannel: string;
  autoSyncMinutes: number;
  lastSyncedAt: string | null;
  lastSource: string | null;
  lastFileName: string | null;
  lastRowCount: number;
  lastError: string | null;
}

export const DEFAULT_SHEET_CONFIG: SheetSyncConfig = {
  sheetUrl: "",
  slackChannel: "#daily-progress",
  autoSyncMinutes: 5,
  lastSyncedAt: null,
  lastSource: null,
  lastFileName: null,
  lastRowCount: 0,
  lastError: null,
};

export const INITIAL_SHEET_PROGRESS: SheetProgressRow[] = [];

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  team: DepartmentName;
  assigneeId: string;
  assignedBy: string;
  priority: "Low" | "Medium" | "High";
  status: "To Do" | "In Progress" | "Done";
  dueDate: string;
  submittedDate?: string | null;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

export function parseTaskDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const match = trimmed.match(/^([A-Za-z]{3})\s+(\d{1,2})$/);
  if (match) {
    const month = MONTH_MAP[match[1].toLowerCase()];
    const day = Number(match[2]);
    if (month !== undefined && day >= 1 && day <= 31) {
      return new Date(2026, month, day);
    }
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
}

export function evaluateTaskPoints(task: TaskItem): {
  submitted: boolean;
  onTime: boolean;
  basePoints: number;
  onTimeBonus: number;
  totalPoints: number;
} {
  if (task.status !== "Done") {
    return { submitted: false, onTime: false, basePoints: 0, onTimeBonus: 0, totalPoints: 0 };
  }
  const due = parseTaskDate(task.dueDate);
  const sub = parseTaskDate(task.submittedDate) ?? new Date();
  const dueEnd = due ? new Date(due.getFullYear(), due.getMonth(), due.getDate(), 23, 59, 59) : null;
  const subDay = new Date(sub.getFullYear(), sub.getMonth(), sub.getDate());
  const onTime = dueEnd ? subDay.getTime() <= dueEnd.getTime() : true;
  const basePoints = 10;
  const onTimeBonus = onTime ? 10 : 0;
  return {
    submitted: true,
    onTime,
    basePoints,
    onTimeBonus,
    totalPoints: basePoints + onTimeBonus,
  };
}

export const PROJECTS: ProjectItem[] = [];

export const ANNOUNCEMENTS: AnnouncementItem[] = [];

export const EMPLOYEES: EmployeeItem[] = [];

export const INITIAL_TASKS: TaskItem[] = [];
