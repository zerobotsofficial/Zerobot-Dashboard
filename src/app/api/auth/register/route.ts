import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Self-registration is disabled. Only an Admin can create Manager and Employee accounts.",
    },
    { status: 403 }
  );
}
