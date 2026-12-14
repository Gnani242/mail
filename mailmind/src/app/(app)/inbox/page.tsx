import { requireUser } from "@/lib/auth";
import { listEmails } from "@/lib/queries";
import { MailboxNotice, PageHeader } from "@/components/PageHeader";
import { InboxView } from "@/components/InboxView";
import { getMailboxStatus } from "@/lib/gmail";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inbox · MailMind AI" };

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ priority?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const priority =
    params.priority === "high" || params.priority === "medium" || params.priority === "low"
      ? params.priority
      : "all";

  const emails = listEmails(user.id, { priority });
  const mailbox = getMailboxStatus(user.id);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inbox"
        description="Search, filter, and open messages. Categories and priorities are MailMind-generated labels."
      />
      <MailboxNotice mailbox={mailbox} />
      <InboxView initialEmails={emails} initialPriority={priority} />
    </div>
  );
}
