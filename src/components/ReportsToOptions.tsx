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
  const zerobotsAdmins = candidates.filter((emp) => emp.role === "admin");
  const executives = candidates.filter((emp) => emp.role === "executive");
  const managersAndEmployees = candidates.filter(
    (emp) => emp.role === "manager" || emp.role === "employee"
  );

  return (
    <>
      <option value="">Top Level (No Manager)</option>
      {zerobotsAdmins.length > 0 && (
        <optgroup label="Zerobots">
          {zerobotsAdmins.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} (Admin)
            </option>
          ))}
        </optgroup>
      )}
      {executives.length > 0 && (
        <optgroup label="Executives">
          {executives.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} ({formatEmployeeRoleLabel(emp)})
            </option>
          ))}
        </optgroup>
      )}
      {managersAndEmployees.length > 0 && (
        <optgroup label="Managers & Employees">
          {managersAndEmployees.map((emp) => (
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
