import Link from "next/link";
import { MailCheck } from "lucide-react";
import type { MailboxStatus } from "@/lib/types";
import { formatDateTime } from "@/lib/format";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-900 sm:text-[28px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-ink-500">{description}</p>
        )}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function DemoNotice({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-5 text-sky-800 ${className}`}
    >
      <span className="mt-0.5 inline-flex h-5 shrink-0 items-center rounded-full bg-sky-100 px-2 text-[10px] font-bold uppercase tracking-wide text-sky-700">
        Demo
      </span>
      <p>
        This inbox is sample data because no email account is connected.{" "}
        <Link href="/settings" className="font-semibold underline underline-offset-2">
          See integrations
        </Link>
        .
      </p>
    </div>
  );
}

export function MailboxNotice({ mailbox }: { mailbox: MailboxStatus }) {
  if (!mailbox.connected) {
    if (!mailbox.hasImportedEmail) return <DemoNotice />;
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-900">
        <span className="mt-0.5 inline-flex h-5 shrink-0 items-center rounded-full bg-amber-100 px-2 text-[10px] font-bold uppercase tracking-wide text-amber-700">
          Offline
        </span>
        <p>
          Gmail is disconnected. Imported messages remain readable, but sending replies is disabled
          until you reconnect.{" "}
          <Link href="/settings" className="font-semibold underline underline-offset-2">
            Reconnect Gmail
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-5 text-emerald-900">
      <span className="mt-0.5 inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
        <MailCheck size={11} /> Gmail
      </span>
      <p>
        Connected as <span className="font-semibold">{mailbox.accountEmail}</span>.{" "}
        {mailbox.lastSyncedAt
          ? `Last synced ${formatDateTime(mailbox.lastSyncedAt, { year: "numeric" })} UTC.`
          : "No messages synced yet — run a sync from Settings."}{" "}
        <Link href="/settings" className="font-semibold underline underline-offset-2">
          Manage connection
        </Link>
        .
      </p>
    </div>
  );
}
