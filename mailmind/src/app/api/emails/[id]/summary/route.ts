import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { generateEmailInsights } from "@/lib/email-ai";
import type { Email } from "@/lib/types";
import { notFound, parseId, unauthorized } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound('Invalid email id.');

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM emails WHERE id = ? AND user_id = ?")
    .get(id, user.id);

  if (!row) return notFound("That email could not be found.");

  const email = { ...(row as object) } as Email;
  const insights = generateEmailInsights(email, user.name);

  db.prepare("UPDATE emails SET summary = ? WHERE id = ? AND user_id = ?").run(
    insights.summary,
    id,
    user.id,
  );

  return NextResponse.json({ insights });
}
