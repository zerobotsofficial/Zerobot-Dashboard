import { NextResponse } from "next/server";
import { mutateDashboardSnapshot } from "@/lib/db";
import { getAuthorizedContext } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function PATCH(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  const { id } = await context.params;
  const emailKey = ctx.email;

  const { snapshot } = await mutateDashboardSnapshot((current) => {
    const existingList = current.acksByEmail?.[emailKey] ?? [];
    const nextList = existingList.includes(id)
      ? existingList.filter((x) => x !== id)
      : [...existingList, id];
    return {
      patch: {
        acksByEmail: {
          ...(current.acksByEmail ?? {}),
          [emailKey]: nextList,
        },
      },
      result: nextList,
    };
  });

  return NextResponse.json({ acksByEmail: snapshot.acksByEmail });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ctx, error } = await getAuthorizedContext();
  if (error) return error;

  if (!ctx.canManage) {
    return NextResponse.json(
      { error: "Only Admins and Managers can remove announcements." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const { snapshot } = await mutateDashboardSnapshot((current) => ({
    patch: { announcements: current.announcements.filter((a) => a.id !== id) },
    result: null,
  }));

  return NextResponse.json({ announcements: snapshot.announcements });
}
