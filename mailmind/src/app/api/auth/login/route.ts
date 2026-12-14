import { NextResponse } from "next/server";
import { createSession, setSessionCookie } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  clearLoginFailures,
  loginLimitStatus,
  loginRateLimitKey,
  recordLoginFailure,
} from "@/lib/login-rate-limit";
import type { User } from "@/lib/types";
import { badRequest, readJson } from "@/lib/api";
import { firstError, loginSchema } from "@/lib/validation";

// A fixed scrypt hash used to equalize failed-login timing when the email does
// not exist. It is never a valid credential.
const DUMMY_HASH = hashPassword("mailmind-dummy-password-not-valid");

export async function POST(request: Request) {
  const payload = await readJson(request);
  const parsed = loginSchema.safeParse(payload);

  if (!parsed.success) {
    return badRequest(firstError(parsed.error));
  }

  const limitKey = loginRateLimitKey(parsed.data.email, request);
  const limit = loginLimitStatus(limitKey);
  if (limit.limited) {
    return NextResponse.json(
      {
        error: "Too many sign-in attempts. Please wait and try again.",
        code: "LOGIN_RATE_LIMITED",
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      },
    );
  }

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(parsed.data.email) as
    | (User & { password_hash: string })
    | undefined;

  const passwordValid = row
    ? verifyPassword(parsed.data.password, row.password_hash)
    : (verifyPassword(parsed.data.password, DUMMY_HASH), false);

  if (!row || !passwordValid) {
    recordLoginFailure(limitKey);
    return NextResponse.json(
      { error: "Invalid email or password. Please try again." },
      { status: 401 },
    );
  }

  clearLoginFailures(limitKey);
  const { token, expires } = createSession(row.id);
  await setSessionCookie(token, expires);

  const { password_hash: _hash, ...user } = row;
  return NextResponse.json({ user });
}
