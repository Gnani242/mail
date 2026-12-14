import Link from "next/link";
import { CalendarCheck2, Inbox, Sparkles, Wand2 } from "lucide-react";
import { Logo } from "@/components/Logo";

const HIGHLIGHTS = [
  { icon: Inbox, text: "Search and triage a unified inbox with priority labels." },
  { icon: Wand2, text: "Summarize long emails and draft replies in seconds." },
  { icon: CalendarCheck2, text: "Turn follow-ups into calendar events and tasks." },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-sky-600 p-10 text-white lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-10 h-80 w-80 rounded-full bg-sky-300/20 blur-3xl"
        />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <Sparkles size={18} />
            </span>
            <span className="text-lg font-bold tracking-tight">MailMind AI</span>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Your inbox, quietly organized.
          </h2>
          <p className="mt-3 text-sm leading-6 text-white/80">
            MailMind AI turns email overload into a clear plan — with summaries, tasks, and
            meetings in one workspace.
          </p>
          <ul className="mt-8 space-y-4">
            {HIGHLIGHTS.map((item) => (
              <li key={item.text} className="flex items-start gap-3 text-sm text-white/90">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20">
                  <item.icon size={14} />
                </span>
                <span className="leading-6">{item.text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/60">
          Demo data only until you connect an email account.
        </p>
      </div>

      <div className="flex w-full flex-col px-5 py-8 sm:px-10 lg:w-[54%] lg:px-16">
        <div className="flex items-center justify-between lg:hidden">
          <Logo />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-center text-xs text-ink-400">
          <Link href="/login" className="hover:text-ink-600">
            MailMind AI
          </Link>{" "}
          · Portfolio project · Data stored in a local SQLite database
        </p>
      </div>
    </div>
  );
}
