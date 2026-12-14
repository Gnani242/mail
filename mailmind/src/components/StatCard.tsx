import type { LucideIcon } from "lucide-react";
import clsx from "clsx";

const accents = {
  purple: "bg-brand-50 text-brand-600 ring-brand-100",
  blue: "bg-sky-50 text-sky-600 ring-sky-100",
  rose: "bg-rose-50 text-rose-600 ring-rose-100",
  emerald: "bg-emerald-50 text-emerald-600 ring-emerald-100",
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "purple",
}: {
  label: string;
  value: number;
  hint: string;
  icon: LucideIcon;
  accent?: keyof typeof accents;
}) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-ink-900">{value}</p>
        </div>
        <span
          className={clsx(
            "flex h-10 w-10 items-center justify-center rounded-xl ring-1",
            accents[accent],
          )}
        >
          <Icon size={19} />
        </span>
      </div>
      <p className="mt-2 text-xs text-ink-400">{hint}</p>
    </div>
  );
}
