import { Loader2 } from "lucide-react";
import clsx from "clsx";

export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      aria-hidden
      className={clsx("h-4 w-4 animate-spin", className)}
    />
  );
}

export function InlineSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-ink-500">
      <Spinner />
      {label}…
    </span>
  );
}
