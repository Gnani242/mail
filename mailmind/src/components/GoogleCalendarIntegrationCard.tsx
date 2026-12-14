"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarCheck2,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import type { CalendarConfigStatus, CalendarConnection } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { Spinner } from "./Spinner";
import clsx from "clsx";

interface GoogleCalendarIntegrationCardProps {
  config: CalendarConfigStatus;
  connection: CalendarConnection | null;
}

export function GoogleCalendarIntegrationCard({
  config,
  connection,
}: GoogleCalendarIntegrationCardProps) {
  const router = useRouter();
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function disconnect() {
    setDisconnecting(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/integrations/calendar/disconnect", {
        method: "POST",
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        setError(data.error ?? "Could not disconnect Google Calendar.");
        return;
      }
      setNotice("Google Calendar disconnected. Existing local meetings are unchanged.");
      setConfirmingDisconnect(false);
      router.replace("/settings");
      router.refresh();
    } catch {
      setError("Network error while disconnecting Google Calendar.");
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div data-testid="calendar-card" className="rounded-xl border border-ink-200 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
            <CalendarCheck2 size={18} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-ink-900">Google Calendar</p>
              <span
                className={clsx(
                  "chip",
                  connection
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                    : config.configured
                      ? "bg-ink-100 text-ink-600 ring-1 ring-ink-200"
                      : "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
                )}
              >
                {connection ? "Connected" : config.configured ? "Not connected" : "Not configured"}
              </span>
            </div>
            <p className="mt-0.5 max-w-md text-xs leading-5 text-ink-500">
              Check real availability and create events on your primary calendar. MailMind requests
              only calendar read and event-creation access.
            </p>
          </div>
        </div>

        {connection ? (
          <div className="flex shrink-0 flex-wrap gap-2">
            <a href="/meetings" className="btn-secondary">
              Open planner
            </a>
            <button
              type="button"
              onClick={() => setConfirmingDisconnect(true)}
              disabled={disconnecting}
              className="btn-danger"
            >
              <Unlink size={14} /> Disconnect
            </button>
          </div>
        ) : config.configured ? (
          <a href="/api/integrations/calendar/start" className="btn-primary shrink-0">
            <CalendarCheck2 size={15} /> Connect Google Calendar
          </a>
        ) : (
          <button
            type="button"
            disabled
            className="btn-secondary shrink-0"
            title="Google Calendar OAuth credentials are not configured"
          >
            <KeyRound size={14} /> OAuth not configured
          </button>
        )}
      </div>

      {connection && (
        <div className="mt-3 space-y-3 border-t border-ink-100 pt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-ink-50/70 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                Calendar
              </p>
              <p className="mt-0.5 truncate text-sm font-medium text-ink-800">
                {connection.accountEmail}
              </p>
            </div>
            <div className="rounded-lg bg-ink-50/70 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                Last availability check
              </p>
              <p className="mt-0.5 text-sm font-medium text-ink-800">
                {connection.lastCheckedAt
                  ? `${formatDateTime(connection.lastCheckedAt, { year: "numeric" })} UTC`
                  : "Not checked yet"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="chip bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
              <ShieldCheck size={11} /> Availability access
            </span>
            <span
              className={clsx(
                "chip",
                connection.canWrite
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                  : "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
              )}
            >
              {connection.canWrite ? "Event creation access" : "Read-only — reconnect to create events"}
            </span>
          </div>

          {!connection.canWrite && (
            <a href="/api/integrations/calendar/start" className="btn-secondary w-full sm:w-auto">
              Reconnect to grant event access
            </a>
          )}
        </div>
      )}

      {confirmingDisconnect && connection && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2.5">
          <p className="text-xs font-medium text-red-800">
            Disconnect {connection.accountEmail}? Google access will be revoked.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmingDisconnect(false)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-ink-600 hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={disconnect}
              disabled={disconnecting}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {disconnecting ? <Spinner className="h-3 w-3" /> : <Unlink size={12} />}
              Disconnect
            </button>
          </div>
        </div>
      )}

      {(error || notice) && (
        <div
          role={error ? "alert" : "status"}
          className={clsx(
            "mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs",
            error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800",
          )}
        >
          {error ? (
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          )}
          <span>{error ?? notice}</span>
        </div>
      )}

      {!config.configured && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-900">
          <p className="flex items-center gap-1.5 font-semibold">
            <KeyRound size={13} /> Google Calendar OAuth is not configured
          </p>
          <p className="mt-1">
            No calendar connection is simulated. Missing server-side configuration:
          </p>
          <ul className="mt-2 space-y-1">
            {config.problems.map((problem) => (
              <li key={problem} className="font-mono text-[11px]">
                {problem}
              </li>
            ))}
          </ul>

          <ol className="mt-3 list-decimal space-y-1.5 pl-4">
            <li>
              In the same Google Cloud project, enable the <strong>Google Calendar API</strong>.
            </li>
            <li>
              Add this exact authorized redirect URI to your OAuth web client:
              <code className="mt-1 block break-all rounded bg-white px-2 py-1 font-mono text-[11px]">
                {config.redirectUri ??
                  "https://YOUR_APP_URL/api/integrations/calendar/callback"}
              </code>
            </li>
            <li>
              Set{" "}
              <code className="rounded bg-white px-1 font-mono text-[11px]">
                GOOGLE_CALENDAR_REDIRECT_URI
              </code>{" "}
              on the server. It uses the same{" "}
              <code className="rounded bg-white px-1 font-mono text-[11px]">
                GOOGLE_CLIENT_ID
              </code>
              ,{" "}
              <code className="rounded bg-white px-1 font-mono text-[11px]">
                GOOGLE_CLIENT_SECRET
              </code>{" "}
              and{" "}
              <code className="rounded bg-white px-1 font-mono text-[11px]">
                TOKEN_ENCRYPTION_KEY
              </code>{" "}
              as Gmail.
            </li>
            <li>Restart the app and return to this page.</li>
          </ol>

          <p className="mt-2">
            Requested scopes:{" "}
            <code className="rounded bg-white px-1 font-mono text-[11px]">calendar.readonly</code>{" "}
            and{" "}
            <code className="rounded bg-white px-1 font-mono text-[11px]">calendar.events</code>. No
            other Google permissions are requested.
          </p>
        </div>
      )}
    </div>
  );
}
