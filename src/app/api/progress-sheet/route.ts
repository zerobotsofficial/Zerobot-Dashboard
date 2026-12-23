import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  DEFAULT_SHEET_CONFIG,
  isPermanentAdminEmail,
  type SheetSyncConfig,
} from "@/lib/dashboard-data";
import { getDashboardSnapshot, updateDashboardSnapshot } from "@/lib/db";
import {
  buildTemplateWorkbookBuffer,
  parseSpreadsheetBuffer,
  resolveDownloadableSheetUrl,
} from "@/lib/spreadsheet";

export const runtime = "nodejs";

async function syncFromSheetUrl(
  rawUrl: string,
  currentConfig: SheetSyncConfig,
  employees: Awaited<ReturnType<typeof getDashboardSnapshot>>["employees"]
) {
  const downloadableUrl = resolveDownloadableSheetUrl(rawUrl);
  if (!downloadableUrl) {
    throw new Error("Spreadsheet URL is empty.");
  }

  const res = await fetch(downloadableUrl, {
    cache: "no-store",
    headers: {
      Accept:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/csv, application/octet-stream, */*",
    },
  });

  if (!res.ok) {
    throw new Error(`Spreadsheet host returned HTTP ${res.status}. Make sure link sharing is enabled.`);
  }

  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const rows = parseSpreadsheetBuffer(buffer, employees, "sheet-url");

  const nextConfig: SheetSyncConfig = {
    ...currentConfig,
    sheetUrl: rawUrl.trim(),
    lastSyncedAt: new Date().toISOString(),
    lastSource: "Live Spreadsheet URL",
    lastFileName: rawUrl.trim().split("/").pop()?.split("?")[0] || "spreadsheet.xlsx",
    lastRowCount: rows.length,
    lastError: null,
  };

  await updateDashboardSnapshot({
    sheetProgress: rows,
    sheetConfig: nextConfig,
  });

  return { rows, config: nextConfig };
}

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const snapshot = await getDashboardSnapshot();
  const config: SheetSyncConfig = {
    ...DEFAULT_SHEET_CONFIG,
    ...(snapshot.sheetConfig ?? {}),
  };

  // Download ready-to-use Excel template
  if (url.searchParams.get("template") === "xlsx") {
    const buf = buildTemplateWorkbookBuffer(snapshot.employees);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="zerobots-progress-template.xlsx"',
      },
    });
  }

  const forceRefresh = url.searchParams.get("refresh") === "1";
  const effectiveUrl = config.sheetUrl || process.env.PROGRESS_SHEET_URL?.trim() || "";
  const staleMs = Math.max(1, config.autoSyncMinutes || 5) * 60 * 1000;
  const lastSyncTime = config.lastSyncedAt ? new Date(config.lastSyncedAt).getTime() : 0;
  const isStale = !lastSyncTime || Date.now() - lastSyncTime > staleMs;

  if (effectiveUrl && (forceRefresh || isStale)) {
    try {
      const synced = await syncFromSheetUrl(effectiveUrl, config, snapshot.employees);
      return NextResponse.json(synced);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to sync spreadsheet.";
      const failedConfig: SheetSyncConfig = { ...config, lastError: msg };
      await updateDashboardSnapshot({ sheetConfig: failedConfig });
      return NextResponse.json({
        rows: snapshot.sheetProgress ?? [],
        config: failedConfig,
        warning: msg,
      });
    }
  }

  return NextResponse.json({
    rows: snapshot.sheetProgress ?? [],
    config,
  });
}

export async function POST(req: Request) {
  const session = await auth();
  const actorEmail = session?.user?.email?.trim().toLowerCase() ?? "";
  if (
    !actorEmail ||
    (session?.user?.role !== "admin" && !isPermanentAdminEmail(actorEmail))
  ) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const snapshot = await getDashboardSnapshot();
  const currentConfig: SheetSyncConfig = {
    ...DEFAULT_SHEET_CONFIG,
    ...(snapshot.sheetConfig ?? {}),
  };

  const contentType = req.headers.get("content-type") ?? "";

  // Direct Excel/CSV file upload (Admin test or manual sync)
  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select an Excel (.xlsx/.xls) or CSV file." }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const rows = parseSpreadsheetBuffer(buf, snapshot.employees, "file-upload");
    const nextConfig: SheetSyncConfig = {
      ...currentConfig,
      lastSyncedAt: new Date().toISOString(),
      lastSource: "Excel File Upload",
      lastFileName: file.name,
      lastRowCount: rows.length,
      lastError: null,
    };
    await updateDashboardSnapshot({
      sheetProgress: rows,
      sheetConfig: nextConfig,
    });
    return NextResponse.json({ rows, config: nextConfig });
  }

  // JSON config update + optional immediate sync from URL
  const body = (await req.json().catch(() => ({}))) as {
    sheetUrl?: string;
    slackChannel?: string;
    autoSyncMinutes?: number;
    syncNow?: boolean;
  };

  const nextConfig: SheetSyncConfig = {
    ...currentConfig,
    sheetUrl: typeof body.sheetUrl === "string" ? body.sheetUrl.trim() : currentConfig.sheetUrl,
    slackChannel:
      typeof body.slackChannel === "string" && body.slackChannel.trim()
        ? body.slackChannel.trim()
        : currentConfig.slackChannel,
    autoSyncMinutes:
      typeof body.autoSyncMinutes === "number" && body.autoSyncMinutes >= 1
        ? Math.min(120, Math.round(body.autoSyncMinutes))
        : currentConfig.autoSyncMinutes,
    lastError: null,
  };

  if (body.syncNow && nextConfig.sheetUrl) {
    try {
      const synced = await syncFromSheetUrl(nextConfig.sheetUrl, nextConfig, snapshot.employees);
      return NextResponse.json(synced);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to sync spreadsheet.";
      const failedConfig: SheetSyncConfig = { ...nextConfig, lastError: msg };
      await updateDashboardSnapshot({ sheetConfig: failedConfig });
      return NextResponse.json({ error: msg, config: failedConfig }, { status: 400 });
    }
  }

  await updateDashboardSnapshot({ sheetConfig: nextConfig });
  return NextResponse.json({
    rows: snapshot.sheetProgress ?? [],
    config: nextConfig,
  });
}
