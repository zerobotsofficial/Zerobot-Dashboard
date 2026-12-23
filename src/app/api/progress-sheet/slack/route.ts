import { NextResponse } from "next/server";
import { DEFAULT_SHEET_CONFIG, type SheetSyncConfig } from "@/lib/dashboard-data";
import { getDashboardSnapshot, updateDashboardSnapshot } from "@/lib/db";
import {
  normalizeSheetObjects,
  parseSpreadsheetBuffer,
  resolveDownloadableSheetUrl,
} from "@/lib/spreadsheet";

export const runtime = "nodejs";

function isAuthorizedSlackRequest(req: Request, url: URL): boolean {
  const configuredSecret = process.env.SLACK_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) return true;
  const headerSecret = req.headers.get("x-slack-webhook-secret")?.trim();
  const querySecret = url.searchParams.get("secret")?.trim();
  const authHeader = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  return (
    headerSecret === configuredSecret ||
    querySecret === configuredSecret ||
    authHeader === configuredSecret
  );
}

async function fetchSlackFileBuffer(fileUrl: string): Promise<Buffer> {
  const headers: Record<string, string> = {};
  const slackToken = process.env.SLACK_BOT_TOKEN?.trim();
  if (slackToken && fileUrl.includes("slack.com")) {
    headers.Authorization = `Bearer ${slackToken}`;
  }
  const targetUrl = resolveDownloadableSheetUrl(fileUrl);
  const res = await fetch(targetUrl, { cache: "no-store", headers });
  if (!res.ok) {
    throw new Error(`Failed to download spreadsheet from Slack/URL (HTTP ${res.status}).`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Slack Spreadsheet Sync Webhook (`POST /api/progress-sheet/slack`)
 * Supports:
 * 1. Slack Events API URL verification (`{ type: "url_verification", challenge }`)
 * 2. Slack Events API file upload (`event.files` / `file_shared` with `.xlsx`/`.xls`/`.csv`)
 * 3. Direct multipart/form-data Excel/CSV upload from Slack Workflow / Zapier / Make / n8n
 * 4. JSON payload with `{ fileUrl, fileName, channel }` or `{ rows: [...] }`
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const contentType = req.headers.get("content-type") ?? "";

  try {
    // 1. Direct multipart Excel/CSV upload (from Slack automation / webhook)
    if (contentType.includes("multipart/form-data")) {
      if (!isAuthorizedSlackRequest(req, url)) {
        return NextResponse.json({ error: "Invalid Slack webhook secret" }, { status: 401 });
      }
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Missing 'file' field in multipart upload." }, { status: 400 });
      }
      const channel = String(formData.get("channel") ?? "").trim();
      const snapshot = await getDashboardSnapshot();
      const rows = parseSpreadsheetBuffer(
        Buffer.from(await file.arrayBuffer()),
        snapshot.employees,
        "slack-excel"
      );
      const nextConfig: SheetSyncConfig = {
        ...DEFAULT_SHEET_CONFIG,
        ...(snapshot.sheetConfig ?? {}),
        ...(channel ? { slackChannel: channel } : {}),
        lastSyncedAt: new Date().toISOString(),
        lastSource: "Slack Excel Upload",
        lastFileName: file.name,
        lastRowCount: rows.length,
        lastError: null,
      };
      await updateDashboardSnapshot({ sheetProgress: rows, sheetConfig: nextConfig });
      return NextResponse.json({ ok: true, syncedRows: rows.length, config: nextConfig });
    }

    // 2. JSON payload (Slack Events API or Slack Workflow / Zapier / Make)
    const body = (await req.json().catch(() => ({}))) as {
      type?: string;
      challenge?: string;
      fileUrl?: string;
      fileName?: string;
      channel?: string;
      rows?: Array<Record<string, unknown>>;
      event?: {
        type?: string;
        channel?: string;
        file_id?: string;
        text?: string;
        files?: Array<{
          name?: string;
          filetype?: string;
          url_private_download?: string;
          url_private?: string;
        }>;
      };
    };

    // Slack Events API handshake
    if (body.type === "url_verification" && body.challenge) {
      return NextResponse.json({ challenge: body.challenge });
    }

    if (!isAuthorizedSlackRequest(req, url)) {
      return NextResponse.json({ error: "Invalid Slack webhook secret" }, { status: 401 });
    }

    const snapshot = await getDashboardSnapshot();
    const currentConfig: SheetSyncConfig = {
      ...DEFAULT_SHEET_CONFIG,
      ...(snapshot.sheetConfig ?? {}),
    };

    // 2a. Pre-parsed JSON rows pushed from Slack Workflow / Zapier / Make
    if (Array.isArray(body.rows) && body.rows.length > 0) {
      const rows = normalizeSheetObjects(body.rows, snapshot.employees, "slack-excel");
      const nextConfig: SheetSyncConfig = {
        ...currentConfig,
        ...(body.channel ? { slackChannel: body.channel } : {}),
        lastSyncedAt: new Date().toISOString(),
        lastSource: "Slack Automation Sync",
        lastFileName: body.fileName || "slack-progress.xlsx",
        lastRowCount: rows.length,
        lastError: null,
      };
      await updateDashboardSnapshot({ sheetProgress: rows, sheetConfig: nextConfig });
      return NextResponse.json({ ok: true, syncedRows: rows.length, config: nextConfig });
    }

    // 2b. Resolve file URL from direct body.fileUrl or Slack Event
    let targetFileUrl = body.fileUrl?.trim() || "";
    let targetFileName = body.fileName?.trim() || "slack-sheet.xlsx";

    if (!targetFileUrl && body.event?.files?.length) {
      const spreadsheetFile = body.event.files.find((f) =>
        /\.(xlsx|xls|csv)$/i.test(f.name ?? "") ||
        ["xlsx", "xls", "csv"].includes((f.filetype ?? "").toLowerCase())
      );
      if (spreadsheetFile) {
        targetFileUrl =
          spreadsheetFile.url_private_download || spreadsheetFile.url_private || "";
        targetFileName = spreadsheetFile.name || targetFileName;
      }
    }

    // 2c. Slack file_shared event: fetch file info via Slack Web API using SLACK_BOT_TOKEN
    if (!targetFileUrl && body.event?.type === "file_shared" && body.event.file_id) {
      const slackToken = process.env.SLACK_BOT_TOKEN?.trim();
      if (!slackToken) {
        return NextResponse.json(
          { error: "SLACK_BOT_TOKEN is required to fetch Slack file_shared events." },
          { status: 400 }
        );
      }
      const infoRes = await fetch(
        `https://slack.com/api/files.info?file=${encodeURIComponent(body.event.file_id)}`,
        { headers: { Authorization: `Bearer ${slackToken}` } }
      );
      const infoJson = (await infoRes.json()) as {
        ok?: boolean;
        file?: { name?: string; url_private_download?: string; url_private?: string };
      };
      if (infoJson.ok && infoJson.file) {
        const name = infoJson.file.name ?? "";
        if (!/\.(xlsx|xls|csv)$/i.test(name)) {
          return NextResponse.json({ ok: true, ignored: true, reason: "Not a spreadsheet file" });
        }
        targetFileUrl = infoJson.file.url_private_download || infoJson.file.url_private || "";
        targetFileName = name;
      }
    }

    // 2d. Message containing a Google Sheets / Excel URL
    if (!targetFileUrl && body.event?.text) {
      const linkMatch = body.event.text.match(/https?:\/\/[^\s>|]+/i);
      if (linkMatch) {
        targetFileUrl = linkMatch[0];
      }
    }

    if (!targetFileUrl) {
      return NextResponse.json(
        { ok: true, ignored: true, message: "No spreadsheet file or URL found in Slack payload." },
        { status: 200 }
      );
    }

    const buf = await fetchSlackFileBuffer(targetFileUrl);
    const rows = parseSpreadsheetBuffer(buf, snapshot.employees, "slack-excel");
    const nextConfig: SheetSyncConfig = {
      ...currentConfig,
      ...(body.channel ? { slackChannel: body.channel } : {}),
      lastSyncedAt: new Date().toISOString(),
      lastSource: "Slack Excel Sync",
      lastFileName: targetFileName,
      lastRowCount: rows.length,
      lastError: null,
    };
    await updateDashboardSnapshot({ sheetProgress: rows, sheetConfig: nextConfig });
    return NextResponse.json({ ok: true, syncedRows: rows.length, config: nextConfig });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Slack spreadsheet sync failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
