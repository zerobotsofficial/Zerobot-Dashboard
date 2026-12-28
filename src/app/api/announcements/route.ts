import { NextResponse } from "next/server";
import type { AnnouncementItem } from "@/lib/dashboard-data";
import { mutateDashboardSnapshot } from "@/lib/db";
import { getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  if (!ctx.canManage) {
    return NextResponse.json(
      { error: "Only Admins and Managers can post announcements." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as Partial<AnnouncementItem>;
  const title = String(body.title ?? "").trim();
  const message = String(body.body ?? "").trim();
  if (!title || !message) {
    return NextResponse.json(
      { error: "Announcement headline and message are required." },
      { status: 400 }
    );
  }

  const item: AnnouncementItem = {
    id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    body: message,
    date: "Just now",
  };

  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { announcements: [item, ...current.announcements] },
    result: item,
  }));

  return NextResponse.json(
    { announcement: item, announcements: snapshot.announcements },
    { status: 201 }
  );
}
