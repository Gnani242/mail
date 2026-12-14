"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Loader2,
  Mail,
  MailOpen,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import type { Email, EmailReply, MailboxStatus } from "@/lib/types";
import type { EmailInsights } from "@/lib/email-ai";
import { CategoryBadge, PriorityBadge } from "./Badges";
import { Spinner } from "./Spinner";
import { formatDateTime, initials } from "@/lib/format";

interface EmailDetailProps {
  email: Email;
  replies: EmailReply[];
  userName: string;
  aiConfigured: boolean;
  aiModel: string | null;
  mailbox: MailboxStatus;
}

interface AiInsights {
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  replyNeeded: boolean;
  suggestedReply: string | null;
}

export function EmailDetail({
  email,
  replies: initialReplies,
  userName,
  aiConfigured,
  aiModel,
  mailbox,
}: EmailDetailProps) {
  const router = useRouter();
  const [isRead, setIsRead] = useState(Boolean(email.is_read));
  const [insights, setInsights] = useState<EmailInsights | null>(null);
  const [summary, setSummary] = useState<string | null>(email.summary);
  const [generating, setGenerating] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [replyBody, setReplyBody] = useState("");
  const [approved, setApproved] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [sendNote, setSendNote] = useState<string | null>(null);
  const [replies, setReplies] = useState<EmailReply[]>(initialReplies);

  const [taskState, setTaskState] = useState<"idle" | "saving" | "saved">("idle");
  const [taskError, setTaskError] = useState<string | null>(null);
  const [togglingRead, setTogglingRead] = useState(false);

  const [aiInsights, setAiInsights] = useState<AiInsights | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [draftInstructions, setDraftInstructions] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);

  const markedRef = useRef(false);
  const replyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Only auto-mark on the first mount. Without this guard, toggling an email
    // back to unread triggers a refresh whose new props look like a fresh
    // unread email and would immediately mark it read again.
    if (markedRef.current) return;
    markedRef.current = true;
    if (email.is_read) return;

    fetch(`/api/emails/${email.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead: true }),
    })
      .then((response) => {
        if (response.ok) {
          setIsRead(true);
          router.refresh();
        }
      })
      .catch(() => undefined);
  }, [email.id, email.is_read, router]);

  async function toggleRead() {
    setTogglingRead(true);
    try {
      const next = !isRead;
      const response = await fetch(`/api/emails/${email.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isRead: next }),
      });
      if (response.ok) {
        setIsRead(next);
        router.refresh();
      }
    } finally {
      setTogglingRead(false);
    }
  }

  async function generateSummary() {
    setGenerating(true);
    setSummaryError(null);
    try {
      const response = await fetch(`/api/emails/${email.id}/summary`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to generate a summary.");
      setInsights(data.insights);
      setSummary(data.insights.summary);
    } catch (error) {
      setSummaryError(error instanceof Error ? error.message : "Unable to generate a summary.");
    } finally {
      setGenerating(false);
    }
  }

  async function generateAiSummary() {
    setAiLoading(true);
    setAiError(null);
    try {
      const response = await fetch(`/api/emails/${email.id}/ai-summary`, {
        method: "POST",
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        if (data.code === "AI_NOT_CONFIGURED") setAiUnavailable(true);
        setAiError(data.error ?? "Unable to generate AI insights. Please try again.");
        return;
      }
      setAiInsights(data.insights);
    } catch {
      setAiError("Network error. Check your connection and try again.");
    } finally {
      setAiLoading(false);
    }
  }

  async function draftReplyWithAi() {
    setDrafting(true);
    setDraftError(null);
    setSendNote(null);
    try {
      const response = await fetch(`/api/emails/${email.id}/ai-reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instructions: draftInstructions.trim() || undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        if (data.code === "AI_NOT_CONFIGURED") setAiUnavailable(true);
        setDraftError(data.error ?? "Unable to draft a reply with AI. Please try again.");
        return;
      }
      setReplyBody(data.reply);
      setApproved(false);
      setTimeout(() => replyRef.current?.focus(), 50);
    } catch {
      setDraftError("Network error. Check your connection and try again.");
    } finally {
      setDrafting(false);
    }
  }

  async function sendReply(event: React.FormEvent) {
    event.preventDefault();
    setReplyError(null);
    setSendNote(null);

    if (!approved) {
      setReplyError("Please confirm that you approve this reply before sending.");
      return;
    }

    setSending(true);
    try {
      const response = await fetch(`/api/emails/${email.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: replyBody, approved: true }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (
          data.code === "GMAIL_REAUTH_REQUIRED" ||
          data.code === "GMAIL_NOT_CONNECTED" ||
          data.code === "GMAIL_SEND_FORBIDDEN"
        ) {
          router.refresh();
        }
        throw new Error(data.error ?? "Unable to save the reply.");
      }
      setReplies((current) => [...current, data.reply]);
      setSendNote(data.message);
      setReplyBody("");
      setApproved(false);
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : "Unable to save the reply.");
    } finally {
      setSending(false);
    }
  }

  async function createTask() {
    setTaskState("saving");
    setTaskError(null);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Follow up: ${email.subject}`,
          description: `From ${email.sender_name} <${email.sender_email}>\n\n${email.preview}`,
          priority: email.priority,
          dueDate: null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to create a task.");
      setTaskState("saved");
      router.refresh();
    } catch (error) {
      setTaskState("idle");
      setTaskError(error instanceof Error ? error.message : "Unable to create a task.");
    }
  }

  const showInsights = insights !== null;
  const showAiSetup = !aiConfigured || aiUnavailable;
  const isRealEmail = email.is_demo === 0;
  const canSendReal = isRealEmail && mailbox.connected && mailbox.canSend;
  const realReplyBlocked = isRealEmail && !canSendReal;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/inbox"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-brand-700"
        >
          <ArrowLeft size={15} /> Back to inbox
        </Link>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={createTask}
            disabled={taskState !== "idle"}
            className="btn-secondary"
          >
            {taskState === "saving" ? (
              <Spinner />
            ) : taskState === "saved" ? (
              <CheckCircle2 size={16} className="text-emerald-600" />
            ) : (
              <ClipboardList size={16} />
            )}
            {taskState === "saved" ? "Task created" : taskState === "saving" ? "Creating…" : "Create task"}
          </button>
          <button type="button" onClick={toggleRead} disabled={togglingRead} className="btn-secondary">
            {togglingRead ? <Spinner /> : isRead ? <Mail size={16} /> : <MailOpen size={16} />}
            {isRead ? "Mark unread" : "Mark read"}
          </button>
        </div>
      </div>

      {taskError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {taskError}
        </div>
      )}
      {taskState === "saved" && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={16} /> Task added to your task list.
          </span>
          <Link href="/tasks" className="font-semibold underline underline-offset-2">
            View tasks
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <article className="card xl:col-span-2">
          <header className="border-b border-ink-100 px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge category={email.category} />
              <PriorityBadge priority={email.priority} />
              {email.is_demo === 1 ? (
                <span className="chip bg-sky-50 text-sky-700 ring-1 ring-sky-100">
                  Demo data
                </span>
              ) : (
                <span className="chip bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <Mail size={11} /> Gmail
                </span>
              )}
            </div>
            <h1 className="mt-3 text-xl font-bold tracking-tight text-ink-900 sm:text-2xl">
              {email.subject}
            </h1>
            <div className="mt-4 flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-xs font-bold text-white">
                {initials(email.sender_name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink-900">{email.sender_name}</p>
                <p className="truncate text-xs text-ink-500">
                  {email.sender_email} · {formatDateTime(email.received_at)} UTC
                </p>
              </div>
            </div>
          </header>

          <div className="px-5 py-6 sm:px-6">
            <div className="whitespace-pre-line text-[15px] leading-7 text-ink-700">
              {email.body}
            </div>
          </div>

          {replies.length > 0 && (
            <section className="border-t border-ink-100 bg-ink-50/40 px-5 py-5 sm:px-6" aria-labelledby="thread-heading">
              <h2 id="thread-heading" className="text-sm font-semibold text-ink-900">
                Saved replies ({replies.length})
              </h2>
              <ul className="mt-3 space-y-3">
                {replies.map((reply) => (
                  <li key={reply.id} className="rounded-xl border border-ink-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-ink-700">
                        {userName} · you
                      </p>
                      <span
                        className={
                          reply.mode === "gmail"
                            ? "chip bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                            : "chip bg-sky-50 text-sky-700 ring-1 ring-sky-100"
                        }
                      >
                        {reply.mode === "gmail" ? "Sent via Gmail" : "Local demo"}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink-600">
                      {reply.body}
                    </p>
                    <p className="mt-2 text-[11px] text-ink-400">
                      {formatDateTime(reply.created_at)} UTC ·{" "}
                      {reply.mode === "gmail" ? "sent through Gmail" : "not sent over email"}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>

        <aside className="space-y-5">
          <section className="card overflow-hidden" aria-labelledby="ai-heading">
            <div className="flex items-center justify-between gap-2 border-b border-ink-100 bg-gradient-to-r from-brand-50 via-white to-sky-50 px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white">
                  <Sparkles size={14} />
                </span>
                <h2 id="ai-heading" className="section-title">
                  AI insights
                </h2>
              </div>
              {showAiSetup ? (
                <span className="chip bg-amber-50 text-amber-700 ring-1 ring-amber-100">
                  Not configured
                </span>
              ) : aiModel ? (
                <span className="chip bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                  {aiModel}
                </span>
              ) : null}
            </div>

            <div className="px-5 py-4">
              {showAiSetup ? (
                <div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <KeyRound size={13} /> AI is not configured
                    </p>
                    <p className="mt-1">
                      No AI output is simulated. Set{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                        LLM_API_KEY
                      </code>{" "}
                      (or{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                        OPENAI_API_KEY
                      </code>
                      ) in the server environment, then restart the app.
                    </p>
                    <p className="mt-1">
                      Optional:{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                        LLM_MODEL
                      </code>{" "}
                      (default <span className="font-mono">gpt-4o-mini</span>) and{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                        LLM_BASE_URL
                      </code>
                      .
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] leading-4 text-ink-400">
                    The local summary and manual reply below still work without a key.
                  </p>
                </div>
              ) : aiLoading ? (
                <div aria-busy="true" className="space-y-3">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-brand-700">
                    <Spinner /> Summarizing with AI…
                  </span>
                  <div className="space-y-2">
                    <div className="skeleton h-3 w-full" />
                    <div className="skeleton h-3 w-5/6" />
                    <div className="skeleton h-3 w-2/3" />
                  </div>
                  <p className="text-[11px] text-ink-400">
                    This usually takes a few seconds.
                  </p>
                </div>
              ) : aiInsights ? (
                <div className="space-y-4">
                  {aiError && (
                    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                      {aiError}
                    </p>
                  )}
                  <p className="text-sm leading-6 text-ink-700">{aiInsights.summary}</p>

                  {aiInsights.keyPoints.length > 0 && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-400">
                        Key points
                      </h3>
                      <ul className="mt-2 space-y-2">
                        {aiInsights.keyPoints.map((point, index) => (
                          <li key={index} className="flex gap-2 text-xs leading-5 text-ink-600">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {aiInsights.actionItems.length > 0 && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-400">
                        Action items
                      </h3>
                      <ul className="mt-2 space-y-2">
                        {aiInsights.actionItems.map((item, index) => (
                          <li key={index} className="flex gap-2 text-xs leading-5 text-ink-600">
                            <Check size={13} className="mt-0.5 shrink-0 text-emerald-500" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {aiInsights.suggestedReply ? (
                    <button
                      type="button"
                      onClick={() => {
                        setReplyBody(aiInsights.suggestedReply ?? "");
                        setApproved(false);
                        setSendNote(null);
                        replyRef.current?.focus();
                      }}
                      className="btn-secondary w-full"
                    >
                      <Wand2 size={15} /> Use AI reply
                    </button>
                  ) : (
                    <p className="rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-500">
                      The AI did not suggest a reply for this message.
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] leading-4 text-ink-400">
                      AI-generated · review before sending.
                    </p>
                    <button
                      type="button"
                      onClick={generateAiSummary}
                      className="shrink-0 text-[11px] font-semibold text-brand-700 hover:underline"
                    >
                      Regenerate
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  {aiError && (
                    <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                      {aiError}
                      <button
                        type="button"
                        onClick={generateAiSummary}
                        className="ml-2 font-semibold underline"
                      >
                        Retry
                      </button>
                    </p>
                  )}
                  <p className="text-sm leading-6 text-ink-500">
                    Summarize this email and draft a professional reply with your configured AI
                    model. Only this message&apos;s content is sent to the provider.
                  </p>
                  <button
                    type="button"
                    onClick={generateAiSummary}
                    className="btn-primary mt-3 w-full"
                  >
                    <Sparkles size={15} /> Summarize with AI
                  </button>
                  <p className="mt-2 text-[10px] leading-4 text-ink-400">
                    API keys stay on the server. Review all AI output before acting.
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="card overflow-hidden" aria-labelledby="summary-heading">
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 bg-ink-50/60 px-5 py-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-700 text-white">
                <Wand2 size={14} />
              </span>
              <h2 id="summary-heading" className="section-title">
                Quick local summary
              </h2>
              <span className="chip ml-auto bg-ink-100 text-ink-500 ring-1 ring-ink-200">
                No external AI
              </span>
            </div>
            <div className="px-5 py-4">
              {summaryError && (
                <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {summaryError}
                </p>
              )}

              {showInsights ? (
                <div className="space-y-4">
                  <p className="text-sm leading-6 text-ink-700">{insights.summary}</p>

                  {insights.keyPoints.length > 0 && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-400">
                        Key points
                      </h3>
                      <ul className="mt-2 space-y-2">
                        {insights.keyPoints.map((point, index) => (
                          <li key={index} className="flex gap-2 text-xs leading-5 text-ink-600">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {insights.actionItems.length > 0 && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-400">
                        Action items
                      </h3>
                      <ul className="mt-2 space-y-2">
                        {insights.actionItems.map((item, index) => (
                          <li key={index} className="flex gap-2 text-xs leading-5 text-ink-600">
                            <Check size={13} className="mt-0.5 shrink-0 text-emerald-500" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {insights.suggestedReply ? (
                    <button
                      type="button"
                      onClick={() => {
                        setReplyBody(insights.suggestedReply ?? "");
                        setApproved(false);
                        setSendNote(null);
                      }}
                      className="btn-secondary w-full"
                    >
                      <Wand2 size={15} /> Use template reply
                    </button>
                  ) : (
                    <p className="rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-500">
                      This message looks informational, so a reply is probably not needed.
                    </p>
                  )}

                  <p className="text-[10px] leading-4 text-ink-400">
                    Generated locally with an extractive summarizer — no external AI service or
                    API key is used. Always review before acting.
                  </p>
                </div>
              ) : summary ? (
                <div className="space-y-3">
                  <p className="text-sm leading-6 text-ink-700">{summary}</p>
                  <button type="button" onClick={generateSummary} disabled={generating} className="btn-secondary w-full">
                    {generating ? <Spinner /> : <Sparkles size={15} />}
                    {generating ? "Refreshing…" : "Refresh local summary"}
                  </button>
                </div>
              ) : (
                <div>
                  <p className="text-sm leading-6 text-ink-500">
                    A fast extractive summary generated on this server. It also extracts action
                    items and a template reply, and works without any AI provider configured.
                  </p>
                  <button type="button" onClick={generateSummary} disabled={generating} className="btn-secondary mt-3 w-full">
                    {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 size={15} />}
                    {generating ? "Summarizing…" : "Summarize locally"}
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="card px-5 py-4" aria-labelledby="compose-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="compose-heading" className="section-title">
                Reply
              </h2>
              {aiConfigured && (
                <span className="chip bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                  AI drafting
                </span>
              )}
            </div>
            <form onSubmit={sendReply} className="mt-3 space-y-3">
              <label htmlFor="reply-body" className="sr-only">
                Reply body
              </label>
              <textarea
                ref={replyRef}
                id="reply-body"
                value={replyBody}
                onChange={(event) => setReplyBody(event.target.value)}
                rows={7}
                className="input resize-y"
                placeholder="Write your reply…"
                aria-describedby="reply-mode"
              />

              {aiConfigured && (
                <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-3">
                  <label htmlFor="draft-instructions" className="mb-1.5 block text-[11px] font-semibold text-ink-600">
                    AI drafting instructions (optional)
                  </label>
                  <input
                    id="draft-instructions"
                    value={draftInstructions}
                    onChange={(event) => setDraftInstructions(event.target.value)}
                    maxLength={500}
                    className="input bg-white py-2 text-xs"
                    placeholder="e.g., Confirm the Thursday deadline"
                  />
                  <button
                    type="button"
                    onClick={draftReplyWithAi}
                    disabled={drafting || aiUnavailable}
                    className="btn-secondary mt-2 w-full"
                  >
                    {drafting ? <Spinner /> : <Wand2 size={15} />}
                    {drafting
                      ? "Drafting with AI…"
                      : replyBody.trim()
                        ? "Replace draft with AI"
                        : "Draft reply with AI"}
                  </button>
                  {draftError && (
                    <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-700">
                      {draftError}
                    </p>
                  )}
                  {aiUnavailable && !draftError && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                      AI is not configured on this server. See the AI insights card.
                    </p>
                  )}
                  <p className="mt-2 text-[10px] leading-4 text-ink-400">
                    AI drafts are suggestions. Review and approve before saving.
                  </p>
                </div>
              )}

              {canSendReal ? (
                <p id="reply-mode" className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] leading-4 text-emerald-800">
                  This message came from Gmail. After you approve, the reply is sent through Gmail
                  to {email.sender_email}.
                </p>
              ) : realReplyBlocked ? (
                <p id="reply-mode" className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-800">
                  {mailbox.connected
                    ? "Gmail is connected with read-only access. Reconnect Gmail and allow sending to reply."
                    : "Gmail is disconnected. Reconnect Gmail to reply to this message."}
                </p>
              ) : (
                <p id="reply-mode" className="rounded-lg bg-sky-50 px-3 py-2 text-[11px] leading-4 text-sky-800">
                  No mailbox is connected. Approved replies are saved to the local demo thread —
                  they are not delivered to a real address.
                </p>
              )}

              <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-ink-600">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(event) => setApproved(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                />
                {canSendReal
                  ? "I approve sending this reply through Gmail."
                  : "I approve sending this reply. I understand it is stored locally in demo mode."}
              </label>

              {replyError && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {replyError}
                </p>
              )}
              {sendNote && (
                <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {sendNote}
                </p>
              )}

              <button
                type="submit"
                disabled={sending || replyBody.trim() === "" || realReplyBlocked}
                className="btn-primary w-full"
              >
                {sending ? <Spinner /> : <Send size={15} />}
                {sending
                  ? "Sending…"
                  : canSendReal
                    ? "Send via Gmail"
                    : "Send reply"}
              </button>
            </form>
          </section>
        </aside>
      </div>

      {summary && !showInsights && (
        <div className="flex items-center gap-2 text-xs text-ink-400">
          <AlertCircle size={13} /> Summary stored earlier. Regenerate to see action items.
        </div>
      )}
    </div>
  );
}
