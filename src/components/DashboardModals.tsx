"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import ReportsToOptions from "@/components/ReportsToOptions";
import {
  formatEmployeeRoleLabel,
  formatShortDate,
  inferSystemRoleFromLabel,
  isPermanentAdminEmail,
  parseTaskDate,
  type AnnouncementItem,
  type DepartmentName,
  type EmployeeItem,
  type ProjectItem,
  type TaskItem,
  type TeamItem,
  type VerificationStatus,
} from "@/lib/dashboard-data";

import type { EmployeeRole } from "@/types/next-auth";

function toInputDateValue(raw?: string | null): string {
  const parsed = parseTaskDate(raw);
  const date = parsed ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toDisplayDate(inputDate: string): string {
  const parsed = parseTaskDate(inputDate);
  return parsed ? formatShortDate(parsed) : inputDate;
}

async function resizeProfilePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result ?? ""));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result ?? "");
    };
    reader.readAsDataURL(file);
  });
}

interface AssignTaskModalProps {
  userRole: EmployeeRole;
  userName: string;
  initialTeam: DepartmentName;
  initialAssigneeId: string;
  visibleTeams: TeamItem[];
  assignableEmployees: EmployeeItem[];
  onClose: () => void;
  onAssign: (task: TaskItem, assigneeName: string) => void;
}

