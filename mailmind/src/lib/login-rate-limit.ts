import "server-only";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, AttemptRecord>();

export function loginLimitStatus(key: string): {
  limited: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const record = attempts.get(key);
  if (!record || record.resetAt <= now) {
    if (record) attempts.delete(key);
    return { limited: false, retryAfterSeconds: 0 };
  }
  if (record.count >= MAX_FAILURES) {
    return {
      limited: true,
      retryAfterSeconds: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
    };
  }
  return { limited: false, retryAfterSeconds: 0 };
}

export function recordLoginFailure(key: string) {
  const now = Date.now();
  if (attempts.size > 5000) {
    for (const [entryKey, entry] of attempts) {
      if (entry.resetAt <= now) attempts.delete(entryKey);
    }
  }
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  current.count += 1;
  attempts.set(key, current);
}

export function clearLoginFailures(key: string) {
  attempts.delete(key);
}

export function loginRateLimitKey(email: string, request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "local";
  return `${email}::${ip}`;
}
