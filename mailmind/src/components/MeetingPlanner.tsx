"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { CalendarIntegrationStatus, Meeting } from "@/lib/types";
import { EmptyState } from "./EmptyState";
import { Spinner } from "./Spinner";
import { formatDate, formatTime } from "@/lib/format";
import clsx from "clsx";

interface FormState {
  title: string;
  description: string;
  date: string;
  start: string;
  end: string;
  location: string;
  attendees: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function dateKey(iso: string) {
  return new Date(iso).toISOString().slice(0, 10);
}

function defaultForm(date: string, start = "10:00"): FormState {
  return {
    title: "",
    description: "",
    date,
    start,
    end: start === "10:00" ? "10:30" : "11:00",
    location: "",
    attendees: "",
  };
}

export function MeetingPlanner({
  initialMeetings,
  calendar,
}: {
  initialMeetings: Meeting[];
  calendar: CalendarIntegrationStatus;
}) {
  const router = useRouter();
  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);

  const [meetings, setMeetings] = useState<Meeting[]>(initialMeetings);
  const [cursor, setCursor] = useState({ year: today.getUTCFullYear(), month: today.getUTCMonth() });
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(defaultForm(todayKey));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [addToGoogle, setAddToGoogle] = useState(false);
  const [googleConfirm, setGoogleConfirm] = useState<Meeting | null>(null);
  const [creatingGoogleEvent, setCreatingGoogleEvent] = useState(false);
  const [googleConfirmError, setGoogleConfirmError] = useState<string | null>(null);
  const [googleEventLink, setGoogleEventLink] = useState<string | null>(null);
  const [availabilityState, setAvailabilityState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [googleBusy, setGoogleBusy] = useState<Array<{ start: string; end: string }>>([]);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [availabilityCheckedAt, setAvailabilityCheckedAt] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (modalOpen) {
      const timer = setTimeout(() => titleRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
  }, [modalOpen]);

  useEffect(() => {
    if (!modalOpen && !googleConfirm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (modalOpen && !saving) closeModal();
      else if (googleConfirm && !creatingGoogleEvent) closeGoogleConfirm();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modalOpen, saving, googleConfirm, creatingGoogleEvent]);

  const byDate = useMemo(() => {
    const map = new Map<string, Meeting[]>();
    for (const meeting of meetings) {
      const key = dateKey(meeting.start_time);
      map.set(key, [...(map.get(key) ?? []), meeting]);
    }
    return map;
  }, [meetings]);

  const daysInMonth = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
  const startWeekday = new Date(Date.UTC(cursor.year, cursor.month, 1)).getUTCDay();
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(cursor.year, cursor.month, 1)));

  const dayMeetings = (byDate.get(selectedDate) ?? []).sort((a, b) =>
    a.start_time.localeCompare(b.start_time),
  );

  const upcoming = useMemo(
    () =>
      [...meetings]
        .filter((meeting) => new Date(meeting.start_time).getTime() >= Date.now() - 60 * 60 * 1000)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
        .slice(0, 6),
    [meetings],
  );

  const suggestedSlots = useMemo(() => {
    const slots: Array<{ date: string; start: string; end: string; label: string }> = [];
    const base = new Date();
    for (let offset = 1; offset <= 8 && slots.length < 6; offset += 1) {
      const day = new Date(base.getTime() + offset * 86400000);
      const weekday = day.getUTCDay();
      if (weekday === 0 || weekday === 6) continue;
      const key = day.toISOString().slice(0, 10);
      for (const time of ["10:00", "14:00", "16:00"]) {
        if (slots.length >= 6) break;
        const startIso = `${key}T${time}:00.000Z`;
        const startMs = new Date(startIso).getTime();
        const endMs = startMs + 30 * 60000;
        const collision =
          meetings.some((meeting) => {
            const mStart = new Date(meeting.start_time).getTime();
            const mEnd = new Date(meeting.end_time).getTime();
            return startMs < mEnd && endMs > mStart;
          }) ||
          googleBusy.some((interval) => {
            const bStart = new Date(interval.start).getTime();
            const bEnd = new Date(interval.end).getTime();
            return startMs < bEnd && endMs > bStart;
          });
        const startHour = time.slice(0, 2);
        const endTime = `${String(Number(startHour) + 1).padStart(2, "0")}:00`;
        slots.push({
          date: key,
          start: time,
          end: endTime,
          label: `${new Intl.DateTimeFormat("en-US", {
            timeZone: "UTC",
            weekday: "short",
            month: "short",
            day: "numeric",
          }).format(day)} · ${new Intl.DateTimeFormat("en-US", {
            timeZone: "UTC",
            hour: "numeric",
            minute: "2-digit",
          }).format(new Date(startIso))}${collision ? " (conflict)" : ""}`,
        });
        if (collision) slots.pop();
      }
    }
    return slots;
  }, [meetings, googleBusy]);

