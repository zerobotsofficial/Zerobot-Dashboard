"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import ReportsToOptions from "@/components/ReportsToOptions";
import {
  formatEmployeeRoleLabel,
  formatShortDate,
  getTaskType,
  inferSystemRoleFromLabel,
  isPermanentAdminEmail,
  parseTaskDate,
  type AnnouncementItem,
  type DepartmentName,
  type EmployeeItem,
  type ProjectItem,
  type SprintItem,
  type TaskItem,
  type TeamItem,
  type VerificationStatus,
  type WorkItemType,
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
  currentEmployeeId?: string | null;
  initialType?: WorkItemType;
  initialSprintId?: string | null;
  initialParentFeatureId?: string | null;
  initialTeam: DepartmentName;
  initialAssigneeId: string;
  visibleTeams: TeamItem[];
  assignableEmployees: EmployeeItem[];
  managers: EmployeeItem[];
  sprints: SprintItem[];
  features: TaskItem[];
  onClose: () => void;
  onAssign: (task: TaskItem, assigneeName: string) => void;
}

export function AssignTaskModal({
  userRole,
  userName,
  currentEmployeeId,
  initialType = "story",
  initialSprintId = null,
  initialParentFeatureId = null,
  initialTeam,
  initialAssigneeId,
  visibleTeams,
  assignableEmployees,
  managers,
  sprints,
  features,
  onClose,
  onAssign,
}: AssignTaskModalProps) {
  const isAdmin = userRole === "admin";
  const isEmployee = userRole === "employee";
  const [workType, setWorkType] = useState<WorkItemType>(
    isAdmin ? initialType : "story"
  );
  const [selectedSprintId, setSelectedSprintId] = useState<string>(initialSprintId ?? "");
  const [selectedParentId, setSelectedParentId] = useState<string>(
    initialParentFeatureId ?? ""
  );
  const [selectedTeam, setSelectedTeam] = useState<DepartmentName>(initialTeam);

  const baseCandidates = workType === "feature" ? managers : assignableEmployees;
  const teamFiltered = baseCandidates.filter((e) => e.department === selectedTeam);
  const optionsList = teamFiltered.length > 0 ? teamFiltered : baseCandidates;
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>(
    isEmployee ? currentEmployeeId ?? "" : initialAssigneeId
  );

  useEffect(() => {
    if (isEmployee) {
      setSelectedAssigneeId(currentEmployeeId ?? "");
      return;
    }
    if (!optionsList.some((e) => e.id === selectedAssigneeId)) {
      setSelectedAssigneeId(optionsList[0]?.id ?? "");
    }
  }, [optionsList, selectedAssigneeId, isEmployee, currentEmployeeId]);

  const modalTitle =
    workType === "feature"
      ? "Create Feature (Admin → Manager)"
      : isEmployee
        ? "Create My User Story"
        : isAdmin
          ? "Create User Story (Admin → Member)"
          : "Create User Story (Manager → Team)";

  return (
    <Modal title={modalTitle} onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const resolvedAssigneeId = isEmployee
            ? currentEmployeeId ?? ""
            : selectedAssigneeId;
          const assignee = isEmployee
            ? { id: resolvedAssigneeId, name: userName }
            : optionsList.find((emp) => emp.id === resolvedAssigneeId);
          if (!assignee || !resolvedAssigneeId) return;
          const dueRaw = String(fd.get("dueDate") || "");
          const newTask: TaskItem = {
            id: `${workType === "feature" ? "f" : "us"}-${Date.now()}`,
            type: workType,
            sprintId: selectedSprintId || null,
            parentFeatureId: workType === "story" ? selectedParentId || null : null,
            title: String(fd.get("title") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            team: selectedTeam,
            assigneeId: resolvedAssigneeId,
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
            {workType === "feature"
              ? "Feature = main project assigned by Admin to a verified Manager"
              : isEmployee
                ? "Create a User Story for yourself and map it to a Sprint or Feature"
                : "User Story = task linked to a Feature and Sprint"}
          </span>
        </div>

        {isAdmin && (
          <div className="segmented" role="tablist" aria-label="Work item type">
            <button
              type="button"
              className={workType === "feature" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => setWorkType("feature")}
            >
              Feature (to Manager)
            </button>
            <button
              type="button"
              className={workType === "story" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => setWorkType("story")}
            >
              User Story (Task)
            </button>
          </div>
        )}

        <div className="form-grid-two">
          <label className="form-group">
            <span>Sprint Timeline</span>
            <select
              className="input-field"
              value={selectedSprintId}
              onChange={(e) => setSelectedSprintId(e.target.value)}
            >
              <option value="">Backlog / Unscheduled</option>
              {sprints.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.startDate} → {sp.endDate})
                </option>
              ))}
            </select>
          </label>

          {workType === "story" ? (
            <label className="form-group">
              <span>Parent Feature (Optional)</span>
              <select
                className="input-field"
                value={selectedParentId}
                onChange={(e) => {
                  const nextParent = e.target.value;
                  setSelectedParentId(nextParent);
                  const feat = features.find((f) => f.id === nextParent);
                  if (feat?.sprintId && !selectedSprintId) {
                    setSelectedSprintId(feat.sprintId);
                  }
                }}
              >
                <option value="">No Parent Feature</option>
                {features.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="form-group">
              <span>Team</span>
              <select
                className="input-field"
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                required
              >
                <option value="Unassigned">No Team (Unassigned)</option>
                {visibleTeams.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="form-grid-two">
          {workType === "story" && (
            <label className="form-group">
              <span>Team</span>
              <select
                className="input-field"
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                disabled={isEmployee}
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
          )}

          {!isEmployee && (
            <label className="form-group">
              <span>
                {workType === "feature"
                  ? "Assign Feature To (Manager)"
                  : "Assign Story To"}
              </span>
              <select
                className="input-field"
                value={selectedAssigneeId}
                onChange={(e) => setSelectedAssigneeId(e.target.value)}
                required
              >
                {optionsList.length === 0 && (
                  <option value="">
                    {workType === "feature"
                      ? "No verified Managers available"
                      : "No assignable members available"}
                  </option>
                )}
                {optionsList.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} — {formatEmployeeRoleLabel(emp)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="form-group">
          <span>{workType === "feature" ? "Feature Title" : "User Story Title"}</span>
          <input
            className="input-field"
            name="title"
            placeholder={
              workType === "feature"
                ? "e.g. Autonomous Navigation v2"
                : "e.g. Calibrate ultrasonic sensors on Unit R-12"
            }
            required
          />
        </label>
        <label className="form-group">
          <span>Description / Acceptance Criteria</span>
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
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!isEmployee && optionsList.length === 0}
          >
            {workType === "feature" ? "Create Feature" : "Create User Story"}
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
  sprints: SprintItem[];
  features: TaskItem[];
  isAdmin: boolean;
  onClose: () => void;
  onSave: (updated: TaskItem) => void;
}

export function EditTaskModal({
  task,
  visibleTeams,
  assignableEmployees,
  employeeById,
  sprints,
  features,
  isAdmin,
  onClose,
  onSave,
}: EditTaskModalProps) {
  const itemType = getTaskType(task);
  const assigneeOptions =
    !assignableEmployees.some((e) => e.id === task.assigneeId) && employeeById.get(task.assigneeId)
      ? [employeeById.get(task.assigneeId)!, ...assignableEmployees]
      : assignableEmployees;

  return (
    <Modal title={itemType === "feature" ? "Edit Feature" : "Edit User Story"} onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const nextStatus = fd.get("status") as TaskItem["status"];
          const updated: TaskItem = {
            ...task,
            type: itemType,
            sprintId: String(fd.get("sprintId") || "") || null,
            parentFeatureId:
              itemType === "story" ? String(fd.get("parentFeatureId") || "") || null : null,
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
            <span>Sprint Timeline</span>
            <select className="input-field" name="sprintId" defaultValue={task.sprintId ?? ""}>
              <option value="">Backlog / Unscheduled</option>
              {sprints.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.startDate} → {sp.endDate})
                </option>
              ))}
            </select>
          </label>
          {itemType === "story" ? (
            <label className="form-group">
              <span>Parent Feature (Optional)</span>
              <select
                className="input-field"
                name="parentFeatureId"
                defaultValue={task.parentFeatureId ?? ""}
              >
                <option value="">No Parent Feature</option>
                {features
                  .filter((f) => f.id !== task.id)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <label className="form-group">
              <span>Team</span>
              <select className="input-field" name="team" defaultValue={task.team} disabled={!isAdmin}>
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
          )}
        </div>
        <div className="form-grid-two">
          {itemType === "story" && (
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
          )}
          <label className="form-group">
            <span>Assignee</span>
            <select
              className="input-field"
              name="assigneeId"
              defaultValue={task.assigneeId}
              disabled={itemType === "feature" && !isAdmin}
            >
              {assigneeOptions.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.department})
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="form-group">
          <span>Title</span>
          <input className="input-field" name="title" defaultValue={task.title} required />
        </label>
        <label className="form-group">
          <span>Description / Notes</span>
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
            Save Changes
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function SprintModal({
  sprint,
  onClose,
  onSave,
}: {
  sprint?: SprintItem | null;
  onClose: () => void;
  onSave: (payload: Omit<SprintItem, "id">) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const twoWeeks = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  return (
    <Modal title={sprint ? `Edit ${sprint.name}` : "Create New Sprint"} onClose={onClose}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          onSave({
            name: String(fd.get("name") || "").trim(),
            goal: String(fd.get("goal") || "").trim(),
            startDate: String(fd.get("startDate") || today),
            endDate: String(fd.get("endDate") || twoWeeks),
            status: fd.get("status") as SprintItem["status"],
          });
        }}
      >
        <div className="form-grid-two">
          <label className="form-group">
            <span>Sprint Name</span>
            <input
              className="input-field"
              name="name"
              defaultValue={sprint?.name ?? ""}
              placeholder="e.g. Sprint 1"
              required
            />
          </label>
          <label className="form-group">
            <span>Status</span>
            <select
              className="input-field"
              name="status"
              defaultValue={sprint?.status ?? "Planned"}
            >
              <option value="Planned">Planned</option>
              <option value="Active">Active</option>
              <option value="Completed">Completed</option>
            </select>
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Start Date</span>
            <input
              className="input-field"
              type="date"
              name="startDate"
              defaultValue={sprint?.startDate ?? today}
              required
            />
          </label>
          <label className="form-group">
            <span>End Date</span>
            <input
              className="input-field"
              type="date"
              name="endDate"
              defaultValue={sprint?.endDate ?? twoWeeks}
              required
            />
          </label>
        </div>
        <label className="form-group">
          <span>Sprint Goal / Milestone (Optional)</span>
          <textarea
            className="input-field"
            name="goal"
            rows={2}
            defaultValue={sprint?.goal ?? ""}
            placeholder="e.g. Complete sensor calibration feature and core user stories"
          />
        </label>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {sprint ? "Save Sprint" : "Create Sprint"}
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
            <span>Initial Password (Optional for Google Auth)</span>
            <input
              className="input-field"
              type="password"
              name="password"
              minLength={8}
              placeholder="Min 8 chars, or leave blank for Google"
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
              placeholder="e.g. Manager, Team Lead, Employee"
              required
            />
          </label>
        </div>
        <div className="form-grid-two">
          <label className="form-group">
            <span>Reports To (Admin / Manager)</span>
            <select className="input-field" name="reportsTo" defaultValue={employees[0]?.id ?? ""}>
              <ReportsToOptions employees={employees} />
            </select>
          </label>
          <label className="form-group">
            <span>Verification Status</span>
            <select className="input-field" name="verificationStatus" defaultValue="verified">
              <option value="verified">Verified (Active)</option>
              <option value="suspended">Suspended</option>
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
                placeholder="e.g. Manager, Team Lead, Employee"
                required
              />
            </label>
          </div>
          <label className="form-group">
            <span>Reports To (Admin / Manager)</span>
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
                defaultValue={chosen?.role === "admin" ? "manager" : chosen?.role ?? "manager"}
              >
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
                defaultValue={chosen ? formatEmployeeRoleLabel(chosen) : "Manager"}
                placeholder="e.g. Manager, Team Lead, Employee"
                required
              />
            </label>
          </div>
          <label className="form-group">
            <span>Position / Title</span>
            <input
              className="input-field"
              name="title"
              defaultValue={chosen?.title || "Manager"}
              required
            />
          </label>
          <div className="form-grid-two">
            <label className="form-group">
              <span>Reports To (Admin / Manager)</span>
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

export function LogUpdateModal({
  userRole,
  tasks,
  initialTaskId = null,
  initialRequestedStatus = null,
  onClose,
  onSubmit,
}: {
  userRole: EmployeeRole;
  tasks: TaskItem[];
  initialTaskId?: string | null;
  initialRequestedStatus?: TaskItem["status"] | null;
  onClose: () => void;
  onSubmit: (payload: {
    date: string;
    taskId: string | null;
    title: string;
    workUpdate: string;
    requestedStatus: TaskItem["status"] | null;
  }) => void | Promise<void>;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(initialTaskId ?? "");
  const linkedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;
  const [title, setTitle] = useState<string>(linkedTask?.title ?? "");
  const [workUpdate, setWorkUpdate] = useState("");
  const [requestedStatus, setRequestedStatus] = useState<string>(
    initialRequestedStatus ?? ""
  );
  const [submitting, setSubmitting] = useState(false);

  return (
    <Modal
      title={linkedTask ? "Post Comment & Status Update" : "Post Daily Work Update"}
      onClose={onClose}
    >
      <form
        className="modal-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!workUpdate.trim()) return;
          const finalTitle = title.trim() || linkedTask?.title || "Daily Work Update";
          setSubmitting(true);
          try {
            await onSubmit({
              date: new Date().toISOString().slice(0, 10),
              taskId: selectedTaskId || null,
              title: finalTitle,
              workUpdate: workUpdate.trim(),
              requestedStatus:
                selectedTaskId && requestedStatus
                  ? (requestedStatus as TaskItem["status"])
                  : null,
            });
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <div className="org-chain-pill">
          <span className="status-dot" />
          <span>
            {userRole === "employee"
              ? "Manager approval is required before your requested status change is applied and points (0–10) are awarded."
              : "Updates linked to a User Story or Feature go to upper hierarchy for approval & points (0–10)."}
          </span>
        </div>

        <label className="form-group">
          <span>Linked User Story / Feature</span>
          <select
            className="input-field"
            value={selectedTaskId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedTaskId(nextId);
              const t = tasks.find((x) => x.id === nextId);
              if (t) setTitle(t.title);
              else setRequestedStatus("");
            }}
          >
            <option value="">Standalone / Ad-hoc daily update</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                [{getTaskType(t) === "feature" ? "Feature" : "Story"}] {t.title} ({t.status})
              </option>
            ))}
          </select>
        </label>

        {linkedTask && (
          <label className="form-group">
            <span>Request Status Change (Applied on Manager Approval)</span>
            <select
              className="input-field"
              value={requestedStatus}
              onChange={(e) => setRequestedStatus(e.target.value)}
            >
              <option value="">
                Keep current status ({linkedTask.status}) — comment only
              </option>
              {linkedTask.status !== "To Do" && (
                <option value="To Do">Move to: To Do</option>
              )}
              {linkedTask.status !== "In Progress" && (
                <option value="In Progress">Move to: In Progress</option>
              )}
              {linkedTask.status !== "Done" && (
                <option value="Done">Move to: Done</option>
              )}
            </select>
          </label>
        )}

        <label className="form-group">
          <span>Update Title</span>
          <input
            className="input-field"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={linkedTask?.title ?? "e.g. Completed LiDAR mount calibration"}
            required
          />
        </label>

        <label className="form-group">
          <span>Comment / Daily Work Update</span>
          <textarea
            className="input-field"
            rows={3}
            value={workUpdate}
            onChange={(e) => setWorkUpdate(e.target.value)}
            placeholder="Describe what you worked on, progress made, or blockers..."
            required
          />
        </label>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? "Submitting..."
              : requestedStatus
                ? "Submit for Manager Approval"
                : "Post Update"}
          </button>
        </div>
        <input type="hidden" value={todayIso} readOnly />
      </form>
    </Modal>
  );
}
