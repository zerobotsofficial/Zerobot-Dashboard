"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import {
  formatShortDate,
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

interface AssignTaskModalProps {
  isAdmin: boolean;
  userName: string;
  initialTeam: DepartmentName;
  initialAssigneeId: string;
  visibleTeams: TeamItem[];
  assignableEmployees: EmployeeItem[];
  onClose: () => void;
  onAssign: (task: TaskItem, assigneeName: string) => void;
}

export function AssignTaskModal({
  isAdmin,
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

  return (
    <Modal
      title={
        isAdmin
          ? "Assign Task to Manager (CEO → Manager)"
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
            {isAdmin
              ? "CEO delegates tasks to Managers only"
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
            <span>{isAdmin ? "Assign To (Manager)" : "Assign To (Employee)"}</span>
            <select
              className="input-field"
              value={selectedAssigneeId}
              onChange={(e) => setSelectedAssigneeId(e.target.value)}
              required
            >
              {optionsList.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} — {emp.title}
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
  teamLeads,
  onClose,
  onCreate,
}: {
  employeeCount: number;
  allowedDomain: string;
  teams: TeamItem[];
  teamLeads: EmployeeItem[];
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
          onCreate(
            {
              id: `e-${Date.now()}`,
              employeeCode: String(
                fd.get("employeeCode") || `ZB-${String(employeeCount + 1).padStart(3, "0")}`
              ).trim(),
              name: String(fd.get("name") || "").trim(),
              email: String(fd.get("email") || "").trim().toLowerCase(),
              phone: String(fd.get("phone") || "").trim(),
              title: String(fd.get("title") || "Team Member").trim(),
              department: String(fd.get("department") || teams[0]?.name || "Unassigned"),
              role: fd.get("role") as EmployeeItem["role"],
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
              {teams.length === 0 && <option value="Unassigned">No Team (Unassigned)</option>}
              {teams.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-group">
            <span>Role</span>
            <select className="input-field" name="role" defaultValue="employee">
              <option value="employee">Employee</option>
              <option value="manager">Team Lead (Manager)</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Reports To (Executive / Manager)</span>
            <select className="input-field" name="reportsTo" defaultValue={teamLeads[0]?.id ?? ""}>
              <option value="">Top Level (No Manager)</option>
              <optgroup label="Executive / CEO">
                {teamLeads
                  .filter((lead) => lead.role === "admin")
                  .map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.name} ({lead.title})
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Managers / Team Leads">
                {teamLeads
                  .filter((lead) => lead.role === "manager")
                  .map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.name} ({lead.department})
                    </option>
                  ))}
              </optgroup>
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
        <label className="form-group">
          <span>Location</span>
          <input className="input-field" name="location" defaultValue="Robotics Bay" />
        </label>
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
  teamLeads,
  openTaskCount,
  canAssignToEmployee,
  onClose,
  onSave,
  onAssignTask,
}: {
  employee: EmployeeItem;
  isAdmin: boolean;
  teams: TeamItem[];
  teamLeads: EmployeeItem[];
  openTaskCount: number;
  canAssignToEmployee: boolean;
  onClose: () => void;
  onSave: (patch: Partial<EmployeeItem>) => void;
  onAssignTask: () => void;
}) {
  return (
    <Modal title={`${employee.name} (${employee.employeeCode})`} onClose={onClose}>
      {isAdmin ? (
        <form
          className="modal-form"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const permanentAdmin = isPermanentAdminEmail(employee.email);
            onSave({
              title: String(fd.get("title") || "").trim(),
              phone: String(fd.get("phone") || "").trim(),
              location: String(fd.get("location") || "").trim(),
              department: String(fd.get("department") || employee.department),
              role: permanentAdmin
                ? "admin"
                : (fd.get("role") as EmployeeItem["role"]),
              reportsTo: String(fd.get("reportsTo") || "") || null,
              verificationStatus: permanentAdmin
                ? "verified"
                : (fd.get("verificationStatus") as VerificationStatus),
              twoFactorEnforced: fd.get("twoFactorEnforced") === "true",
            });
          }}
        >
          <p className="subtitle">
            {employee.email} • Joined {employee.joinedDate}
          </p>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Position (Title)</span>
              <input className="input-field" name="title" defaultValue={employee.title} required />
            </label>
            <label className="form-group">
              <span>Department / Team</span>
              <select className="input-field" name="department" defaultValue={employee.department}>
                {(teams.length === 0 || employee.department === "Unassigned") && (
                  <option value="Unassigned">No Team (Unassigned)</option>
                )}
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
              <span>Phone</span>
              <input className="input-field" name="phone" defaultValue={employee.phone} />
            </label>
            <label className="form-group">
              <span>Location</span>
              <input className="input-field" name="location" defaultValue={employee.location} />
            </label>
          </div>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Account Role</span>
              <select
                className="input-field"
                name="role"
                defaultValue={isPermanentAdminEmail(employee.email) ? "admin" : employee.role}
                disabled={isPermanentAdminEmail(employee.email)}
              >
                <option value="employee">Employee</option>
                <option value="manager">Team Lead (Manager)</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label className="form-group">
              <span>Reports To (Executive / Manager)</span>
              <select className="input-field" name="reportsTo" defaultValue={employee.reportsTo ?? ""}>
                <option value="">Top Level (No Manager)</option>
                <optgroup label="Executive / CEO">
                  {teamLeads
                    .filter((lead) => lead.role === "admin" && lead.id !== employee.id)
                    .map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.name} ({lead.title})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Managers / Team Leads">
                  {teamLeads
                    .filter((lead) => lead.role === "manager" && lead.id !== employee.id)
                    .map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.name} ({lead.department})
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>
          </div>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Verification Status</span>
              <select
                className="input-field"
                name="verificationStatus"
                defaultValue={
                  isPermanentAdminEmail(employee.email) ? "verified" : employee.verificationStatus
                }
                disabled={isPermanentAdminEmail(employee.email)}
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
              Save Position &amp; Account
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
