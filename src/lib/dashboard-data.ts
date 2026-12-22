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

export interface EmployeeItem {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  role: "employee" | "manager" | "admin";
  department: string;
  location: string;
  joinedDate: string;
  verificationStatus: VerificationStatus;
  twoFactorEnforced: boolean;
  reportsTo: string | null;
}

export type DepartmentName = string;

export interface TeamItem {
  id: string;
  name: string;
  leadId: string | null;
  description: string;
}

export const INITIAL_TEAMS: TeamItem[] = [
  { id: "team-robotics", name: "Robotics", leadId: "e5", description: "Autonomy, firmware & motion control" },
  { id: "team-engineering", name: "Engineering", leadId: "e5", description: "Software, telemetry & cloud platform" },
  { id: "team-operations", name: "Operations", leadId: "e2", description: "Field testing, safety & deployment" },
];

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

export const PROJECTS: ProjectItem[] = [
  { id: "p1", name: "Autonomous Navigation Stack v3", owner: "Maya Patel", department: "Robotics", status: "On Track", progress: 84, targetDate: "Jan 15" },
  { id: "p2", name: "Fleet Telemetry & Diagnostics Portal", owner: "Sam Rivera", department: "Engineering", status: "On Track", progress: 76, targetDate: "Jan 22" },
  { id: "p3", name: "Field Deployment Safety Checklist", owner: "Jordan Lee", department: "Operations", status: "At Risk", progress: 48, targetDate: "Jan 10" },
  { id: "p4", name: "Gripper Firmware Calibration v2.4", owner: "Priya Nair", department: "Robotics", status: "Completed", progress: 100, targetDate: "Dec 18" },
  { id: "p5", name: "Company-Wide SSO Rollout", owner: "Alex Kim", department: "Engineering", status: "On Track", progress: 92, targetDate: "Jan 05" },
];

export const ANNOUNCEMENTS: AnnouncementItem[] = [
  { id: "a1", title: "Google Authenticator 2FA Enabled", body: "All @zerobots.com accounts now protect sign-in with 6-digit Google Authenticator codes.", date: "Today" },
  { id: "a2", title: "Q1 Robotics Testbed Schedule", body: "Hardware teams: reserve Bay 2 simulation slots in advance via Operations.", date: "2 days ago" },
  { id: "a3", title: "IT & Lab Access Support", body: "Urgent badge or account verification requests are handled in #it-support.", date: "5 days ago" },
];

export const EMPLOYEES: EmployeeItem[] = [
  {
    id: "e1",
    employeeCode: "ZB-001",
    name: "Alex Kim",
    email: "alex@zerobots.com",
    phone: "+1 (415) 555-0101",
    title: "Founder • CEO",
    role: "admin",
    department: "Engineering",
    location: "HQ Lab",
    joinedDate: "2023-03-15",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: null,
  },
  {
    id: "e5",
    employeeCode: "ZB-002",
    name: "Sam Rivera",
    email: "sam@zerobots.com",
    phone: "+1 (415) 555-0102",
    title: "Engineering Manager",
    role: "manager",
    department: "Engineering",
    location: "Remote",
    joinedDate: "2023-07-01",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: "e1",
  },
  {
    id: "e2",
    employeeCode: "ZB-003",
    name: "Jordan Lee",
    email: "jordan@zerobots.com",
    phone: "+1 (415) 555-0103",
    title: "Operations Manager",
    role: "manager",
    department: "Operations",
    location: "HQ Lab",
    joinedDate: "2023-09-10",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: "e1",
  },
  {
    id: "e4",
    employeeCode: "ZB-004",
    name: "Maya Patel",
    email: "maya@zerobots.com",
    phone: "+1 (415) 555-0104",
    title: "Autonomy Systems Engineer",
    role: "employee",
    department: "Robotics",
    location: "Robotics Bay",
    joinedDate: "2024-02-12",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: "e5",
  },
  {
    id: "e6",
    employeeCode: "ZB-005",
    name: "Liam Chen",
    email: "liam@zerobots.com",
    phone: "+1 (415) 555-0105",
    title: "Cloud Telemetry Developer",
    role: "employee",
    department: "Engineering",
    location: "Remote",
    joinedDate: "2024-05-20",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: "e5",
  },
  {
    id: "e3",
    employeeCode: "ZB-006",
    name: "Priya Nair",
    email: "priya@zerobots.com",
    phone: "+1 (415) 555-0106",
    title: "Embedded Firmware Engineer",
    role: "employee",
    department: "Robotics",
    location: "Robotics Bay",
    joinedDate: "2024-08-05",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: "e2",
  },
  {
    id: "e7",
    employeeCode: "ZB-007",
    name: "Noah Brooks",
    email: "noah@zerobots.com",
    phone: "+1 (415) 555-0107",
    title: "Field Robotics Specialist",
    role: "employee",
    department: "Operations",
    location: "Test Track",
    joinedDate: "2025-01-14",
    verificationStatus: "verified",
    twoFactorEnforced: true,
    reportsTo: "e2",
  },
  {
    id: "e8",
    employeeCode: "ZB-008",
    name: "Riya Sharma",
    email: "riya@zerobots.com",
    phone: "+1 (415) 555-0108",
    title: "Motion Control Engineer",
    role: "employee",
    department: "Robotics",
    location: "Robotics Bay",
    joinedDate: "2026-12-20",
    verificationStatus: "pending",
    twoFactorEnforced: true,
    reportsTo: "e5",
  },
  {
    id: "e9",
    employeeCode: "ZB-009",
    name: "Devon Brooks",
    email: "devon@zerobots.com",
    phone: "+1 (415) 555-0109",
    title: "QA & Safety Technician",
    role: "employee",
    department: "Operations",
    location: "Test Track",
    joinedDate: "2026-12-21",
    verificationStatus: "pending",
    twoFactorEnforced: true,
    reportsTo: "e2",
  },
];

export const INITIAL_TASKS: TaskItem[] = [
  {
    id: "t1",
    title: "Validate LiDAR obstacle avoidance in Bay 2",
    description: "Run 20 autonomous corridor runs and log latency spikes.",
    team: "Robotics",
    assigneeId: "e4",
    assignedBy: "Sam Rivera",
    priority: "High",
    status: "In Progress",
    dueDate: "Dec 26",
  },
  {
    id: "t2",
    title: "Stream battery telemetry alerts to dashboard",
    description: "Emit warning events when pack voltage drops below threshold.",
    team: "Engineering",
    assigneeId: "e6",
    assignedBy: "Sam Rivera",
    priority: "Medium",
    status: "To Do",
    dueDate: "Dec 28",
  },
  {
    id: "t3",
    title: "Flash gripper firmware v2.4 on test units",
    description: "Verify torque limits on units R-104 through R-108.",
    team: "Robotics",
    assigneeId: "e3",
    assignedBy: "Jordan Lee",
    priority: "High",
    status: "Done",
    dueDate: "Dec 21",
    submittedDate: "Dec 20",
  },
  {
    id: "t4",
    title: "Prepare field safety inspection kit",
    description: "Check e-stop fobs and PPE before client site demo.",
    team: "Operations",
    assigneeId: "e7",
    assignedBy: "Jordan Lee",
    priority: "Medium",
    status: "To Do",
    dueDate: "Dec 29",
  },
];

export const WEEKLY_VELOCITY: Record<string, number[]> = {
  all: [18, 22, 20, 26, 29, 34],
  Robotics: [8, 10, 9, 12, 13, 16],
  Engineering: [6, 7, 7, 9, 10, 11],
  Operations: [4, 5, 4, 5, 6, 7],
};
