import { requireUser } from "@/lib/auth";
import { listMeetings } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { MeetingPlanner } from "@/components/MeetingPlanner";
import { getCalendarIntegrationStatus } from "@/lib/calendar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meetings · MailMind AI" };

export default async function MeetingsPage() {
  const user = await requireUser();
  const meetings = listMeetings(user.id);
  const calendar = getCalendarIntegrationStatus(user.id);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Meetings"
        description="See your month at a glance, check Google Calendar availability, and confirm events before they are created."
      />
      <MeetingPlanner initialMeetings={meetings} calendar={calendar} />
    </div>
  );
}
