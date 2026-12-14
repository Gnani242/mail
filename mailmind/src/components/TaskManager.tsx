"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Priority, Task } from "@/lib/types";
import { PriorityBadge } from "./Badges";
import { EmptyState } from "./EmptyState";
import { Spinner } from "./Spinner";
import { formatDate, formatDateTime, toDateInputValue } from "@/lib/format";
import clsx from "clsx";

type StatusFilter = "all" | "todo" | "done";
type PriorityFilter = "all" | Priority;

interface FormState {
  title: string;
  description: string;
  dueDate: string;
  priority: Priority;
}

interface Counts {
  all: number;
  active: number;
  completed: number;
}

const emptyForm: FormState = {
  title: "",
  description: "",
  dueDate: "",
  priority: "medium",
};

function todayStartUtc() {
  return new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`).getTime();
}

function isOverdue(task: Task) {
  return (
    task.status === "todo" &&
    task.due_date !== null &&
    new Date(task.due_date).getTime() < todayStartUtc()
  );
}

export function TaskManager({
  initialTasks,
  autoOpen = false,
}: {
  initialTasks: Task[];
  autoOpen?: boolean;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [counts, setCounts] = useState<Counts>({
    all: initialTasks.length,
    active: initialTasks.filter((task) => task.status === "todo").length,
    completed: initialTasks.filter((task) => task.status === "done").length,
  });
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [viewing, setViewing] = useState<Task | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewError, setViewError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const requestSequence = useRef(0);
  const filtersInitialized = useRef(false);
  const viewAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (autoOpen) {
      setForm(emptyForm);
      setEditing(null);
      setModalOpen(true);
    }
  }, [autoOpen]);

  useEffect(() => {
    if (modalOpen) {
      const timer = setTimeout(() => titleRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
  }, [modalOpen]);

  useEffect(() => {
    if (!modalOpen && !viewing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (modalOpen && !saving) closeModal();
      else if (viewing) closeDetails();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modalOpen, viewing, saving]);

  const loadTasks = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setListError(null);

    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (priorityFilter !== "all") params.set("priority", priorityFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);

      const response = await fetch(`/api/tasks?${params.toString()}`);
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load tasks.");
      if (requestId !== requestSequence.current) return;
      setTasks(data.tasks);
      setCounts(data.counts);
    } catch (err) {
      if (requestId !== requestSequence.current) return;
      setListError(err instanceof Error ? err.message : "Unable to load tasks.");
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [query, priorityFilter, statusFilter, router]);

  useEffect(() => {
    if (!filtersInitialized.current) {
      filtersInitialized.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void loadTasks();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadTasks]);

  const hasNarrowingFilters = query.trim() !== "" || priorityFilter !== "all";
  const hasFilters = hasNarrowingFilters || statusFilter !== "all";

  function clearFilters() {
    setQuery("");
    setPriorityFilter("all");
    setStatusFilter("all");
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(task: Task) {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description,
      dueDate: toDateInputValue(task.due_date),
      priority: task.priority,
    });
    setError(null);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
    setError(null);
  }

  function closeDetails() {
    viewAbort.current?.abort();
    viewAbort.current = null;
    setViewing(null);
    setViewError(null);
    setViewLoading(false);
  }

  async function openDetails(task: Task) {
    viewAbort.current?.abort();
    const controller = new AbortController();
    viewAbort.current = controller;
    setViewing(task);
    setViewError(null);
    setViewLoading(true);

    try {
      const response = await fetch(`/api/tasks/${task.id}`, { signal: controller.signal });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load the task.");
      if (controller.signal.aborted) return;
      setViewing(data.task);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setViewError(err instanceof Error ? err.message : "Unable to load the task.");
    } finally {
      if (!controller.signal.aborted) setViewLoading(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const title = form.title.trim();
    if (!title) {
      setError("Task title is required.");
      return;
    }

    let dueDate: string | null = null;
    if (form.dueDate) {
      const parsed = new Date(`${form.dueDate}T12:00:00.000Z`);
      if (Number.isNaN(parsed.getTime())) {
        setError("Choose a valid due date.");
        return;
      }
      dueDate = parsed.toISOString();
    }

    setSaving(true);
    const payload = {
      title,
      description: form.description.trim(),
      dueDate,
      priority: form.priority,
    };

    try {
      const response = await fetch(
        editing ? `/api/tasks/${editing.id}` : "/api/tasks",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save the task.");

      if (editing) {
        setTasks((current) =>
          current.map((task) => (task.id === editing.id ? data.task : task)),
        );
        setNotice("Task updated.");
      } else {
        setTasks((current) => [data.task, ...current]);
        setNotice("Task created.");
      }
      closeModal();
      void loadTasks();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save the task.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(task: Task) {
    setBusyId(task.id);
    setError(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: task.status === "done" ? "todo" : "done" }),
      });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to update the task.");
      setTasks((current) => current.map((item) => (item.id === task.id ? data.task : item)));
      setViewing((current) => (current && current.id === task.id ? data.task : current));
      setNotice(data.task.status === "done" ? "Task completed." : "Task reopened.");
      void loadTasks();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update the task.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeTask(task: Task) {
    setBusyId(task.id);
    setError(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to delete the task.");
      setTasks((current) => current.filter((item) => item.id !== task.id));
      setNotice("Task deleted.");
      setDeletingId(null);
      void loadTasks();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete the task.");
    } finally {
      setBusyId(null);
    }
  }

  const emptyTitle = hasNarrowingFilters
    ? "No tasks match those filters"
    : statusFilter === "done"
      ? "Nothing completed yet"
      : statusFilter === "todo"
        ? "No active tasks"
        : "No tasks yet";

  const emptyDescription = hasNarrowingFilters
    ? "Try a different search term, or clear the filters to see every task."
    : statusFilter === "done"
      ? "Complete a task and it will be archived here."
      : "Capture a follow-up with a due date and priority so nothing slips.";

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="inline-flex w-fit rounded-xl bg-ink-100 p-1"
            role="tablist"
            aria-label="Task status filters"
          >
            {(
              [
                { key: "all", label: "All", count: counts.all },
                { key: "todo", label: "Active", count: counts.active },
                { key: "done", label: "Completed", count: counts.completed },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={clsx(
                  "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition",
                  statusFilter === tab.key
                    ? "bg-white text-brand-700 shadow-sm"
                    : "text-ink-500 hover:text-ink-800",
                )}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus size={16} /> New task
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2 lg:flex-row">
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400"
            />
            <label htmlFor="task-search" className="sr-only">
              Search tasks
            </label>
            <input
              id="task-search"
              type="search"
              maxLength={100}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search tasks by title or description…"
              className="input pl-10"
            />
          </div>

          <div>
            <label htmlFor="task-priority-filter" className="sr-only">
              Filter tasks by priority
            </label>
            <select
              id="task-priority-filter"
              value={priorityFilter}
              onChange={(event) =>
                setPriorityFilter(event.target.value as PriorityFilter)
              }
              className="input py-2 lg:w-44"
            >
              <option value="all">All priorities</option>
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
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
                <ListChecks size={13} />
                {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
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

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={16} /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X size={14} />
          </button>
        </div>
      )}

      {listError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle size={16} /> {listError}
          </span>
          <button type="button" onClick={() => void loadTasks()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {error && !modalOpen && !viewing && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading && tasks.length === 0 ? (
        <ul className="space-y-2.5" aria-busy="true" aria-label="Loading tasks">
          {[0, 1, 2].map((row) => (
            <li key={row} className="card flex items-start gap-3 px-4 py-4">
              <div className="skeleton mt-0.5 h-5 w-5 rounded-md" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-1/3" />
                <div className="skeleton h-3 w-2/3" />
                <div className="skeleton h-3 w-24" />
              </div>
            </li>
          ))}
        </ul>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={hasNarrowingFilters ? Search : ListChecks}
          title={emptyTitle}
          description={emptyDescription}
          action={
            hasNarrowingFilters ? (
              <button type="button" onClick={clearFilters} className="btn-secondary">
                Clear filters
              </button>
            ) : statusFilter === "done" ? (
              <button type="button" onClick={() => setStatusFilter("todo")} className="btn-secondary">
                View active tasks
              </button>
            ) : statusFilter === "todo" ? (
              <button type="button" onClick={() => setStatusFilter("done")} className="btn-secondary">
                View completed tasks
              </button>
            ) : (
              <button type="button" onClick={openCreate} className="btn-primary">
                <Plus size={16} /> Create your first task
              </button>
            )
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {tasks.map((task) => {
            const done = task.status === "done";
            const overdue = isOverdue(task);
            return (
              <li key={task.id} className="card px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleStatus(task)}
                    disabled={busyId === task.id}
                    aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                    aria-pressed={done}
                    className={clsx(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                      done
                        ? "border-brand-600 bg-brand-600 text-white"
                        : "border-ink-300 bg-white hover:border-brand-400",
                    )}
                  >
                    {done ? <Check size={13} strokeWidth={3} /> : null}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDetails(task)}
                        aria-label={`View details for ${task.title}`}
                        className={clsx(
                          "rounded text-left text-sm font-semibold underline-offset-2 hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                          done ? "text-ink-400 line-through" : "text-ink-900",
                        )}
                      >
                        {task.title}
                      </button>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    {task.description && (
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-500">
                        {task.description}
                      </p>
                    )}
                    <p
                      className={clsx(
                        "mt-1.5 inline-flex items-center gap-1 text-[11px]",
                        overdue ? "font-semibold text-rose-600" : "text-ink-400",
                      )}
                    >
                      <CalendarDays size={11} />
                      {task.due_date
                        ? `${overdue ? "Overdue — due " : "Due "}${formatDate(task.due_date)}`
                        : "No due date"}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(task)}
                      className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                      aria-label={`Edit ${task.title}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(task.id)}
                      className="rounded-lg p-2 text-ink-400 transition hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete ${task.title}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {deletingId === task.id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2.5">
                    <p className="text-xs font-medium text-red-800">
                      Delete “{task.title}”? This cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setDeletingId(null)}
                        className="rounded-lg px-2.5 py-1 text-xs font-semibold text-ink-600 hover:bg-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTask(task)}
                        disabled={busyId === task.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        {busyId === task.id ? <Spinner className="h-3 w-3" /> : <Trash2 size={12} />}
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm"
            aria-label="Close task dialog"
            onClick={closeModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-dialog-title"
            className="relative w-full max-w-lg rounded-2xl border border-ink-200 bg-white p-5 shadow-lift sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="task-dialog-title" className="text-lg font-bold text-ink-900">
                  {editing ? "Edit task" : "New task"}
                </h2>
                <p className="mt-1 text-xs text-ink-500">
                  Tasks are saved to the database for your account.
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
                <label htmlFor="task-title" className="label">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  ref={titleRef}
                  id="task-title"
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  className="input"
                  placeholder="Follow up on the roadmap deck"
                />
              </div>

              <div>
                <label htmlFor="task-description" className="label">
                  Description
                </label>
                <textarea
                  id="task-description"
                  rows={3}
                  maxLength={2000}
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  className="input resize-y"
                  placeholder="Optional context or next steps"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-due" className="label">
                    Due date
                  </label>
                  <input
                    id="task-due"
                    type="date"
                    value={form.dueDate}
                    onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="task-priority" className="label">
                    Priority
                  </label>
                  <select
                    id="task-priority"
                    value={form.priority}
                    onChange={(event) =>
                      setForm({ ...form, priority: event.target.value as Priority })
                    }
                    className="input"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button type="button" onClick={closeModal} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? <Spinner /> : editing ? <Check size={16} /> : <Plus size={16} />}
                  {saving ? "Saving…" : editing ? "Save changes" : "Create task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm"
            aria-label="Close task details"
            onClick={closeDetails}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-details-title"
            className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-ink-200 bg-white p-5 shadow-lift sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="task-details-title" className="flex items-center gap-2 text-lg font-bold text-ink-900">
                  Task details
                  {viewLoading && <Spinner className="h-3.5 w-3.5 text-ink-400" />}
                </h2>
                <p className="mt-1 text-xs text-ink-500">Read-only view of the saved record.</p>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            {viewError && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {viewError}
              </p>
            )}

            <div className="mt-4 space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-ink-900">{viewing.title}</h3>
                  <PriorityBadge priority={viewing.priority} />
                  <span
                    className={clsx(
                      "chip",
                      viewing.status === "done"
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                        : "bg-brand-50 text-brand-700 ring-1 ring-brand-100",
                    )}
                  >
                    {viewing.status === "done" ? "Completed" : "Active"}
                  </span>
                </div>

                <div className="mt-3 rounded-xl bg-ink-50/70 px-4 py-3">
                  {viewing.description ? (
                    <p className="whitespace-pre-line text-sm leading-6 text-ink-700">
                      {viewing.description}
                    </p>
                  ) : (
                    <p className="text-sm text-ink-400">No description added.</p>
                  )}
                </div>
              </div>

              <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-xl border border-ink-200 px-3.5 py-2.5">
                  <dt className="font-semibold text-ink-500">Due date</dt>
                  <dd
                    className={clsx(
                      "mt-1 inline-flex items-center gap-1 font-medium",
                      isOverdue(viewing) ? "text-rose-600" : "text-ink-800",
                    )}
                  >
                    <CalendarDays size={12} />
                    {viewing.due_date
                      ? `${isOverdue(viewing) ? "Overdue — " : ""}${formatDate(viewing.due_date)}`
                      : "No due date"}
                  </dd>
                </div>
                <div className="rounded-xl border border-ink-200 px-3.5 py-2.5">
                  <dt className="font-semibold text-ink-500">Last updated</dt>
                  <dd className="mt-1 text-ink-800">
                    {formatDateTime(viewing.updated_at, { year: "numeric" })} UTC
                  </dd>
                </div>
                <div className="rounded-xl border border-ink-200 px-3.5 py-2.5 sm:col-span-2">
                  <dt className="font-semibold text-ink-500">Created</dt>
                  <dd className="mt-1 text-ink-800">
                    {formatDateTime(viewing.created_at, { year: "numeric" })} UTC
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={closeDetails} className="btn-secondary">
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const task = viewing;
                  closeDetails();
                  openEdit(task);
                }}
                className="btn-secondary"
              >
                <Pencil size={15} /> Edit task
              </button>
              <button
                type="button"
                onClick={() => toggleStatus(viewing)}
                disabled={busyId === viewing.id}
                className="btn-primary"
              >
                {busyId === viewing.id ? <Spinner /> : <Check size={15} />}
                {viewing.status === "done" ? "Reopen task" : "Mark complete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
