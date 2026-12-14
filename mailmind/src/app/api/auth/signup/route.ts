import { NextResponse } from "next/server";
import { createSession, setSessionCookie } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { seedWorkspace } from "@/lib/seed";
import type { User } from "@/lib/types";
import { badRequest, readJson, serverError } from "@/lib/api";
import { firstError, signupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const payload = await readJson(request);
  const parsed = signupSchema.safeParse(payload);

  if (!parsed.success) {
    return badRequest(firstError(parsed.error));
  }

  const { name, email, password } = parsed.data;
  const db = getDb();

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return NextResponse.json(
      { error: "An account with that email already exists. Try signing in instead." },
      { status: 409 },
    );
  }

  try {
    const now = new Date().toISOString();
    const result = db
      .prepare(
        "INSERT INTO users (name, email, password_hash, digest_frequency, notify_urgent, notify_deadlines, created_at) VALUES (?, ?, ?, 'weekly', 1, 1, ?)",
      )
      .run(name, email, hashPassword(password), now);

    const userId = Number(result.lastInsertRowid);
    seedWorkspace(db, userId);

    const { token, expires } = createSession(userId);
    await setSessionCookie(token, expires);

    const user = db
      .prepare(
        "SELECT id, name, email, created_at, digest_frequency, notify_urgent, notify_deadlines FROM users WHERE id = ?",
      )
      .get(userId) as unknown as User;

    return NextResponse.json({ user: { ...user } }, { status: 201 });
  } catch {
    return serverError("We couldn't create your account. Please try again.");
  }
}
