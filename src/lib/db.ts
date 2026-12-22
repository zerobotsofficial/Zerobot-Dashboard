import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  ANNOUNCEMENTS,
  EMPLOYEES,
  INITIAL_TASKS,
  INITIAL_TEAMS,
  PROJECTS,
  type AnnouncementItem,
  type EmployeeItem,
  type ProjectItem,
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
  tasks: TaskItem[];
  teams: TeamItem[];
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
    tasks: INITIAL_TASKS,
    teams: INITIAL_TEAMS,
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
  const docs = await Promise.all(keys.map((k) => col.doc(k).get()));

  const result: DashboardSnapshot = { ...defaults };
  keys.forEach((key, idx) => {
    const data = docs[idx]?.data() as { value?: unknown } | undefined;
    if (data && data.value !== undefined) {
      (result as unknown as Record<string, unknown>)[key] = data.value;
    }
  });
  return result;
}

async function updateSnapshotFirestore(
  patch: Partial<DashboardSnapshot>
): Promise<DashboardSnapshot> {
  const db = getFirestoreDb();
  const col = db.collection("zerobots_dashboard");
  const batch = db.batch();
  let hasWrites = false;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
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
  return {
    projects: readSqliteKey(db, "projects", defaults.projects),
    announcements: readSqliteKey(db, "announcements", defaults.announcements),
    employees: readSqliteKey(db, "employees", defaults.employees),
    tasks: readSqliteKey(db, "tasks", defaults.tasks),
    teams: readSqliteKey(db, "teams", defaults.teams),
    policy: readSqliteKey(db, "policy", defaults.policy),
    acksByEmail: readSqliteKey(db, "acksByEmail", defaults.acksByEmail),
  };
}

export async function updateDashboardSnapshot(
  patch: Partial<DashboardSnapshot>
): Promise<DashboardSnapshot> {
  if (shouldUseFirestore()) {
    return updateSnapshotFirestore(patch);
  }
  const db = getSqliteDb();
  for (const [key, value] of Object.entries(patch)) {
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
