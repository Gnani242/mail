import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { SkipLink } from "@/components/SkipLink";
import { requireUser } from "@/lib/auth";
import { getSidebarCounts } from "@/lib/sidebar";
import { getMailboxStatus } from "@/lib/gmail";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!user) redirect("/login");

  const counts = getSidebarCounts(user.id);
  const mailbox = getMailboxStatus(user.id);

  return (
    <>
      <SkipLink />
      <AppShell
        user={{ name: user.name, email: user.email }}
        counts={counts}
        mailbox={{
          connected: mailbox.connected,
          accountEmail: mailbox.accountEmail,
          hasImportedEmail: mailbox.hasImportedEmail,
        }}
      >
        {children}
      </AppShell>
    </>
  );
}