  function openCreate(date = selectedDate, start = "10:00") {
    setForm(defaultForm(date, start));
    setError(null);
    setAddToGoogle(false);
    setSelectedDate(date);
    setModalOpen(true);
  }

  function openSlot(date: string, start: string, end: string) {
    setForm({ ...defaultForm(date, start), end });
    setError(null);
    setAddToGoogle(false);
    setSelectedDate(date);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setError(null);
    setAddToGoogle(false);
  }

  function closeGoogleConfirm() {
    setGoogleConfirm(null);
    setGoogleConfirmError(null);
  }

  async function checkCalendarAvailability() {
    setAvailabilityState("loading");
    setAvailabilityError(null);
    try {
      const response = await fetch("/api/integrations/calendar/availability?days=8", {
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        setAvailabilityState("error");
        setAvailabilityError(
          data.error ?? "Unable to check Google Calendar availability.",
        );
        if (
          data.code === "CALENDAR_REAUTH_REQUIRED" ||
          data.code === "CALENDAR_NOT_CONNECTED"
        ) {
          router.refresh();
        }
        return;
      }
      setGoogleBusy(data.availability?.busy ?? []);
      setAvailabilityCheckedAt(data.availability?.checkedAt ?? null);
      setAvailabilityState("ready");
    } catch {
      setAvailabilityState("error");
      setAvailabilityError("Network error while checking Google Calendar availability.");
    }
  }

  async function confirmGoogleEvent() {
    if (!googleConfirm) return;
    setCreatingGoogleEvent(true);
    setGoogleConfirmError(null);
    try {
      const response = await fetch(`/api/meetings/${googleConfirm.id}/google-event`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved: true }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        if (data.code === "CALENDAR_EVENT_EXISTS") {
          setGoogleConfirm(null);
          setGoogleEventLink(typeof data.link === "string" ? data.link : null);
          setNotice("This meeting is already linked to a Google Calendar event.");
          router.refresh();
          return;
        }
        setGoogleConfirmError(
          data.error ?? "Unable to create the Google Calendar event.",
        );
        if (
          data.code === "CALENDAR_REAUTH_REQUIRED" ||
          data.code === "CALENDAR_NOT_CONNECTED"
        ) {
          router.refresh();
        }
        return;
      }
      if (data.meeting) {
        setMeetings((current) =>
          current.map((meeting) =>
            meeting.id === data.meeting.id ? data.meeting : meeting,
          ),
        );
      }
      setGoogleConfirm(null);
      setGoogleEventLink(typeof data.link === "string" ? data.link : null);
      setNotice(data.message ?? "Event created in Google Calendar.");
      router.refresh();
    } catch {
      setGoogleConfirmError("Network error while creating the Google Calendar event.");
    } finally {
      setCreatingGoogleEvent(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!form.date || !form.start || !form.end) {
      setError("Choose a date, start time, and end time.");
      return;
    }
    const startIso = new Date(`${form.date}T${form.start}:00.000Z`).toISOString();
    const endIso = new Date(`${form.date}T${form.end}:00.000Z`).toISOString();
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setError("End time must be after the start time.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim(),
          startTime: startIso,
          endTime: endIso,
          location: form.location.trim(),
          attendees: form.attendees.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save the meeting.");
      const shouldCreateGoogle = addToGoogle && calendar.canWrite;
      setMeetings((current) => [...current, data.meeting]);
      if (shouldCreateGoogle) {
        setNotice("Meeting saved to MailMind. Confirm the Google Calendar event next.");
        closeModal();
        setGoogleConfirm(data.meeting);
      } else {
        setNotice(data.message);
        closeModal();
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save the meeting.");
    } finally {
      setSaving(false);
    }
  }

  async function cancelMeeting(meeting: Meeting) {
    setBusyId(meeting.id);
    setError(null);
    try {
      const response = await fetch(`/api/meetings/${meeting.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to cancel the meeting.");
      setMeetings((current) => current.filter((item) => item.id !== meeting.id));
      setNotice("Meeting cancelled.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to cancel the meeting.");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteMeeting(meeting: Meeting) {
    setBusyId(meeting.id);
    setError(null);
    try {
      const response = await fetch(`/api/meetings/${meeting.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to delete the meeting.");
      setMeetings((current) => current.filter((item) => item.id !== meeting.id));
      setNotice("Meeting deleted.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete the meeting.");
    } finally {
      setBusyId(null);
    }
  }

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursor({ year: next.getUTCFullYear(), month: next.getUTCMonth() });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="inline-flex items-center gap-1.5 text-xs text-ink-500">
          <Clock size={13} /> All times are shown in UTC. Google Calendar events require explicit
          confirmation.
        </p>
        <button type="button" onClick={() => openCreate()} className="btn-primary">
          <CalendarPlus size={16} /> New meeting
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
        >
          <span className="flex flex-wrap items-center gap-2">
            {notice}
            {googleEventLink && (
              <a
                href={googleEventLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2"
              >
                View Google event <ExternalLink size={12} />
              </a>
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setGoogleEventLink(null);
            }}
            aria-label="Dismiss message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && !modalOpen && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="card xl:col-span-2" aria-label="Month calendar">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3.5 sm:px-5">
            <h2 className="text-base font-semibold text-ink-900">{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="rounded-lg border border-ink-200 bg-white p-1.5 text-ink-600 hover:bg-ink-50"
                aria-label="Previous month"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCursor({ year: now.getUTCFullYear(), month: now.getUTCMonth() });
                  setSelectedDate(now.toISOString().slice(0, 10));
                }}
                className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-600 hover:bg-ink-50"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="rounded-lg border border-ink-200 bg-white p-1.5 text-ink-600 hover:bg-ink-50"
                aria-label="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-4">
            <div className="grid grid-cols-7 gap-1 pb-2">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="text-center text-[10px] font-bold uppercase tracking-wider text-ink-400"
                >
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: startWeekday }).map((_, index) => (
                <div key={`blank-${index}`} aria-hidden />
              ))}
              {Array.from({ length: daysInMonth }).map((_, index) => {
                const day = index + 1;
                const key = isoDate(cursor.year, cursor.month, day);
                const dayItems = byDate.get(key) ?? [];
                const isToday = key === todayKey;
                const isSelected = key === selectedDate;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedDate(key)}
                    aria-pressed={isSelected}
                    aria-label={`${formatDate(`${key}T00:00:00.000Z`)}${dayItems.length ? `, ${dayItems.length} meetings` : ""}`}
                    className={clsx(
                      "relative flex min-h-[3.4rem] flex-col items-center rounded-xl border px-1 py-1.5 text-sm transition sm:min-h-[4rem]",
                      isSelected
                        ? "border-brand-300 bg-brand-50 text-brand-800"
                        : "border-transparent text-ink-700 hover:border-ink-200 hover:bg-ink-50",
                    )}
                  >
                    <span
                      className={clsx(
                        "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                        isToday && "bg-brand-600 text-white",
                      )}
                    >
                      {day}
                    </span>
                    <span className="mt-1 flex flex-wrap justify-center gap-0.5">
                      {dayItems.slice(0, 3).map((meeting) => (
                        <span
                          key={meeting.id}
                          className="h-1.5 w-1.5 rounded-full bg-brand-500"
                          aria-hidden
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-ink-100 px-4 py-4 sm:px-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink-900">
                {formatDate(`${selectedDate}T00:00:00.000Z`, { weekday: "long" })}
              </h3>
              <button
                type="button"
                onClick={() => openCreate(selectedDate)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
              >
                <CalendarPlus size={13} /> Add on this day
              </button>
            </div>

            {dayMeetings.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-ink-200 px-4 py-5 text-center text-xs text-ink-500">
                No meetings on this day. Pick a suggested slot or add one manually.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {dayMeetings.map((meeting) => (
                  <li
                    key={meeting.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-ink-200 bg-white px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink-900">{meeting.title}</p>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {formatTime(meeting.start_time)}–{formatTime(meeting.end_time)} UTC
                        {meeting.location ? ` · ${meeting.location}` : ""}
                      </p>
                      {meeting.attendees && (
                        <p className="mt-0.5 text-[11px] text-ink-400">{meeting.attendees}</p>
                      )}
                      {meeting.google_event_link && (
                        <a
                          href={meeting.google_event_link}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                        >
                          Google Calendar event <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {calendar.canWrite && !meeting.google_event_link && (
                        <button
                          type="button"
                          onClick={() => setGoogleConfirm(meeting)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50"
                          aria-label={`Add ${meeting.title} to Google Calendar`}
                        >
                          <CalendarCheck2 size={12} /> Add to Google
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => cancelMeeting(meeting)}
                        disabled={busyId === meeting.id}
                        className="rounded-lg px-2 py-1 text-[11px] font-semibold text-ink-500 hover:bg-ink-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMeeting(meeting)}
                        disabled={busyId === meeting.id}
                        className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={`Delete ${meeting.title}`}
                      >
                        {busyId === meeting.id ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="space-y-5">
          <section className="card" aria-labelledby="slots-heading">
            <div className="flex items-center gap-2 border-b border-ink-100 bg-gradient-to-r from-brand-50 to-white px-5 py-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white">
                <Sparkles size={14} />
              </span>
              <h2 id="slots-heading" className="section-title">
                Suggested slots
              </h2>
            </div>
            <div className="px-4 py-4">
              <p className="text-xs leading-5 text-ink-500">
                Free weekday slots in the next week. Selecting one opens a prefilled form — nothing
                is saved until you confirm.
              </p>

              <div
                className={clsx(
                  "mt-3 rounded-xl border px-3 py-2.5 text-xs leading-5",
                  calendar.connected
                    ? "border-sky-200 bg-sky-50/70 text-sky-900"
                    : "border-ink-200 bg-ink-50/60 text-ink-500",
                )}
              >
                {calendar.connected ? (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-1.5 font-semibold text-ink-800">
                          <CalendarCheck2 size={13} className="text-sky-600" /> Google Calendar
                          availability
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-ink-500">
                          {calendar.accountEmail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={checkCalendarAvailability}
                        disabled={availabilityState === "loading"}
                        className="btn-secondary px-2.5 py-1.5 text-[11px]"
                      >
                        {availabilityState === "loading" ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <CalendarCheck2 size={13} />
                        )}
                        {availabilityState === "loading"
                          ? "Checking…"
                          : availabilityState === "ready"
                            ? "Refresh availability"
                            : "Check availability"}
                      </button>
                    </div>
                    {availabilityState === "ready" && (
                      <p className="mt-2 rounded-lg bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-800">
                        Google Calendar busy times are included in these suggestions.
                        {availabilityCheckedAt
                          ? ` Checked ${formatTime(availabilityCheckedAt)} UTC.`
                          : ""}
                      </p>
                    )}
                    {availabilityState === "error" && availabilityError && (
                      <div role="alert" className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                        {availabilityError}
                        <button
                          type="button"
                          onClick={checkCalendarAvailability}
                          className="ml-2 font-semibold underline"
                        >
                          Retry
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p>
                    <Link
                      href="/settings"
                      className="font-semibold text-brand-700 underline-offset-2 hover:underline"
                    >
                      Connect Google Calendar
                    </Link>{" "}
                    in Settings to include real availability.{" "}
                    {calendar.configured
                      ? "Suggestions currently use MailMind meetings only."
                      : "The integration is not configured on this server, so suggestions use MailMind meetings only."}
                  </p>
                )}
              </div>

              {suggestedSlots.length === 0 ? (
                <p className="mt-3 text-xs text-ink-400">
                  No free slots found. Try adding a meeting manually.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {suggestedSlots.map((slot) => (
                    <li key={`${slot.date}-${slot.start}`}>
                      <button
                        type="button"
                        onClick={() => openSlot(slot.date, slot.start, slot.end)}
                        className="flex w-full items-center justify-between rounded-xl border border-ink-200 px-3 py-2.5 text-left text-xs font-medium text-ink-700 transition hover:border-brand-300 hover:bg-brand-50"
                      >
                        <span>{slot.label}</span>
                        <CalendarPlus size={14} className="text-brand-600" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="upcoming-heading">
            <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <CalendarDays size={14} />
              </span>
              <h2 id="upcoming-heading" className="section-title">
                Upcoming
              </h2>
            </div>
            {upcoming.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={CalendarPlus}
                  title="Nothing upcoming"
                  description="Your scheduled meetings will be listed here."
                />
              </div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {upcoming.map((meeting) => (
                  <li key={meeting.id} className="px-5 py-3.5">
                    <p className="text-sm font-semibold text-ink-900">{meeting.title}</p>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {formatDate(meeting.start_time, { year: undefined })} ·{" "}
                      {formatTime(meeting.start_time)} UTC
                    </p>
                    {meeting.attendees && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-400">
                        <Users size={11} /> {meeting.attendees}
                      </p>
                    )}
                    {meeting.location && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-400">
                        <MapPin size={11} /> {meeting.location}
                      </p>
                    )}
                    {meeting.google_event_link && (
                      <a
                        href={meeting.google_event_link}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                      >
                        Google Calendar event <ExternalLink size={11} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm"
            aria-label="Close meeting dialog"
            onClick={closeModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="meeting-dialog-title"
            className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-ink-200 bg-white p-5 shadow-lift sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="meeting-dialog-title" className="text-lg font-bold text-ink-900">
                  Plan a meeting
                </h2>
                <p className="mt-1 text-xs leading-5 text-ink-500">
                  Saved to MailMind first. Google Calendar events require a second confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}

              <div>
                <label htmlFor="meeting-title" className="label">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  ref={titleRef}
                  id="meeting-title"
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  className="input"
                  placeholder="Roadmap review with Priya"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="meeting-date" className="label">
                    Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="meeting-date"
                    type="date"
                    required
                    value={form.date}
                    onChange={(event) => setForm({ ...form, date: event.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="meeting-start" className="label">
                    Start (UTC)
                  </label>
                  <input
                    id="meeting-start"
                    type="time"
                    required
                    value={form.start}
                    onChange={(event) => setForm({ ...form, start: event.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="meeting-end" className="label">
                    End (UTC)
                  </label>
                  <input
                    id="meeting-end"
                    type="time"
                    required
                    value={form.end}
                    onChange={(event) => setForm({ ...form, end: event.target.value })}
                    className="input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="meeting-location" className="label">
                    Location
                  </label>
                  <input
                    id="meeting-location"
                    value={form.location}
                    onChange={(event) => setForm({ ...form, location: event.target.value })}
                    className="input"
                    placeholder="Zoom, office, phone…"
                  />
                </div>
                <div>
                  <label htmlFor="meeting-attendees" className="label">
                    Attendees
                  </label>
                  <input
                    id="meeting-attendees"
                    value={form.attendees}
                    onChange={(event) => setForm({ ...form, attendees: event.target.value })}
                    className="input"
                    placeholder="Names or emails"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="meeting-description" className="label">
                  Agenda
                </label>
                <textarea
                  id="meeting-description"
                  rows={3}
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  className="input resize-y"
                  placeholder="What needs to be covered?"
                />
              </div>

              <div className="rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-3 text-xs leading-5">
                {calendar.connected ? (
                  calendar.canWrite ? (
                    <>
                      <label className="flex cursor-pointer items-start gap-2 font-medium text-ink-700">
                        <input
                          id="meeting-add-google"
                          type="checkbox"
                          checked={addToGoogle}
                          onChange={(event) => setAddToGoogle(event.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                        />
                        Also create this meeting in Google Calendar
                      </label>
                      <p className="mt-1 pl-6 text-[11px] text-ink-400">
                        You will review the event and confirm again before anything is created in
                        Google.
                      </p>
                    </>
                  ) : (
                    <p className="text-amber-800">
                      Google Calendar is connected read-only.{" "}
                      <Link href="/settings" className="font-semibold underline underline-offset-2">
                        Reconnect with event access
                      </Link>{" "}
                      to create events.
                    </p>
                  )
                ) : (
                  <p className="text-ink-500">
                    Saved to MailMind only.{" "}
                    <Link href="/settings" className="font-semibold text-brand-700 underline underline-offset-2">
                      Connect Google Calendar
                    </Link>{" "}
                    to add events there.
                  </p>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button type="button" onClick={closeModal} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? <Spinner /> : <CalendarPlus size={16} />}
                  {saving
                    ? "Saving…"
                    : addToGoogle && calendar.canWrite
                      ? "Save & review event"
                      : "Confirm & save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {googleConfirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm"
            aria-label="Close Google Calendar confirmation"
            onClick={() => {
              if (!creatingGoogleEvent) closeGoogleConfirm();
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="google-event-confirm-title"
            className="relative w-full max-w-md rounded-2xl border border-ink-200 bg-white p-5 shadow-lift sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
                <CalendarCheck2 size={17} />
              </span>
              <div>
                <h2 id="google-event-confirm-title" className="text-lg font-bold text-ink-900">
                  Create Google Calendar event?
                </h2>
                <p className="mt-1 text-xs leading-5 text-ink-500">
                  This is the final confirmation. No event has been created yet.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-ink-200 bg-ink-50/60 px-4 py-3 text-xs leading-5 text-ink-600">
              <p className="text-sm font-semibold text-ink-900">{googleConfirm.title}</p>
              <p className="mt-1">
                {formatDate(googleConfirm.start_time, { year: undefined })} ·{" "}
                {formatTime(googleConfirm.start_time)}–{formatTime(googleConfirm.end_time)} UTC
              </p>
              {googleConfirm.location && (
                <p className="mt-0.5 inline-flex items-center gap-1">
                  <MapPin size={11} /> {googleConfirm.location}
                </p>
              )}
              {googleConfirm.attendees && (
                <p className="mt-0.5 inline-flex items-center gap-1">
                  <Users size={11} /> {googleConfirm.attendees}
                </p>
              )}
              <p className="mt-2 text-[11px] text-ink-400">
                Created on your primary calendar. Google invitations are not sent; attendee names
                are added to the event description.
              </p>
            </div>

            {googleConfirmError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {googleConfirmError}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  closeGoogleConfirm();
                  setNotice("Meeting saved to MailMind. No Google Calendar event was created.");
                }}
                disabled={creatingGoogleEvent}
                className="btn-secondary"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={confirmGoogleEvent}
                disabled={creatingGoogleEvent}
                className="btn-primary"
              >
                {creatingGoogleEvent ? <Spinner /> : <CalendarCheck2 size={15} />}
                {creatingGoogleEvent ? "Creating event…" : "Confirm & create event"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
