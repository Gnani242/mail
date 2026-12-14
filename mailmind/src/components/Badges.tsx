import clsx from "clsx";
import type { EmailCategory, Priority } from "@/lib/types";

const priorityStyles: Record<Priority, string> = {
  high: "bg-rose-50 text-rose-600 ring-1 ring-rose-100",
  medium: "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
  low: "bg-ink-100 text-ink-600 ring-1 ring-ink-200",
};

const categoryStyles: Record<EmailCategory, string> = {
  Work: "bg-brand-50 text-brand-700 ring-1 ring-brand-100",
  Finance: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100",
  Personal: "bg-sky-50 text-sky-700 ring-1 ring-sky-100",
  Newsletter: "bg-ink-100 text-ink-600 ring-1 ring-ink-200",
  Support: "bg-orange-50 text-orange-700 ring-1 ring-orange-100",
};

export function PriorityBadge({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  return (
    <span className={clsx("chip capitalize", priorityStyles[priority], className)}>
      {priority === "high" && (
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      )}
      {priority}
    </span>
  );
}

export function CategoryBadge({
  category,
  className,
}: {
  category: EmailCategory;
  className?: string;
}) {
  return (
    <span className={clsx("chip", categoryStyles[category], className)}>{category}</span>
  );
}
