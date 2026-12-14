import { NextResponse } from "next/server";
import { createSession, setSessionCookie } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import { serverError } from "@/lib/api";

export async function POST() {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get("demo@mailmind.app") as User | undefined;

  if (!row) {
    return serverError("The demo account is unavailable. Please create an account instead.");
  }

  const { token, expires } = createSession(row.id);
  await setSessionCookie(token, expires);
  return NextResponse.json({ ok: true });
}
