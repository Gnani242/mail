"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  CalendarConfigStatus,
  CalendarConnection,
  GmailConfigStatus,
  GmailConnection,
} from "@/lib/types";
import { GmailIntegrationCard } from "./GmailIntegrationCard";
import { GoogleCalendarIntegrationCard } from "./GoogleCalendarIntegrationCard";
import { Spinner } from "./Spinner";
import { formatDate } from "@/lib/format";
import clsx from "clsx";

interface SettingsFormProps {
  user: {
    id: number;
    name: string;
    email: string;
    created_at: string;
    digest_frequency: "daily" | "weekly" | "off";
    notify_urgent: number;
    notify_deadlines: number;
  };
  aiStatus: { configured: boolean; model: string | null };
  gmailConfig: GmailConfigStatus;
  gmailConnection: GmailConnection | null;
  calendarConfig: CalendarConfigStatus;
  calendarConnection: CalendarConnection | null;
}

export function SettingsForm({
  user,
  aiStatus,
  gmailConfig,
  gmailConnection,
  calendarConfig,
  calendarConnection,
}: SettingsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [digest, setDigest] = useState(user.digest_frequency);
  const [notifyUrgent, setNotifyUrgent] = useState(Boolean(user.notify_urgent));
  const [notifyDeadlines, setNotifyDeadlines] = useState(Boolean(user.notify_deadlines));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          digestFrequency: digest,
          notifyUrgent,
          notifyDeadlines,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save preferences.");
      setNotice(data.message);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save preferences.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={save} className="space-y-5">
        <section className="card" aria-labelledby="profile-heading">
          <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <Mail size={15} />
            </span>
            <h2 id="profile-heading" className="section-title">
              Profile
            </h2>
          </div>
          <div className="space-y-4 px-5 py-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="settings-name" className="label">
                  Display name
                </label>
                <input
                  id="settings-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  minLength={2}
                  maxLength={60}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="settings-email" className="label">
                  Email address
                </label>
                <input
                  id="settings-email"
                  value={user.email}
                  readOnly
                  disabled
                  className="input cursor-not-allowed bg-ink-50 text-ink-500"
                  aria-describedby="email-readonly-hint"
                />
                <p id="email-readonly-hint" className="mt-1.5 text-[11px] text-ink-400">
                  Account email changes are not supported in this demo build.
                </p>
              </div>
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] text-ink-400">
              <ShieldCheck size={12} /> Member since {formatDate(user.created_at)}
            </p>
          </div>
        </section>

        <section className="card" aria-labelledby="preferences-heading">
          <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <BellRing size={15} />
            </span>
            <h2 id="preferences-heading" className="section-title">
              Notifications & digest
            </h2>
          </div>
          <div className="space-y-5 px-5 py-5">
            <div>
              <label htmlFor="digest-frequency" className="label">
                Email digest frequency
              </label>
              <select
                id="digest-frequency"
                value={digest}
                onChange={(event) =>
                  setDigest(event.target.value as "daily" | "weekly" | "off")
                }
                className="input sm:max-w-xs"
              >
                <option value="daily">Daily summary</option>
                <option value="weekly">Weekly summary</option>
                <option value="off">Off</option>
              </select>
              <p className="mt-1.5 text-[11px] text-ink-400">
                Preference is stored with your account. Outbound digest email requires a connected
                mailbox.
              </p>
            </div>

            <div className="space-y-2.5">
              <ToggleRow
                id="notify-urgent"
                title="Urgent email alerts"
                description="Highlight high-priority unread messages on the dashboard."
                checked={notifyUrgent}
                onChange={setNotifyUrgent}
              />
              <ToggleRow
                id="notify-deadlines"
                title="Deadline reminders"
                description="Surface tasks that are due today or overdue."
                checked={notifyDeadlines}
                onChange={setNotifyDeadlines}
              />
            </div>
          </div>
        </section>

        {(error || notice) && (
          <div
            role={error ? "alert" : "status"}
            className={clsx(
              "flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm",
              error
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-800",
            )}
          >
            {error ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            {error ?? notice}
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Spinner /> : <CheckCircle2 size={16} />}
            {saving ? "Saving…" : "Save preferences"}
          </button>
        </div>
      </form>

      <section className="card" aria-labelledby="ai-settings-heading">
        <div className="flex items-center justify-between gap-2 border-b border-ink-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <Sparkles size={15} />
            </span>
            <h2 id="ai-settings-heading" className="section-title">
              AI assistant
            </h2>
          </div>
          <span
            className={clsx(
              "chip",
              aiStatus.configured
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                : "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
            )}
          >
            {aiStatus.configured ? "Configured" : "Not configured"}
          </span>
        </div>
        <div className="px-5 py-5">
          {aiStatus.configured ? (
            <div className="space-y-3 text-xs leading-5 text-ink-500">
              <p>
                Email summaries and professional reply drafts are generated through a
                server-side OpenAI-compatible API. The API key is never exposed to the
                browser.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-ink-200 px-3.5 py-2.5">
                  <p className="font-semibold text-ink-500">Model</p>
                  <p className="mt-1 font-mono text-ink-800">{aiStatus.model}</p>
                </div>
                <div className="rounded-xl border border-ink-200 px-3.5 py-2.5">
                  <p className="font-semibold text-ink-500">Credential</p>
                  <p className="mt-1 text-ink-800">Server environment only</p>
                </div>
              </div>
              <p>
                Only the selected email&apos;s content is sent to the provider when you
                request a summary or draft. Review all AI output before sending.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-900">
              <p className="font-semibold">AI is not configured</p>
              <p className="mt-1">
                Add one of these server-only environment variables, then restart the app:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>
                  <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">LLM_API_KEY</code>{" "}
                  (recommended) or{" "}
                  <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">OPENAI_API_KEY</code>
                </li>
                <li>
                  Optional:{" "}
                  <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">LLM_MODEL</code>{" "}
                  (default <span className="font-mono">gpt-4o-mini</span>) and{" "}
                  <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">LLM_BASE_URL</code>{" "}
                  for compatible providers.
                </li>
              </ul>
              <p className="mt-2">
                No AI response is simulated. The inbox, local summaries, manual replies,
                tasks, and meetings all keep working without a key.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="card" aria-labelledby="integrations-heading">
        <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-100 text-ink-600">
            <Lock size={15} />
          </span>
          <h2 id="integrations-heading" className="section-title">
            Integrations
          </h2>
        </div>
        <div className="space-y-3 px-5 py-5">
          <p className="text-xs leading-5 text-ink-500">
            Gmail and Google Calendar connect independently through OAuth with the narrowest scopes
            available. Sample email is always labeled and is replaced after the first successful
            Gmail sync.
          </p>

          <GmailIntegrationCard config={gmailConfig} connection={gmailConnection} />
          <GoogleCalendarIntegrationCard
            config={calendarConfig}
            connection={calendarConnection}
          />
        </div>
      </section>

      <section className="card" aria-labelledby="data-heading">
        <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <ShieldCheck size={15} />
          </span>
          <h2 id="data-heading" className="section-title">
            Your data
          </h2>
        </div>
        <div className="px-5 py-4 text-xs leading-6 text-ink-500">
          <p>
            Tasks, meetings, replies, and preferences are stored in a local SQLite database on the
            server, scoped to your account. Passwords are hashed with scrypt and sessions use
            HTTP-only cookies.
          </p>
          <p className="mt-2">
            Demo messages are labeled, and Gmail messages are imported only after you connect and
            sync. Deleting your account is not exposed in this build; you can create a new account
            at any time.
          </p>
        </div>
      </section>
    </div>
  );
}

function ToggleRow({
  id,
  title,
  description,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-ink-200 px-4 py-3"
    >
      <span>
        <span className="block text-sm font-medium text-ink-800">{title}</span>
        <span className="mt-0.5 block text-[11px] leading-5 text-ink-500">{description}</span>
      </span>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={clsx(
          "relative mt-1 h-5 w-9 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-2",
          checked ? "bg-brand-600" : "bg-ink-300",
        )}
      >
        <span
          className={clsx(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition",
            checked ? "left-[1.15rem]" : "left-0.5",
          )}
        />
      </span>
      <span className="sr-only">{checked ? "Enabled" : "Disabled"}</span>
    </label>
  );
}
