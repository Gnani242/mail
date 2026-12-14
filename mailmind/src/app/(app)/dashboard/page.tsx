import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  CheckSquare,
  Flame,
  Inbox,
  Mail,
  Plus,
  Sparkles,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getMailboxStatus } from "@/lib/gmail";
import { getDashboardData } from "@/lib/queries";
import { StatCard } from "@/components/StatCard";
import { MailboxNotice, PageHeader } from "@/components/PageHeader";
import { PriorityBadge } from "@/components/Badges";
import { EmptyState } from "@/components/EmptyState";
import { formatDate, formatDateTime, formatTime, initials, isToday } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const { stats, urgentEmails, recentEmails, upcomingMeetings, dueTasks } =
    getDashboardData(user.id);
  const mailbox = getMailboxStatus(user.id);

  const firstName = user.name.split(" ")[0] ?? user.name;
  const hour = new Date().getUTCHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description={`${today} · Here is what needs your attention across email, tasks, and meetings.`}
        action={
          <>
            <Link href="/inbox" className="btn-secondary">
              <Inbox size={16} />
              Open inbox
            </Link>
            <Link href="/tasks?new=1" className="btn-primary">
              <Plus size={16} />
              New task
            </Link>
          </>
        }
      />

      <MailboxNotice mailbox={mailbox} />

      <section aria-label="Workspace statistics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Unread emails"
          value={stats.unreadEmails}
          hint={`${stats.totalEmails} messages in your inbox`}
          icon={Mail}
          accent="purple"
        />
        <StatCard
          label="Open tasks"
          value={stats.openTasks}
          hint={`${stats.tasksDueToday} due today or overdue`}
          icon={CheckSquare}
          accent="blue"
        />
        <StatCard
          label="Urgent & unread"
          value={stats.urgentEmails}
          hint="High-priority messages waiting on you"
          icon={Flame}
          accent="rose"
        />
        <StatCard
          label="Meetings today"
          value={stats.meetingsToday}
          hint="Scheduled on your MailMind calendar"
          icon={CalendarClock}
          accent="emerald"
        />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="card xl:col-span-2" aria-labelledby="attention-heading">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                <Flame size={15} />
              </span>
              <h2 id="attention-heading" className="section-title">
                Needs attention
              </h2>
            </div>
            <Link
              href="/inbox?priority=high"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
            >
              View all <ArrowRight size={13} />
            </Link>
          </div>

          {urgentEmails.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Sparkles}
                title="Inbox zero on urgent mail"
                description="No high-priority unread emails. New urgent messages will appear here automatically."
                action={
                  <Link href="/inbox" className="btn-secondary">
                    Browse inbox
                  </Link>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-ink-100">
              {urgentEmails.map((email) => (
                <li key={email.id}>
                  <Link
                    href={`/inbox/${email.id}`}
                    className="flex items-start gap-3 px-5 py-4 transition-colors hover:bg-brand-50/40 focus-visible:outline-none focus-visible:bg-brand-50/60"
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-sky-500 text-[11px] font-bold text-white">
                      {initials(email.sender_name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-ink-900">
                          {email.sender_name}
                        </p>
                        <PriorityBadge priority={email.priority} />
                        <span className="text-[11px] text-ink-400">
                          {formatDateTime(email.received_at, { hour: "numeric", minute: "2-digit" })}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-sm font-medium text-ink-700">
                        {email.subject}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{email.preview}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="meetings-heading">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <CalendarClock size={15} />
              </span>
              <h2 id="meetings-heading" className="section-title">
                Upcoming meetings
              </h2>
            </div>
            <Link
              href="/meetings"
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              Calendar
            </Link>
          </div>

          {upcomingMeetings.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={CalendarPlus}
                title="No meetings scheduled"
                description="Plan a focus block or propose a time with your team."
                action={
                  <Link href="/meetings" className="btn-secondary">
                    Plan a meeting
                  </Link>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-ink-100">
              {upcomingMeetings.map((meeting) => (
                <li key={meeting.id} className="flex gap-3 px-5 py-4">
                  <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                    <span className="text-[10px] font-bold uppercase">
                      {formatDate(meeting.start_time, { year: undefined, month: "short" })}
                    </span>
                    <span className="text-sm font-bold leading-none">
                      {new Date(meeting.start_time).getUTCDate()}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink-900">{meeting.title}</p>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {isToday(meeting.start_time) ? "Today" : formatDate(meeting.start_time, { year: undefined })} ·{" "}
                      {formatTime(meeting.start_time)}–{formatTime(meeting.end_time)} UTC
                    </p>
                    {meeting.location && (
                      <p className="mt-0.5 truncate text-[11px] text-ink-400">{meeting.location}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card" aria-labelledby="tasks-heading">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <CheckSquare size={15} />
              </span>
              <h2 id="tasks-heading" className="section-title">
                Priority tasks
              </h2>
            </div>
            <Link href="/tasks" className="text-xs font-semibold text-brand-700 hover:underline">
              Manage tasks
            </Link>
          </div>

          {dueTasks.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={CheckSquare}
                title="No open tasks"
                description="When you create a task, it will show up here with its due date."
                action={
                  <Link href="/tasks" className="btn-secondary">
                    Add a task
                  </Link>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-ink-100">
              {dueTasks.map((task) => {
                const overdue =
                  task.due_date !== null &&
                  new Date(task.due_date).getTime() <
                    new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`).getTime() &&
                  task.status === "todo";
                return (
                  <li key={task.id} className="flex items-start gap-3 px-5 py-3.5">
                    <span
                      aria-hidden
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                        task.priority === "high"
                          ? "bg-rose-500"
                          : task.priority === "medium"
                            ? "bg-amber-400"
                            : "bg-ink-300"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink-900">{task.title}</p>
                      <p className={`mt-0.5 text-xs ${overdue ? "text-rose-600" : "text-ink-500"}`}>
                        {task.due_date
                          ? `${overdue ? "Overdue · " : "Due "}${formatDate(task.due_date, { year: undefined })}`
                          : "No due date"}
                      </p>
                    </div>
                    <PriorityBadge priority={task.priority} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="recent-heading">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-100 text-ink-600">
                <Mail size={15} />
              </span>
              <h2 id="recent-heading" className="section-title">
                Recent email
              </h2>
            </div>
            <Link href="/inbox" className="text-xs font-semibold text-brand-700 hover:underline">
              Open inbox
            </Link>
          </div>
          <ul className="divide-y divide-ink-100">
            {recentEmails.map((email) => (
              <li key={email.id}>
                <Link
                  href={`/inbox/${email.id}`}
                  className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-brand-50/40"
                >
                  <span
                    aria-hidden
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      email.is_read ? "bg-transparent" : "bg-brand-500"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm ${
                        email.is_read ? "font-medium text-ink-700" : "font-semibold text-ink-900"
                      }`}
                    >
                      {email.sender_name} · {email.subject}
                    </p>
                    <p className="truncate text-xs text-ink-400">{email.preview}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-ink-400">
                    {formatDateTime(email.received_at, { hour: "numeric", minute: "2-digit" })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