export function AssignTaskModal({
  userRole,
  userName,
  initialTeam,
  initialAssigneeId,
  visibleTeams,
  assignableEmployees,
  onClose,
  onAssign,
}: AssignTaskModalProps) {
  const [selectedTeam, setSelectedTeam] = useState<DepartmentName>(initialTeam);
  const teamFilteredAssignees = assignableEmployees.filter((e) => e.department === selectedTeam);
  const optionsList = teamFilteredAssignees.length > 0 ? teamFilteredAssignees : assignableEmployees;
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>(initialAssigneeId);

  useEffect(() => {
    if (!optionsList.some((e) => e.id === selectedAssigneeId)) {
      setSelectedAssigneeId(optionsList[0]?.id ?? "");
    }
  }, [optionsList, selectedAssigneeId]);

  const isExecutiveOrAdmin = userRole === "executive" || userRole === "admin";

  return (
    <Modal
      title={
        userRole === "executive"
          ? "Assign Task (Executive → All Teams)"
          : userRole === "admin"
            ? "Assign Task (Admin → Member)"
            : "Assign Task to Employee (Manager → Employee)"
      }
      onClose={onClose}
    >
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const assignee = optionsList.find((emp) => emp.id === selectedAssigneeId);
          if (!assignee) return;
          const dueRaw = String(fd.get("dueDate") || "");
          const newTask: TaskItem = {
            id: `t-${Date.now()}`,
            title: String(fd.get("title") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            team: selectedTeam,
            assigneeId: assignee.id,
            assignedBy: userName,
            priority: fd.get("priority") as TaskItem["priority"],
            status: "To Do",
            dueDate: toDisplayDate(dueRaw),
          };
          onAssign(newTask, assignee.name);
        }}
      >
        <div className="org-chain-pill">
          <span className="status-dot" />
          <span>
            {userRole === "executive"
              ? "Executive can view all teams and assign tasks to everyone"
              : userRole === "admin"
                ? "Admin assigns tasks to Executives, Managers, or Employees"
                : "Manager delegates tasks to their Employees only"}
          </span>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Team</span>
            <select
              className="input-field"
              value={selectedTeam}
              onChange={(e) => setSelectedTeam(e.target.value)}
              required
            >
              {visibleTeams.length === 0 && (
                <option value={selectedTeam || "Unassigned"}>{selectedTeam || "Unassigned"}</option>
              )}
              {visibleTeams.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-group">
            <span>
              {isExecutiveOrAdmin ? "Assign To (Manager / Employee)" : "Assign To (Employee)"}
            </span>
            <select
              className="input-field"
              value={selectedAssigneeId}
              onChange={(e) => setSelectedAssigneeId(e.target.value)}
              required
            >
              {optionsList.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} — {formatEmployeeRoleLabel(emp)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="form-group">
          <span>Task Title</span>
          <input
            className="input-field"
            name="title"
            placeholder="e.g. Calibrate ultrasonic sensors on Unit R-12"
            required
          />
        </label>
        <label className="form-group">
          <span>Instructions / Notes</span>
          <textarea
            className="input-field"
            name="description"
            rows={3}
            placeholder="Add acceptance criteria or lab details..."
          />
        </label>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Priority</span>
            <select className="input-field" name="priority" defaultValue="Medium">
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </label>
          <label className="form-group">
            <span>Due Date</span>
            <input
              className="input-field"
              type="date"
              name="dueDate"
              defaultValue={toInputDateValue()}
              required
            />
          </label>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Assign Task
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface EditTaskModalProps {
  task: TaskItem;
  visibleTeams: TeamItem[];
  assignableEmployees: EmployeeItem[];
  employeeById: Map<string, EmployeeItem>;
  onClose: () => void;
  onSave: (updated: TaskItem) => void;
}

export function EditTaskModal({
  task,
  visibleTeams,
  assignableEmployees,
  employeeById,
  onClose,
  onSave,
}: EditTaskModalProps) {
  const assigneeOptions =
    !assignableEmployees.some((e) => e.id === task.assigneeId) && employeeById.get(task.assigneeId)
      ? [employeeById.get(task.assigneeId)!, ...assignableEmployees]
      : assignableEmployees;

  return (
    <Modal title="Edit Team Task" onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const nextStatus = fd.get("status") as TaskItem["status"];
          const updated: TaskItem = {
            ...task,
            team: fd.get("team") as DepartmentName,
            assigneeId: String(fd.get("assigneeId") || task.assigneeId),
            title: String(fd.get("title") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            priority: fd.get("priority") as TaskItem["priority"],
            status: nextStatus,
            dueDate: toDisplayDate(String(fd.get("dueDate") || task.dueDate)),
            submittedDate:
              nextStatus === "Done" ? task.submittedDate ?? formatShortDate(new Date()) : null,
          };
          onSave(updated);
        }}
      >
        <div className="form-grid-two">
          <label className="form-group">
            <span>Team</span>
            <select className="input-field" name="team" defaultValue={task.team}>
              {visibleTeams.length === 0 && (
                <option value={task.team || "Unassigned"}>{task.team || "Unassigned"}</option>
              )}
              {visibleTeams.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-group">
            <span>Assignee</span>
            <select className="input-field" name="assigneeId" defaultValue={task.assigneeId}>
              {assigneeOptions.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.department})
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="form-group">
          <span>Task Title</span>
          <input className="input-field" name="title" defaultValue={task.title} required />
        </label>
        <label className="form-group">
          <span>Instructions / Notes</span>
          <textarea className="input-field" name="description" rows={3} defaultValue={task.description} />
        </label>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Priority</span>
            <select className="input-field" name="priority" defaultValue={task.priority}>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </label>
          <label className="form-group">
            <span>Status</span>
            <select className="input-field" name="status" defaultValue={task.status}>
              <option value="To Do">To Do</option>
              <option value="In Progress">In Progress</option>
              <option value="Done">Done</option>
            </select>
          </label>
        </div>
        <label className="form-group">
          <span>Due Date</span>
          <input
            className="input-field"
            type="date"
            name="dueDate"
            defaultValue={toInputDateValue(task.dueDate)}
            required
          />
        </label>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save Task
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NewProjectModal({
  userName,
  teams,
  onClose,
  onCreate,
}: {
  userName: string;
  teams: TeamItem[];
  onClose: () => void;
  onCreate: (item: ProjectItem) => void;
}) {
  return (
    <Modal title="New ZEROBOTS Initiative" onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          onCreate({
            id: `p-${Date.now()}`,
            name: String(fd.get("name") || "").trim(),
            owner: String(fd.get("owner") || userName).trim(),
            department: String(fd.get("department") || teams[0]?.name || "General"),
            status: fd.get("status") as ProjectItem["status"],
            progress: Number(fd.get("progress") || 0),
            targetDate: toDisplayDate(String(fd.get("targetDate") || "")),
          });
        }}
      >
        <label className="form-group">
          <span>Initiative Name</span>
          <input className="input-field" name="name" placeholder="e.g. LiDAR Calibration v4" required />
        </label>
        <label className="form-group">
          <span>Owner</span>
          <input className="input-field" name="owner" defaultValue={userName} required />
        </label>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Department</span>
            <select className="input-field" name="department" defaultValue={teams[0]?.name ?? "General"}>
              {teams.length === 0 && <option value="General">General</option>}
              {teams.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-group">
            <span>Initial Status</span>
            <select className="input-field" name="status" defaultValue="On Track">
              <option value="On Track">On Track</option>
              <option value="At Risk">At Risk</option>
              <option value="Completed">Completed</option>
            </select>
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Progress (%)</span>
            <input className="input-field" type="number" name="progress" min={0} max={100} defaultValue={25} />
          </label>
          <label className="form-group">
            <span>Target Date</span>
            <input className="input-field" type="date" name="targetDate" defaultValue={toInputDateValue()} />
          </label>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Create Initiative
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NewAnnouncementModal({
  onClose,
  onPublish,
}: {
  onClose: () => void;
  onPublish: (item: AnnouncementItem) => void;
}) {
  return (
    <Modal title="Post Company Announcement" onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          onPublish({
            id: `a-${Date.now()}`,
            title: String(fd.get("title") || "").trim(),
            body: String(fd.get("body") || "").trim(),
            date: "Just now",
          });
        }}
      >
        <label className="form-group">
          <span>Headline</span>
          <input className="input-field" name="title" placeholder="e.g. All-Hands Robotics Demo" required />
        </label>
        <label className="form-group">
          <span>Message</span>
          <textarea
            className="input-field"
            name="body"
            rows={3}
            placeholder="Share details with all @zerobots.com employees..."
            required
          />
        </label>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Publish Update
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NewEmployeeModal({
  employeeCount,
  allowedDomain,
  teams,
  employees,
  onClose,
  onCreate,
}: {
  employeeCount: number;
  allowedDomain: string;
  teams: TeamItem[];
  employees: EmployeeItem[];
  onClose: () => void;
  onCreate: (emp: EmployeeItem, password: string) => void;
}) {
  return (
    <Modal title="Add ZEROBOTS Employee Account" onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const reportsToRaw = String(fd.get("reportsTo") || "");
          const typedRoleLabel = String(fd.get("roleLabel") || "Employee").trim();
          onCreate(
            {
              id: `e-${Date.now()}`,
              employeeCode: String(
                fd.get("employeeCode") || `ZB-${String(employeeCount + 1).padStart(3, "0")}`
              ).trim(),
              name: String(fd.get("name") || "").trim(),
              email: String(fd.get("email") || "").trim().toLowerCase(),
              phone: String(fd.get("phone") || "").trim(),
              title: String(fd.get("title") || typedRoleLabel).trim(),
              department: String(fd.get("department") || teams[0]?.name || "Unassigned"),
              role: (fd.get("role") as EmployeeItem["role"]) || inferSystemRoleFromLabel(typedRoleLabel),
              roleLabel: typedRoleLabel || "Employee",
              gender: fd.get("gender") === "female" ? "female" : "male",
              location: String(fd.get("location") || "HQ Lab").trim(),
              joinedDate: new Date().toISOString().slice(0, 10),
              verificationStatus: fd.get("verificationStatus") as VerificationStatus,
              twoFactorEnforced: true,
              reportsTo: reportsToRaw || null,
            },
            String(fd.get("password") || "")
          );
        }}
      >
        <div className="form-grid-two">
          <label className="form-group">
            <span>Full Name</span>
            <input className="input-field" name="name" placeholder="e.g. Riya Sharma" required />
          </label>
          <label className="form-group">
            <span>Employee / User ID</span>
            <input
              className="input-field"
              name="employeeCode"
              defaultValue={`ZB-${String(employeeCount + 1).padStart(3, "0")}`}
              required
            />
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Position (Title)</span>
            <input className="input-field" name="title" placeholder="e.g. Motion Control Engineer" required />
          </label>
          <label className="form-group">
            <span>Phone</span>
            <input className="input-field" name="phone" placeholder="+1 (415) 555-0199" />
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Work Email</span>
            <input
              className="input-field"
              type="email"
              name="email"
              placeholder={`member@${allowedDomain}`}
              required
            />
          </label>
          <label className="form-group">
            <span>Initial Login Password</span>
            <input
              className="input-field"
              type="password"
              name="password"
              minLength={8}
              placeholder="Minimum 8 characters"
              required
            />
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Department / Team</span>
            <select className="input-field" name="department" defaultValue={teams[0]?.name ?? "Unassigned"}>
              <option value="Unassigned">No Team (Unassigned)</option>
              {teams.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Dashboard Access</span>
            <select className="input-field" name="role" defaultValue="employee">
              <option value="employee">Employee Dashboard</option>
              <option value="manager">Manager Dashboard</option>
              <option value="executive">Executive Dashboard</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <label className="form-group">
            <span>Account Role (Type Role)</span>
            <input
              className="input-field"
              type="text"
              name="roleLabel"
              defaultValue="Employee"
              placeholder="e.g. Executive, CEO, Manager, Employee"
              required
            />
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Reports To (Zerobots / Executive / Manager)</span>
            <select className="input-field" name="reportsTo" defaultValue={employees[0]?.id ?? ""}>
              <ReportsToOptions employees={employees} />
            </select>
          </label>
          <label className="form-group">
            <span>Verification Status</span>
            <select className="input-field" name="verificationStatus" defaultValue="pending">
              <option value="pending">Pending Verification</option>
              <option value="verified">Verified</option>
            </select>
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Location</span>
            <input className="input-field" name="location" defaultValue="Robotics Bay" />
          </label>
          <label className="form-group">
            <span>Gender (Avatar)</span>
            <select className="input-field" name="gender" defaultValue="male">
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Create Account
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EditEmployeeModal({
  employee,
  isAdmin,
  teams,
  employees,
  openTaskCount,
  canAssignToEmployee,
  onClose,
  onSave,
  onAssignTask,
}: {
  employee: EmployeeItem;
  isAdmin: boolean;
  teams: TeamItem[];
  employees: EmployeeItem[];
  openTaskCount: number;
  canAssignToEmployee: boolean;
  onClose: () => void;
  onSave: (patch: Partial<EmployeeItem>, newPassword?: string) => void | Promise<void>;
  onAssignTask: () => void;
}) {
  const permanentAdmin = isPermanentAdminEmail(employee.email);
  return (
    <Modal title={`${employee.name} (${employee.employeeCode})`} onClose={onClose}>
      {isAdmin ? (
        <form
          className="modal-form"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const newPassword = String(fd.get("newPassword") || "");
            const typedRoleLabel = String(
              fd.get("roleLabel") || formatEmployeeRoleLabel(employee)
            ).trim();
            void onSave(
              {
                name: String(fd.get("name") || employee.name).trim(),
                employeeCode: String(fd.get("employeeCode") || employee.employeeCode).trim(),
                email: permanentAdmin
                  ? employee.email
                  : String(fd.get("email") || employee.email).trim().toLowerCase(),
                title: String(fd.get("title") || "").trim(),
                phone: String(fd.get("phone") || "").trim(),
                location: String(fd.get("location") || "").trim(),
                gender: fd.get("gender") === "female" ? "female" : "male",
                department: permanentAdmin
                  ? "Unassigned"
                  : String(fd.get("department") || employee.department),
                role: permanentAdmin
                  ? "admin"
                  : ((fd.get("role") as EmployeeItem["role"]) ||
                    inferSystemRoleFromLabel(typedRoleLabel)),
                roleLabel: permanentAdmin ? "Admin" : typedRoleLabel || "Employee",
                reportsTo: permanentAdmin ? null : String(fd.get("reportsTo") || "") || null,
                verificationStatus: permanentAdmin
                  ? "verified"
                  : (fd.get("verificationStatus") as VerificationStatus),
                twoFactorEnforced: fd.get("twoFactorEnforced") === "true",
              },
              newPassword || undefined
            );
          }}
        >
          <p className="subtitle">
            Joined {employee.joinedDate}
            {permanentAdmin ? " • Permanent Top-Level System Admin (No Team)" : ""}
          </p>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Full Name</span>
              <input className="input-field" name="name" defaultValue={employee.name} required />
            </label>
            <label className="form-group">
              <span>User ID (Employee Code)</span>
              <input
                className="input-field"
                name="employeeCode"
                defaultValue={employee.employeeCode}
                required
              />
            </label>
          </div>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Login Email</span>
              <input
                className="input-field"
                type="email"
                name="email"
                defaultValue={employee.email}
                disabled={permanentAdmin}
                required
              />
            </label>
            <label className="form-group">
              <span>New Password (Optional)</span>
              <input
                className="input-field"
                type="password"
                name="newPassword"
                minLength={8}
                placeholder="Leave blank to keep current"
                autoComplete="new-password"
              />
            </label>
          </div>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Position (Title)</span>
              <input className="input-field" name="title" defaultValue={employee.title} required />
            </label>
            <label className="form-group">
              <span>Department / Team</span>
              <select
                className="input-field"
                name="department"
                defaultValue={permanentAdmin ? "Unassigned" : employee.department}
                disabled={permanentAdmin}
              >
                <option value="Unassigned">
                  {permanentAdmin ? "No Team (Top Level / Unassigned)" : "No Team (Unassigned)"}
                </option>
                {!permanentAdmin &&
                  teams.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Phone</span>
              <input className="input-field" name="phone" defaultValue={employee.phone} />
            </label>
            <label className="form-group">
              <span>Location</span>
              <input className="input-field" name="location" defaultValue={employee.location} />
            </label>
          </div>
          <label className="form-group">
            <span>Gender (Org Chart Avatar)</span>
            <select
              className="input-field"
              name="gender"
              defaultValue={employee.gender ?? "male"}
            >
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Dashboard Access</span>
              <select
                className="input-field"
                name="role"
                defaultValue={permanentAdmin ? "admin" : employee.role}
                disabled={permanentAdmin}
              >
                <option value="employee">Employee Dashboard</option>
                <option value="manager">Manager Dashboard</option>
                <option value="executive">Executive Dashboard</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label className="form-group">
              <span>Account Role (Type Role)</span>
              <input
                className="input-field"
                type="text"
                name="roleLabel"
                defaultValue={permanentAdmin ? "Admin" : formatEmployeeRoleLabel(employee)}
                disabled={permanentAdmin}
                placeholder="e.g. Executive, CEO, Manager, Employee"
                required
              />
            </label>
          </div>
          <label className="form-group">
            <span>Reports To (Zerobots / Executive / Manager)</span>
            <select
              className="input-field"
              name="reportsTo"
              defaultValue={permanentAdmin ? "" : employee.reportsTo ?? ""}
              disabled={permanentAdmin}
            >
              <ReportsToOptions employees={employees} excludeEmployeeId={employee.id} />
            </select>
          </label>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Verification Status</span>
              <select
                className="input-field"
                name="verificationStatus"
                defaultValue={permanentAdmin ? "verified" : employee.verificationStatus}
                disabled={permanentAdmin}
              >
                <option value="pending">Pending Verification</option>
                <option value="verified">Verified</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label className="form-group">
              <span>Google Authenticator 2FA</span>
              <select
                className="input-field"
                name="twoFactorEnforced"
                defaultValue={String(employee.twoFactorEnforced)}
              >
                <option value="true">Required on Login</option>
                <option value="false">Optional</option>
              </select>
            </label>
          </div>
          <div className="modal-footer">
            {canAssignToEmployee && (
              <button type="button" className="btn btn-secondary" onClick={onAssignTask}>
                + Assign Task
              </button>
            )}
            <button type="submit" className="btn btn-primary">
              Save Account &amp; Position
            </button>
          </div>
        </form>
      ) : (
        <div className="modal-form">
          <p className="subtitle">
            {employee.title} • {employee.email}
          </p>
          <div className="policy-item">
            <strong>Department:</strong> {employee.department}
            <br />
            <strong>Location:</strong> {employee.location}
            <br />
            <strong>Phone:</strong> {employee.phone}
            <br />
            <strong>Status:</strong> {employee.verificationStatus}
            <br />
            <strong>Open Tasks:</strong> {openTaskCount}
          </div>
          <div className="modal-footer">
            {canAssignToEmployee && (
              <button type="button" className="btn btn-primary" onClick={onAssignTask}>
                + Assign Task
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function AssignOrgMemberModal({
  employees,
  teams,
  onClose,
  onAssign,
}: {
  employees: EmployeeItem[];
  teams: TeamItem[];
  onClose: () => void;
  onAssign: (empId: string, patch: Partial<EmployeeItem>) => void;
}) {
  const candidates = employees.filter((e) => !isPermanentAdminEmail(e.email));
  const [selectedId, setSelectedId] = useState(candidates[0]?.id ?? "");
  const chosen = candidates.find((c) => c.id === selectedId) ?? candidates[0];
  const defaultAdminId = employees.find((l) => l.role === "admin")?.id ?? "";

  return (
    <Modal title="Assign Person to Org Chart" onClose={onClose}>
      {candidates.length === 0 ? (
        <div className="modal-form">
          <div className="org-empty">
            No registered members available yet. Once someone registers (or is added in Admin Console),
            you can assign their role and place them below Admin here.
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      ) : (
        <form
          className="modal-form"
          key={chosen?.id}
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            const fd = new FormData(e.currentTarget);
            const typedRoleLabel = String(
              fd.get("roleLabel") || formatEmployeeRoleLabel(chosen)
            ).trim();
            onAssign(chosen.id, {
              title: String(fd.get("title") || chosen.title).trim(),
              role: (fd.get("role") as EmployeeItem["role"]) || inferSystemRoleFromLabel(typedRoleLabel),
              roleLabel: typedRoleLabel || "Employee",
              department: String(fd.get("department") || "Unassigned"),
              reportsTo: String(fd.get("reportsTo") || "") || null,
              verificationStatus: "verified",
            });
          }}
        >
          <label className="form-group">
            <span>Select Registered Person</span>
            <select
              className="input-field"
              value={chosen?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {candidates.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.employeeCode} • {emp.email} • {emp.verificationStatus})
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Dashboard Access</span>
              <select
                className="input-field"
                name="role"
                defaultValue={chosen?.role === "admin" ? "executive" : chosen?.role ?? "executive"}
              >
                <option value="executive">Executive Dashboard</option>
                <option value="manager">Manager Dashboard</option>
                <option value="employee">Employee Dashboard</option>
              </select>
            </label>
            <label className="form-group">
              <span>Account Role (Type Role)</span>
              <input
                className="input-field"
                type="text"
                name="roleLabel"
                defaultValue={chosen ? formatEmployeeRoleLabel(chosen) : "Executive"}
                placeholder="e.g. Executive, CEO, Manager, Employee"
                required
              />
            </label>
          </div>
          <label className="form-group">
            <span>Position / Title</span>
            <input
              className="input-field"
              name="title"
              defaultValue={chosen?.title || "Executive"}
              required
            />
          </label>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Reports To (Zerobots / Executive / Manager)</span>
              <select
                className="input-field"
                name="reportsTo"
                defaultValue={chosen?.reportsTo ?? defaultAdminId}
              >
                <ReportsToOptions employees={employees} excludeEmployeeId={chosen?.id} />
              </select>
            </label>
            <label className="form-group">
              <span>Team</span>
              <select
                className="input-field"
                name="department"
                defaultValue={chosen?.department ?? "Unassigned"}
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
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Confirm &amp; Place in Org Chart
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EditMyProfileModal({
  profile,
  onClose,
  onSave,
}: {
  profile: {
    name: string;
    email: string;
    employeeCode?: string;
    roleLabel: string;
    department: string;
    phone: string;
    location: string;
    gender?: "male" | "female";
    photoUrl?: string;
  };
  onClose: () => void;
  onSave: (payload: {
    name: string;
    phone: string;
    location: string;
    gender: "male" | "female";
    photoUrl?: string;
    newPassword?: string;
  }) => void | Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string>(profile.photoUrl ?? "");

  return (
    <Modal title="Edit My Personal Profile" onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const newPassword = String(fd.get("newPassword") || "");
          setSaving(true);
          try {
            await onSave({
              name: String(fd.get("name") || profile.name).trim(),
              phone: String(fd.get("phone") || "").trim(),
              location: String(fd.get("location") || "").trim(),
              gender: fd.get("gender") === "female" ? "female" : "male",
              photoUrl: photoPreview,
              newPassword: newPassword || undefined,
            });
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="policy-item" style={{ fontSize: "0.86rem" }}>
          {profile.employeeCode && (
            <>
              <strong>User ID:</strong> {profile.employeeCode} •{" "}
            </>
          )}
          <strong>Email:</strong> {profile.email}
          <br />
          <strong>Role:</strong> {profile.roleLabel} • <strong>Team:</strong>{" "}
          {profile.department === "Unassigned" ? "No Team" : profile.department}
        </div>

        <div className="policy-item" style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <div className="avatar" style={{ width: "52px", height: "52px", fontSize: "1rem" }}>
            {photoPreview ? (
              <img
                src={photoPreview}
                alt={profile.name}
                style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
              />
            ) : (
              profile.name.slice(0, 2).toUpperCase()
            )}
          </div>
          <div style={{ flex: 1, minWidth: "180px" }}>
            <div style={{ fontWeight: 600, fontSize: "0.86rem", marginBottom: "4px" }}>
              Profile Photo
            </div>
            <div className="row-actions">
              <label className="btn btn-secondary btn-sm" style={{ cursor: "pointer" }}>
                Choose Photo
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await resizeProfilePhoto(file).catch(() => "");
                    if (dataUrl) setPhotoPreview(dataUrl);
                  }}
                />
              </label>
              {photoPreview && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setPhotoPreview("")}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="form-grid-two">
          <label className="form-group">
            <span>Full Name</span>
            <input className="input-field" name="name" defaultValue={profile.name} required />
          </label>
          <label className="form-group">
            <span>Gender (Avatar)</span>
            <select
              className="input-field"
              name="gender"
              defaultValue={profile.gender ?? "male"}
            >
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
        </div>

        <div className="form-grid-two">
          <label className="form-group">
            <span>Phone</span>
            <input
              className="input-field"
              name="phone"
              defaultValue={profile.phone}
              placeholder="e.g. +91 98765 43210"
            />
          </label>
          <label className="form-group">
            <span>Location</span>
            <input
              className="input-field"
              name="location"
              defaultValue={profile.location}
              placeholder="e.g. Bengaluru Lab"
            />
          </label>
        </div>

        <label className="form-group">
          <span>Change Password (Optional)</span>
          <input
            className="input-field"
            type="password"
            name="newPassword"
            minLength={8}
            placeholder="Leave blank to keep current password"
            autoComplete="new-password"
          />
        </label>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Personal Details"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
