import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    const db = getDb();
    const result = db.prepare("SELECT 1 AS ok").get() as { ok?: number } | undefined;
    if (!result || result.ok !== 1) {
      throw new Error("Database probe failed.");
    }
    return NextResponse.json(
      {
        status: "ok",
        database: "ok",
        uptimeSeconds: Math.round(process.uptime()),
        timestamp,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        status: "error",
        database: "unavailable",
        timestamp,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
