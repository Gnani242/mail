import Link from "next/link";
import { Sparkles } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/dashboard"
      className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      aria-label="MailMind AI home"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 via-brand-600 to-sky-500 text-white shadow-sm">
        <Sparkles size={18} strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="text-[17px] font-bold tracking-tight text-ink-900">
          MailMind<span className="text-brand-600"> AI</span>
        </span>
      )}
    </Link>
  );
}
