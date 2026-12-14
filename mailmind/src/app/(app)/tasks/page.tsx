import { requireUser } from "@/lib/auth";
import { listTasks } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { TaskManager } from "@/components/TaskManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tasks · MailMind AI" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const tasks = listTasks(user.id);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tasks"
        description="Create, edit, complete, and delete tasks. Everything here is persisted for your account."
      />
      <TaskManager initialTasks={tasks} autoOpen={params.new === "1"} />
    </div>
  );
}
