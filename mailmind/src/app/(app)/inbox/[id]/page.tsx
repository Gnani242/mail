import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getEmailById, getRepliesForEmail } from "@/lib/queries";
import { EmailDetail } from "@/components/EmailDetail";
import { getAiStatus } from "@/lib/llm";
import { getMailboxStatus } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export default async function EmailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const emailId = Number(id);

  if (!Number.isInteger(emailId) || emailId <= 0) notFound();

  const email = getEmailById(user.id, emailId);
  if (!email) notFound();

  const replies = getRepliesForEmail(user.id, emailId);
  const aiStatus = getAiStatus();
  const mailbox = getMailboxStatus(user.id);

  return (
    <EmailDetail
      email={email}
      replies={replies}
      userName={user.name}
      aiConfigured={aiStatus.configured}
      aiModel={aiStatus.model}
      mailbox={mailbox}
    />
  );
}
