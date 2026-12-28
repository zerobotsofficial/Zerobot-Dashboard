import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  ANNOUNCEMENTS,
  EMPLOYEES,
  INITIAL_DAILY_LOGS,
  INITIAL_SPRINTS,
  INITIAL_TASKS,
  INITIAL_TEAMS,
  isPermanentAdminEmail,
  normalizeEmployeeRole,
  PROJECTS,
  type AnnouncementItem,
  type DailyTaskLog,
  type EmployeeItem,
  type ProjectItem,
  type SprintItem,
  type TaskItem,
  type TeamItem,
} from "@/lib/dashboard-data";

export interface SecurityPolicyState {
  enforceMfa: boolean;
  autoProvisionDomain: boolean;
  auditLogs: boolean;
}

export interface UserAccountRecord {
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
}

export interface DashboardSnapshot {
  projects: ProjectItem[];
  announcements: AnnouncementItem[];
  employees: EmployeeItem[];
  sprints: SprintItem[];
  tasks: TaskItem[];
  teams: TeamItem[];
  dailyLogs: DailyTaskLog[];
  policy: SecurityPolicyState;
  acksByEmail: Record<string, string[]>;
}

const DEFAULT_POLICY: SecurityPolicyState = {
  enforceMfa: true,
  autoProvisionDomain: true,
  auditLogs: true,
};

function getDefaultSnapshot(): DashboardSnapshot {
  return {
    projects: PROJECTS,
    announcements: ANNOUNCEMENTS,
    employees: EMPLOYEES,
    sprints: INITIAL_SPRINTS,
    tasks: INITIAL_TASKS,
    teams: INITIAL_TEAMS,
    dailyLogs: INITIAL_DAILY_LOGS,
    policy: DEFAULT_POLICY,
    acksByEmail: {},
  };
}

function shouldUseFirestore(): boolean {
  return process.env.USE_FIRESTORE === "true" || Boolean(process.env.FIREBASE_CONFIG);
}

// --- Cloud Firestore Backend (Production on Firebase App Hosting) ---
let firestoreInstance: Firestore | null = null;

function getFirestoreDb(): Firestore {
  if (firestoreInstance) return firestoreInstance;
  const app = getApps().length > 0 ? getApp() : initializeApp();
  const db = getFirestore(app);
  firestoreInstance = db;
  return db;
}

const LEGACY_DEMO_EMPLOYEE_EMAILS = new Set([
  "alex@zerobots.com",
  "sam@zerobots.com",
  "jordan@zerobots.com",
  "maya@zerobots.com",
  "liam@zerobots.com",
  "priya@zerobots.com",
  "noah@zerobots.com",
  "riya@zerobots.com",
  "devon@zerobots.com",
]);
const LEGACY_DEMO_PROJECT_IDS = new Set(["p1", "p2", "p3", "p4", "p5"]);
const LEGACY_DEMO_ANNOUNCEMENT_IDS = new Set(["a1", "a2", "a3"]);
const LEGACY_DEMO_TASK_IDS = new Set(["t1", "t2", "t3", "t4"]);

const LEGACY_DEMO_TEAM_IDS = new Set([
  "team-robotics",
  "team-engineering",
  "team-operations",
]);

function stripLegacyDemoFromSnapshot(snapshot: DashboardSnapshot): DashboardSnapshot {
  const removedEmployeeIds = new Set(
    snapshot.employees
      .filter((e) => LEGACY_DEMO_EMPLOYEE_EMAILS.has(e.email.toLowerCase()))
      .map((e) => e.id)
  );
  const employees = snapshot.employees.filter(
    (e) => !LEGACY_DEMO_EMPLOYEE_EMAILS.has(e.email.toLowerCase())
  );
  const projects = snapshot.projects.filter((p) => !LEGACY_DEMO_PROJECT_IDS.has(p.id));
  const announcements = snapshot.announcements.filter(
    (a) => !LEGACY_DEMO_ANNOUNCEMENT_IDS.has(a.id)
  );
  const tasks = snapshot.tasks.filter(
    (t) => !LEGACY_DEMO_TASK_IDS.has(t.id) && !removedEmployeeIds.has(t.assigneeId)
  );
  const teams = snapshot.teams
    .map((team) =>
      team.leadId && removedEmployeeIds.has(team.leadId) ? { ...team, leadId: null } : team
    )
    .filter((team) => {
      if (!LEGACY_DEMO_TEAM_IDS.has(team.id) || team.leadId) return true;
      const hasMembers = employees.some((e) => e.department === team.name);
      const hasTasks = tasks.some((t) => t.team === team.name);
      const hasProjects = projects.some((p) => p.department === team.name);
      return hasMembers || hasTasks || hasProjects;
    });
  return { ...snapshot, projects, announcements, employees, tasks, teams };
}

