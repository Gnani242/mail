import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getGmailConnection, sendGmailReply } from "@/lib/gmail";
import { gmailErrorResponse } from "@/lib/gmail-response";
import type { Email } from "@/lib/types";
import { badRequest, notFound, parseId, readJson, unauthorized } from "@/lib/api";
import { firstError, replySchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid email id.");

  const parsed = replySchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest(firstError(parsed.error));

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM emails WHERE id = ? AND user_id = ?")
    .get(id, user.id);

  if (!row) return notFound("That email could not be found.");
  const email = { ...(row as object) } as Email;
  const now = new Date().toISOString();

  // Demo messages use the local thread. Real Gmail messages must be sent through
  // Gmail, and only after the approval flag has been validated above.
  if (email.is_demo === 1) {
    const result = db
      .prepare(
        "INSERT INTO email_replies (email_id, user_id, body, mode, created_at) VALUES (?, ?, ?, 'demo', ?)",
      )
      .run(id, user.id, parsed.data.body, now);

    return NextResponse.json(
      {
        reply: {
          id: Number(result.lastInsertRowid),
          email_id: id,
          user_id: user.id,
          body: parsed.data.body,
          mode: "demo",
          created_at: now,
        },
        delivered: false,
        message:
          "Reply saved to the local MailMind thread. No mailbox is connected, so no real email was sent.",
      },
      { status: 201 },
    );
  }

  const connection = getGmailConnection(user.id);
  if (!connection) {
    return NextResponse.json(
      {
        error:
          "This message came from Gmail, but Gmail is not connected. Reconnect Gmail before replying.",
        code: "GMAIL_NOT_CONNECTED",
      },
      { status: 409 },
    );
  }
  if (!connection.canSend) {
    return NextResponse.json(
      {
        error:
          "Gmail is connected without send permission. Reconnect Gmail and allow sending to reply.",
        code: "GMAIL_SEND_FORBIDDEN",
      },
      { status: 403 },
    );
  }

  try {
    const sent = await sendGmailReply(user.id, {
      to: email.sender_email,
      subject: /^re:/i.test(email.subject) ? email.subject : `Re: ${email.subject}`,
      body: parsed.data.body,
      threadId: email.external_thread_id,
    });

    const result = db
      .prepare(
        "INSERT INTO email_replies (email_id, user_id, body, mode, created_at) VALUES (?, ?, ?, 'gmail', ?)",
      )
      .run(id, user.id, parsed.data.body, now);

    return NextResponse.json(
      {
        reply: {
          id: Number(result.lastInsertRowid),
          email_id: id,
          user_id: user.id,
          body: parsed.data.body,
          mode: "gmail",
          created_at: now,
        },
        delivered: true,
        providerMessageId: sent.id,
        message: "Reply sent through Gmail.",
      },
      { status: 201 },
    );
  } catch (error) {
    return gmailErrorResponse(error);
  }
}
