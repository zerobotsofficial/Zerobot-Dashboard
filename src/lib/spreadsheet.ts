import * as XLSX from "xlsx";
import type { EmployeeItem, SheetProgressRow } from "@/lib/dashboard-data";

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeStatus(raw: unknown): SheetProgressRow["status"] {
  const val = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (
    val.includes("done") ||
    val.includes("complete") ||
    val.includes("approv") ||
    val.includes("finish") ||
    val === "100%" ||
    val === "yes"
  ) {
    return "Completed";
  }
  if (
    val.includes("progress") ||
    val.includes("working") ||
    val.includes("active") ||
    val.includes("review")
  ) {
    return "In Progress";
  }
  return "Pending";
}

function normalizeDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === "number" && raw > 25000 && raw < 70000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }
  const str = String(raw ?? "").trim();
  if (!str) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function pickField(row: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") {
      return row[k];
    }
  }
  return undefined;
}

export function resolveDownloadableSheetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  // Convert standard Google Sheets edit/view URL into live XLSX export URL
  const gsheetMatch = trimmed.match(
    /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i
  );
  if (gsheetMatch && !trimmed.includes("/export") && !trimmed.includes("output=csv")) {
    const id = gsheetMatch[1];
    const gidMatch = trimmed.match(/gid=(\d+)/);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : "";
    return `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx${gidParam}`;
  }

  // Convert OneDrive/SharePoint link if download param missing
  if (
    (trimmed.includes("sharepoint.com") || trimmed.includes("1drv.ms")) &&
    !trimmed.includes("download=1")
  ) {
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}download=1`;
  }

  return trimmed;
}

export function parseSpreadsheetBuffer(
  buffer: Buffer | Uint8Array,
  employees: EmployeeItem[],
  source: SheetProgressRow["source"] = "file-upload"
): SheetProgressRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const worksheet = workbook.Sheets[firstSheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: "",
    raw: true,
  });

  return normalizeSheetObjects(rawObjects, employees, source);
}

export function normalizeSheetObjects(
  rawObjects: Array<Record<string, unknown>>,
  employees: EmployeeItem[],
  source: SheetProgressRow["source"] = "slack-excel"
): SheetProgressRow[] {
  const empByCode = new Map(
    employees.map((e) => [e.employeeCode.trim().toLowerCase().replace(/[\s-]+/g, ""), e])
  );
  const empByEmail = new Map(employees.map((e) => [e.email.trim().toLowerCase(), e]));
  const empByName = new Map(employees.map((e) => [e.name.trim().toLowerCase(), e]));

  const parsed: SheetProgressRow[] = [];

  rawObjects.forEach((origRow, index) => {
    const row: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(origRow)) {
      row[normalizeHeader(key)] = val;
    }

    const rawName = String(
      pickField(row, ["employee_name", "employee", "name", "member", "member_name", "person"]) ?? ""
    ).trim();
    const rawCode = String(
      pickField(row, ["employee_id", "employee_code", "user_id", "emp_id", "code", "id"]) ?? ""
    ).trim();
    const rawEmail = String(
      pickField(row, ["email", "work_email", "employee_email", "mail"]) ?? ""
    )
      .trim()
      .toLowerCase();
    const rawTeam = String(
      pickField(row, ["team", "team_name", "department", "dept", "squad", "group"]) ?? ""
    ).trim();
    const rawTask = String(
      pickField(row, [
        "task",
        "task_title",
        "daily_task",
        "work",
        "work_update",
        "activity",
        "update",
        "title",
        "deliverable",
      ]) ?? ""
    ).trim();

    // Skip completely empty rows
    if (!rawName && !rawCode && !rawEmail && !rawTask) {
      return;
    }

    const matchedEmp =
      (rawEmail ? empByEmail.get(rawEmail) : undefined) ??
      (rawCode ? empByCode.get(rawCode.toLowerCase().replace(/[\s-]+/g, "")) : undefined) ??
      (rawName ? empByName.get(rawName.toLowerCase()) : undefined);

    const employeeName = rawName || matchedEmp?.name || rawCode || rawEmail || "Team Member";
    const employeeCode = rawCode || matchedEmp?.employeeCode || `ROW-${index + 1}`;
    const employeeEmail = rawEmail || matchedEmp?.email.toLowerCase() || "";
    const team =
      rawTeam ||
      (matchedEmp?.department && matchedEmp.department !== "Unassigned"
        ? matchedEmp.department
        : "General");

    const rawPoints = pickField(row, [
      "points",
      "score",
      "daily_points",
      "marks",
      "pts",
      "rating",
      "awarded_points",
    ]);
    const rawMax = pickField(row, ["max_points", "max_score", "total_points", "out_of"]);
    const maxPointsNum = Math.max(1, Number(rawMax) || 10);
    const parsedPoints = Number(rawPoints);
    const status = normalizeStatus(
      pickField(row, ["status", "state", "progress_status", "approval", "completion"])
    );
    const points = Number.isFinite(parsedPoints)
      ? Math.min(maxPointsNum, Math.max(0, parsedPoints))
      : status === "Completed"
        ? maxPointsNum
        : 0;

    const date = normalizeDate(
      pickField(row, ["date", "day", "log_date", "task_date", "updated_at", "timestamp"])
    );

    parsed.push({
      id: `sr-${date}-${index + 1}`,
      date,
      employeeCode,
      employeeEmail,
      employeeName,
      team,
      taskTitle: rawTask || `Daily Work (${date})`,
      status,
      points,
      maxPoints: maxPointsNum,
      source,
    });
  });

  return parsed;
}

export function buildTemplateWorkbookBuffer(employees: EmployeeItem[]): Buffer {
  const today = new Date().toISOString().slice(0, 10);
  const nonAdmins = employees.filter((e) => e.role !== "admin" && e.verificationStatus === "verified");
  const sampleRows =
    nonAdmins.length > 0
      ? nonAdmins.slice(0, 4).map((emp, idx) => ({
          Date: today,
          "Employee ID": emp.employeeCode,
          "Employee Name": emp.name,
          Email: emp.email,
          Team: emp.department === "Unassigned" ? "Robotics" : emp.department,
          Task:
            idx === 0
              ? "Autonomous navigation calibration & QA"
              : idx === 1
                ? "Motor controller firmware update"
                : "Daily sprint deliverable",
          Status: idx % 2 === 0 ? "Completed" : "In Progress",
          Points: idx % 2 === 0 ? 9 : 6,
          "Max Points": 10,
        }))
      : [
          {
            Date: today,
            "Employee ID": "ZB-002",
            "Employee Name": "Harish S",
            Email: "ceo@zerobots.in",
            Team: "Management Team",
            Task: "Q1 roadmap review & milestone signoff",
            Status: "Completed",
            Points: 10,
            "Max Points": 10,
          },
          {
            Date: today,
            "Employee ID": "ZB-003",
            "Employee Name": "Pratheesh E",
            Email: "pratheesh.e@zerobots.in",
            Team: "Robotics",
            Task: "Sensor fusion integration test",
            Status: "In Progress",
            Points: 7,
            "Max Points": 10,
          },
        ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Progress");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