async function ensureFirestoreSeeded(db: Firestore): Promise<void> {
  const col = db.collection("zerobots_dashboard");
  const defaults = getDefaultSnapshot();
  const entries = Object.entries(defaults);
  const existing = await Promise.all(entries.map(([key]) => col.doc(key).get()));

  const batch = db.batch();
  let needsWrite = false;
  entries.forEach(([key, value], idx) => {
    if (!existing[idx]?.exists) {
      batch.set(col.doc(key), { value });
      needsWrite = true;
    }
  });
  if (needsWrite) {
    await batch.commit();
  }
}

async function getSnapshotFirestore(): Promise<DashboardSnapshot> {
  const db = getFirestoreDb();
  await ensureFirestoreSeeded(db);
  const col = db.collection("zerobots_dashboard");
  const defaults = getDefaultSnapshot();
  const keys = Object.keys(defaults) as Array<keyof DashboardSnapshot>;
  const docs = await Promise.all([
    ...keys.map((k) => col.doc(k).get()),
    col.doc("_legacy_demo_cleaned_v2").get(),
  ]);

  const result: DashboardSnapshot = { ...defaults };
  keys.forEach((key, idx) => {
    const data = docs[idx]?.data() as { value?: unknown } | undefined;
    if (data && data.value !== undefined) {
      (result as unknown as Record<string, unknown>)[key] = data.value;
    }
  });

  const alreadyCleaned = Boolean(docs[keys.length]?.exists);
  if (!alreadyCleaned) {
    const cleaned = stripLegacyDemoFromSnapshot(result);
    cleaned.employees = normalizeEmployeeRoles(cleaned.employees);
    const batch = db.batch();
    batch.set(col.doc("projects"), { value: cleaned.projects });
    batch.set(col.doc("announcements"), { value: cleaned.announcements });
    batch.set(col.doc("employees"), { value: cleaned.employees });
    batch.set(col.doc("tasks"), { value: cleaned.tasks });
    batch.set(col.doc("teams"), { value: cleaned.teams });
    batch.set(col.doc("_legacy_demo_cleaned_v2"), { cleanedAt: new Date().toISOString() });
    await batch.commit();
    return cleaned;
  }

  result.employees = normalizeEmployeeRoles(result.employees);
  return result;
}

function normalizeEmployeeRoles(employees: EmployeeItem[]): EmployeeItem[] {
  return employees.map((emp) => {
    if (isPermanentAdminEmail(emp.email)) {
      return {
        ...emp,
        role: "admin",
        roleLabel: "Admin",
        verificationStatus: "verified",
        reportsTo: null,
        department: "Unassigned",
        title: emp.title === "Founder & Admin" || !emp.title ? "Admin" : emp.title,
      };
    }
    return {
      ...emp,
      role: normalizeEmployeeRole(emp.role),
    };
  });
}

function enforcePermanentAdmins(employees: EmployeeItem[]): EmployeeItem[] {
  return normalizeEmployeeRoles(employees);
}

async function updateSnapshotFirestore(
  patch: Partial<DashboardSnapshot>
): Promise<DashboardSnapshot> {
  const db = getFirestoreDb();
  const col = db.collection("zerobots_dashboard");
  const batch = db.batch();
  let hasWrites = false;
  for (const [key, rawValue] of Object.entries(patch)) {
    if (rawValue !== undefined) {
      const value =
        key === "employees"
          ? enforcePermanentAdmins(rawValue as EmployeeItem[])
          : rawValue;
      batch.set(col.doc(key), { value });
      hasWrites = true;
    }
  }
  if (hasWrites) {
    await batch.commit();
  }
  return getSnapshotFirestore();
}

