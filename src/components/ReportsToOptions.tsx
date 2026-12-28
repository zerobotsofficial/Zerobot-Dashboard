import { formatEmployeeRoleLabel, type EmployeeItem } from "@/lib/dashboard-data";

export default function ReportsToOptions({
  employees,
  excludeEmployeeId,
}: {
  employees: EmployeeItem[];
  excludeEmployeeId?: string;
}) {
  const candidates = employees.filter(
    (emp) => emp.id !== excludeEmployeeId && emp.verificationStatus !== "suspended"
  );
  const admins = candidates.filter((emp) => emp.role === "admin");
  const managers = candidates.filter((emp) => emp.role === "manager");
  const members = candidates.filter((emp) => emp.role === "employee");

  return (
    <>
      <option value="">Top Level (No Manager)</option>
      {admins.length > 0 && (
        <optgroup label="Admins">
          {admins.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} (Admin)
            </option>
          ))}
        </optgroup>
      )}
      {managers.length > 0 && (
        <optgroup label="Managers">
          {managers.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} ({formatEmployeeRoleLabel(emp)}
              {emp.department && emp.department !== "Unassigned" ? ` • ${emp.department}` : ""})
            </option>
          ))}
        </optgroup>
      )}
      {members.length > 0 && (
        <optgroup label="Employees">
          {members.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} ({formatEmployeeRoleLabel(emp)}
              {emp.department && emp.department !== "Unassigned" ? ` • ${emp.department}` : ""})
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
