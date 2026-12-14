"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Inbox, Mail, Search, SlidersHorizontal, X } from "lucide-react";
import type { Email } from "@/lib/types";
import { CategoryBadge, PriorityBadge } from "./Badges";
import { EmptyState } from "./EmptyState";
import { Spinner } from "./Spinner";
import { formatDateTime, initials } from "@/lib/format";

const CATEGORIES = ["all", "Work", "Finance", "Personal", "Newsletter", "Support"] as const;

interface InboxViewProps {
  initialEmails: Email[];
  initialPriority?: string;
}

export function InboxView({ initialEmails, initialPriority = "all" }: InboxViewProps) {
  const [emails, setEmails] = useState<Email[]>(initialEmails);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [priority, setPriority] = useState<string>(initialPriority);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstRender = useRef(true);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (category !== "all") params.set("category", category);
      if (priority !== "all") params.set("priority", priority);
      if (unreadOnly) params.set("unread", "true");

      const response = await fetch(`/api/emails?${params.toString()}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load email.");
      if (id === requestId.current) setEmails(data.emails);
    } catch (err) {
      if (id === requestId.current) {
        setError(err instanceof Error ? err.message : "Unable to load email.");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query, category, priority, unreadOnly]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const hasFilters =
    query.trim() !== "" || category !== "all" || priority !== "all" || unreadOnly;

  function clearFilters() {
    setQuery("");
    setCategory("all");
    setPriority("all");
    setUnreadOnly(false);
  }

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400"
            />
            <label htmlFor="email-search" className="sr-only">
              Search email
            </label>
            <input
              id="email-search"
              type="search"
              maxLength={100}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search sender, subject, or content…"
              className="input pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor="category-filter" className="sr-only">
                Filter by category
              </label>
              <select
                id="category-filter"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="input w-auto min-w-[8.5rem] py-2"
              >
                {CATEGORIES.map((option) => (
                  <option key={option} value={option}>
                    {option === "all" ? "All categories" : option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="priority-filter" className="sr-only">
                Filter by priority
              </label>
              <select
                id="priority-filter"
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
                className="input w-auto min-w-[8rem] py-2"
              >
                <option value="all">All priorities</option>
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm font-medium text-ink-600">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(event) => setUnreadOnly(event.target.checked)}
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              />
              Unread only
            </label>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
          <span aria-live="polite" className="inline-flex items-center gap-2">
            {loading ? (
              <>
                <Spinner className="h-3.5 w-3.5" /> Updating results…
              </>
            ) : (
              <>
                <SlidersHorizontal size={13} />
                {emails.length} {emails.length === 1 ? "message" : "messages"}
                {hasFilters ? " match your filters" : ""}
              </>
            )}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
            >
              <X size={12} /> Clear filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </span>
          <button type="button" onClick={load} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      <div className="card overflow-hidden">
        {loading && emails.length === 0 ? (
          <div className="divide-y divide-ink-100">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center gap-3 px-5 py-4">
                <div className="skeleton h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3 w-1/3" />
                  <div className="skeleton h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : emails.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={hasFilters ? Search : Inbox}
              title={hasFilters ? "No messages match those filters" : "Your inbox is empty"}
              description={
                hasFilters
                  ? "Try a different search term or clear the filters to see all demo email."
                  : "When email arrives in a connected account it will appear here."
              }
              action={
                hasFilters ? (
                  <button type="button" onClick={clearFilters} className="btn-secondary">
                    Clear filters
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {emails.map((email) => (
              <li key={email.id}>
                <Link
                  href={`/inbox/${email.id}`}
                  className="flex items-start gap-3 px-4 py-4 transition-colors hover:bg-brand-50/40 focus-visible:bg-brand-50/60 focus-visible:outline-none sm:px-5"
                >
                  <span className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-[11px] font-bold text-white">
                    {initials(email.sender_name)}
                    {!email.is_read && (
                      <span
                        aria-label="Unread"
                        className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-500"
                      />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <p
                        className={`truncate text-sm ${
                          email.is_read ? "font-medium text-ink-700" : "font-bold text-ink-900"
                        }`}
                      >
                        {email.sender_name}
                      </p>
                      <span className="shrink-0 text-[11px] text-ink-400">
                        {formatDateTime(email.received_at, { hour: "numeric", minute: "2-digit" })}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 truncate text-sm ${
                        email.is_read ? "text-ink-600" : "font-semibold text-ink-900"
                      }`}
                    >
                      {email.subject}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{email.preview}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <CategoryBadge category={email.category} />
                      <PriorityBadge priority={email.priority} />
                      {email.is_demo === 1 && (
                        <span className="chip bg-sky-50 text-sky-700 ring-1 ring-sky-100">
                          Demo data
                        </span>
                      )}
                      {email.summary && (
                        <span className="chip bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                          <Mail size={11} /> Summarized
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