async function resetSnapshotFirestore(): Promise<DashboardSnapshot> {
  const db = getFirestoreDb();
  const col = db.collection("zerobots_dashboard");
  const defaults = getDefaultSnapshot();
  const batch = db.batch();
  for (const [key, value] of Object.entries(defaults)) {
    batch.set(col.doc(key), { value });
  }
  await batch.commit();
  return getSnapshotFirestore();
}

// --- Local SQLite Backend (Local Development Fallback) ---
let sqliteInstance: DatabaseSync | null = null;

function getSqliteDb(): DatabaseSync {
  if (sqliteInstance) return sqliteInstance;
  const dataDir = path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "zerobots.db");
  const db = new DatabaseSync(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS dashboard_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS totp_secrets (
      email TEXT PRIMARY KEY,
      secret TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounts (
      email TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  sqliteInstance = db;
  const defaults = getDefaultSnapshot();
  const selectStmt = db.prepare("SELECT value FROM dashboard_state WHERE key = ?");
  const insertStmt = db.prepare("INSERT OR IGNORE INTO dashboard_state (key, value) VALUES (?, ?)");
  for (const [key, value] of Object.entries(defaults)) {
    if (!selectStmt.get(key)) {
      insertStmt.run(key, JSON.stringify(value));
    }
  }
  return db;
}

function readSqliteKey<T>(db: DatabaseSync, key: string, fallback: T): T {
  const row = db.prepare("SELECT value FROM dashboard_state WHERE key = ?").get(key) as
    | { value?: string }
    | undefined;
  if (!row?.value) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

function writeSqliteKey(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare(
    "INSERT INTO dashboard_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, JSON.stringify(value));
}

// --- Unified Public API ---
export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  if (shouldUseFirestore()) {
    return getSnapshotFirestore();
  }
  const db = getSqliteDb();
  const defaults = getDefaultSnapshot();
  const snapshot: DashboardSnapshot = {
    projects: readSqliteKey(db, "projects", defaults.projects),
    announcements: readSqliteKey(db, "announcements", defaults.announcements),
    employees: readSqliteKey(db, "employees", defaults.employees),
    sprints: readSqliteKey(db, "sprints", defaults.sprints),
    tasks: readSqliteKey(db, "tasks", defaults.tasks),
    teams: readSqliteKey(db, "teams", defaults.teams),
    dailyLogs: readSqliteKey(db, "dailyLogs", defaults.dailyLogs),
    policy: readSqliteKey(db, "policy", defaults.policy),
    acksByEmail: readSqliteKey(db, "acksByEmail", defaults.acksByEmail),
  };

  const cleanedFlag = db
    .prepare("SELECT value FROM dashboard_state WHERE key = ?")
    .get("_legacy_demo_cleaned_v2") as { value?: string } | undefined;
  if (!cleanedFlag?.value) {
    const cleaned = stripLegacyDemoFromSnapshot(snapshot);
    cleaned.employees = normalizeEmployeeRoles(cleaned.employees);
    writeSqliteKey(db, "projects", cleaned.projects);
    writeSqliteKey(db, "announcements", cleaned.announcements);
    writeSqliteKey(db, "employees", cleaned.employees);
    writeSqliteKey(db, "tasks", cleaned.tasks);
    writeSqliteKey(db, "teams", cleaned.teams);
    writeSqliteKey(db, "_legacy_demo_cleaned_v2", true);
    return cleaned;
  }

  snapshot.employees = normalizeEmployeeRoles(snapshot.employees);
  return snapshot;
}

export type MutationOutcome<T = object> =
  | { status: number; error: string }
  | ({ status: number; error?: undefined } & T);

/**
 * Atomic read-modify-write helper to avoid lost updates under concurrent requests.
 * Uses a Firestore transaction in production and synchronous SQLite execution locally.
 */
export async function mutateDashboardSnapshot<T>(
  mutator: (current: DashboardSnapshot) => { patch?: Partial<DashboardSnapshot>; result: T }
): Promise<{ snapshot: DashboardSnapshot; result: T }> {
  if (shouldUseFirestore()) {
    const db = getFirestoreDb();
    await ensureFirestoreSeeded(db);
    const col = db.collection("zerobots_dashboard");
    const defaults = getDefaultSnapshot();
    const keys = Object.keys(defaults) as Array<keyof DashboardSnapshot>;

    const txResult = await db.runTransaction(async (tx) => {
      const docs = await Promise.all(keys.map((k) => tx.get(col.doc(k))));
      const current: DashboardSnapshot = { ...defaults };
      keys.forEach((key, idx) => {
        const data = docs[idx]?.data() as { value?: unknown } | undefined;
        if (data && data.value !== undefined) {
          (current as unknown as Record<string, unknown>)[key] = data.value;
        }
      });
      current.employees = normalizeEmployeeRoles(current.employees);

      const { patch, result } = mutator(current);
      const nextSnapshot: DashboardSnapshot = { ...current };
      if (patch) {
        for (const [key, rawValue] of Object.entries(patch)) {
          if (rawValue !== undefined) {
            const value =
              key === "employees"
                ? enforcePermanentAdmins(rawValue as EmployeeItem[])
                : rawValue;
            tx.set(col.doc(key), { value });
            (nextSnapshot as unknown as Record<string, unknown>)[key] = value;
          }
        }
      }
      return { snapshot: nextSnapshot, result };
    });

    return txResult;
  }

  const db = getSqliteDb();
  const current = await getDashboardSnapshot();
  const { patch, result } = mutator(current);
  if (patch) {
    for (const [key, rawValue] of Object.entries(patch)) {
      if (rawValue !== undefined) {
        const value =
          key === "employees"
            ? enforcePermanentAdmins(rawValue as EmployeeItem[])
            : rawValue;
        writeSqliteKey(db, key, value);
      }
    }
  }
  const snapshot = await getDashboardSnapshot();
  return { snapshot, result };
}

export async function updateDashboardSnapshot(
  patch: Partial<DashboardSnapshot>
): Promise<DashboardSnapshot> {
  const normalizedPatch: Partial<DashboardSnapshot> = {
    ...patch,
    ...(patch.employees ? { employees: enforcePermanentAdmins(patch.employees) } : {}),
  };
  if (shouldUseFirestore()) {
    return updateSnapshotFirestore(normalizedPatch);
  }
  const db = getSqliteDb();
  for (const [key, value] of Object.entries(normalizedPatch)) {
    if (value !== undefined) {
      writeSqliteKey(db, key, value);
    }
  }
  return getDashboardSnapshot();
}

export async function resetDashboardSnapshot(): Promise<DashboardSnapshot> {
  if (shouldUseFirestore()) {
    return resetSnapshotFirestore();
  }
  const db = getSqliteDb();
  const defaults = getDefaultSnapshot();
  for (const [key, value] of Object.entries(defaults)) {
    writeSqliteKey(db, key, value);
  }
  return getDashboardSnapshot();
}

export async function getTotpSecret(email: string): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (shouldUseFirestore()) {
    const doc = await getFirestoreDb().collection("zerobots_totp").doc(normalized).get();
    const data = doc.data() as { secret?: string } | undefined;
    return data?.secret ?? null;
  }
  const db = getSqliteDb();
  const row = db
    .prepare("SELECT secret FROM totp_secrets WHERE email = ?")
    .get(normalized) as { secret?: string } | undefined;
  return row?.secret ?? null;
}

export async function setTotpSecret(email: string, secret: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (shouldUseFirestore()) {
    await getFirestoreDb()
      .collection("zerobots_totp")
      .doc(normalized)
      .set({ secret, updatedAt: new Date().toISOString() });
    return;
  }
  const db = getSqliteDb();
  db.prepare(
    "INSERT INTO totp_secrets (email, secret, updated_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET secret = excluded.secret, updated_at = excluded.updated_at"
  ).run(normalized, secret, new Date().toISOString());
}

export async function deleteTotpSecret(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (shouldUseFirestore()) {
    await getFirestoreDb().collection("zerobots_totp").doc(normalized).delete();
    return;
  }
  const db = getSqliteDb();
  db.prepare("DELETE FROM totp_secrets WHERE email = ?").run(normalized);
}

export async function listEnrolledTotpEmails(): Promise<string[]> {
  if (shouldUseFirestore()) {
    const snap = await getFirestoreDb().collection("zerobots_totp").listDocuments();
    return snap.map((doc) => doc.id.toLowerCase());
  }
  const db = getSqliteDb();
  const rows = db.prepare("SELECT email FROM totp_secrets").all() as Array<{ email?: string }>;
  return rows.map((r) => String(r.email ?? "").toLowerCase()).filter(Boolean);
}

export async function getUserAccount(email: string): Promise<UserAccountRecord | null> {
  const normalized = email.trim().toLowerCase();
  if (shouldUseFirestore()) {
    const doc = await getFirestoreDb().collection("zerobots_accounts").doc(normalized).get();
    if (!doc.exists) return null;
    return doc.data() as UserAccountRecord;
  }
  const db = getSqliteDb();
  const row = db
    .prepare("SELECT email, name, password_hash, created_at FROM accounts WHERE email = ?")
    .get(normalized) as
    | { email: string; name: string; password_hash: string; created_at: string }
    | undefined;
  if (!row) return null;
  return {
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
  };
}

export async function createUserAccount(record: UserAccountRecord): Promise<void> {
  const normalized = record.email.trim().toLowerCase();
  if (shouldUseFirestore()) {
    await getFirestoreDb()
      .collection("zerobots_accounts")
      .doc(normalized)
      .set({ ...record, email: normalized });
    return;
  }
  const db = getSqliteDb();
  db.prepare(
    "INSERT INTO accounts (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)"
  ).run(normalized, record.name, record.passwordHash, record.createdAt);
}

export async function deleteUserAccount(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (shouldUseFirestore()) {
    await getFirestoreDb().collection("zerobots_accounts").doc(normalized).delete();
    await deleteTotpSecret(normalized);
    return;
  }
  const db = getSqliteDb();
  db.prepare("DELETE FROM accounts WHERE email = ?").run(normalized);
  await deleteTotpSecret(normalized);
}

export async function countUserAccounts(): Promise<number> {
  if (shouldUseFirestore()) {
    const docs = await getFirestoreDb().collection("zerobots_accounts").listDocuments();
    return docs.length;
  }
  const db = getSqliteDb();
  const row = db.prepare("SELECT COUNT(*) as total FROM accounts").get() as
    | { total?: number }
    | undefined;
  return Number(row?.total ?? 0);
}

export async function updateUserAccountIdentity(params: {
  oldEmail: string;
  newEmail: string;
  newName: string;
  newPasswordHash?: string;
}): Promise<void> {
  const fromEmail = params.oldEmail.trim().toLowerCase();
  const toEmail = params.newEmail.trim().toLowerCase();
  const existing = await getUserAccount(fromEmail);
  if (!existing) {
    if (params.newPasswordHash) {
      await createUserAccount({
        email: toEmail,
        name: params.newName.trim(),
        passwordHash: params.newPasswordHash,
        createdAt: new Date().toISOString(),
      });
    }
    return;
  }

  const nextRecord: UserAccountRecord = {
    email: toEmail,
    name: params.newName.trim() || existing.name,
    passwordHash: params.newPasswordHash || existing.passwordHash,
    createdAt: existing.createdAt,
  };

  if (shouldUseFirestore()) {
    const db = getFirestoreDb();
    await db.collection("zerobots_accounts").doc(toEmail).set(nextRecord);
    if (fromEmail !== toEmail) {
      await db.collection("zerobots_accounts").doc(fromEmail).delete();
      const oldTotp = await getTotpSecret(fromEmail);
      if (oldTotp) {
        await setTotpSecret(toEmail, oldTotp);
        await deleteTotpSecret(fromEmail);
      }
    }
    return;
  }

  const db = getSqliteDb();
  if (fromEmail !== toEmail) {
    db.prepare(
      "INSERT OR REPLACE INTO accounts (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)"
    ).run(toEmail, nextRecord.name, nextRecord.passwordHash, nextRecord.createdAt);
    db.prepare("DELETE FROM accounts WHERE email = ?").run(fromEmail);
    const oldTotp = await getTotpSecret(fromEmail);
    if (oldTotp) {
      await setTotpSecret(toEmail, oldTotp);
      await deleteTotpSecret(fromEmail);
    }
  } else {
    db.prepare("UPDATE accounts SET name = ?, password_hash = ? WHERE email = ?").run(
      nextRecord.name,
      nextRecord.passwordHash,
      toEmail
    );
  }
}
