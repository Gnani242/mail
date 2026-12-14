"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  CheckSquare,
  Inbox,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Menu,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import clsx from "clsx";
import { Logo } from "./Logo";
import { initials } from "@/lib/format";
import { Spinner } from "./Spinner";

interface AppShellProps {
  user: { name: string; email: string };
  counts: { unread: number; tasks: number };
  mailbox: {
    connected: boolean;
    accountEmail: string | null;
    hasImportedEmail: boolean;
  };
  children: React.ReactNode;
}

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/inbox", label: "Inbox", icon: Inbox, key: "unread" as const },
  { href: "/tasks", label: "Tasks", icon: CheckSquare, key: "tasks" as const },
  { href: "/meetings", label: "Meetings", icon: CalendarDays },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ user, counts, mailbox, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Logo />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-3">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">
          Workspace
        </p>
        {NAV.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const count = item.key ? counts[item.key] : 0;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={clsx("nav-link", active && "nav-link-active")}
            >
              <Icon size={18} strokeWidth={2} className={active ? "text-brand-600" : "text-ink-400"} />
              <span className="flex-1">{item.label}</span>
              {count > 0 && (
                <span
                  className={clsx(
                    "inline-flex min-w-[1.4rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold",
                    active ? "bg-brand-100 text-brand-700" : "bg-ink-100 text-ink-600",
                  )}
                  aria-label={`${count} ${item.key === "unread" ? "unread emails" : "open tasks"}`}
                >
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="px-4 pb-2">
        {mailbox.connected ? (
          <div className="rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <MailCheck size={13} />
              Gmail connected
            </p>
            <p className="mt-1 truncate text-[11px] leading-5 text-ink-500">
              {mailbox.accountEmail}
            </p>
            <p className="mt-0.5 text-[10px] leading-4 text-ink-400">
              Imported messages are stored for your account.
            </p>
          </div>
        ) : mailbox.hasImportedEmail ? (
          <div className="rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <MailCheck size={13} />
              Gmail disconnected
            </p>
            <p className="mt-1 text-[10px] leading-4 text-ink-400">
              Imported messages remain. Reconnect in Settings to send replies.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-700">
              <Sparkles size={13} />
              Demo workspace
            </p>
            <p className="mt-1 text-[11px] leading-5 text-ink-500">
              Emails are sample data. Your tasks and meetings are saved in the database.
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-ink-200/70 p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-xs font-bold text-white">
            {initials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink-900">{user.name}</p>
            <p className="truncate text-[11px] text-ink-500">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
            aria-label="Sign out"
            title="Sign out"
          >
            {signingOut ? <Spinner /> : <LogOut size={16} />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-ink-200/70 bg-[#f1effa]/80 backdrop-blur lg:block">
        {sidebar}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="absolute inset-0 bg-ink-900/30 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 border-r border-ink-200 bg-[#f7f6fc] shadow-lift">
            {sidebar}
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200/70 bg-white/75 px-4 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-xl border border-ink-200 bg-white p-2 text-ink-600 shadow-sm"
            aria-label="Open navigation"
          >
            <Menu size={18} />
          </button>
          <Logo />
        </header>

        <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
