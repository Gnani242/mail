import { AlertCircle, CheckCircle2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getGmailConnection } from "@/lib/gmail";
import { getGmailConfigStatus } from "@/lib/gmail-config";
import { getCalendarConnection } from "@/lib/calendar";
import { getCalendarConfigStatus } from "@/lib/calendar-config";
import { PageHeader } from "@/components/PageHeader";
import { SettingsForm } from "@/components/SettingsForm";
import { getAiStatus } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings · MailMind AI" };

type Notice = {
  tone: "success" | "warning" | "error";
  message: string;
};

function integrationNotice(
  provider: "Gmail" | "Google Calendar",
  status: string | undefined,
): Notice | null {
  if (!status) return null;
  if (status === "connected") {
    return {
      tone: "success",
      message:
        provider === "Gmail"
          ? "Gmail connected successfully. Use “Sync inbox” below to import your 15 most recent messages."
          : "Google Calendar connected successfully. Open the meeting planner to check real availability.",
    };
  }
  if (status === "denied") {
    return {
      tone: "warning",
      message: `${provider} connection was cancelled. No Google access was granted.`,
    };
  }
  if (status === "not_configured") {
    return {
      tone: "warning",
      message: `${provider} OAuth is not configured on this server. See the setup steps below.`,
    };
  }
  return {
    tone: "error",
    message: `We couldn't complete the ${provider} connection. Please try again, or check the server configuration.`,
  };
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ gmail?: string; calendar?: string; reason?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const aiStatus = getAiStatus();
  const gmailConfig = getGmailConfigStatus();
  const gmailConnection = getGmailConnection(user.id);
  const calendarConfig = getCalendarConfigStatus();
  const calendarConnection = getCalendarConnection(user.id);
  const notices = [
    integrationNotice("Gmail", params.gmail),
    integrationNotice("Google Calendar", params.calendar),
  ].filter((notice): notice is Notice => Boolean(notice));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Manage your profile, notification preferences, and integration status."
      />

      {notices.map((notice) => (
        <div
          key={notice.message}
          role={notice.tone === "error" ? "alert" : "status"}
          className={
            notice.tone === "success"
              ? "flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              : notice.tone === "warning"
                ? "flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                : "flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          }
        >
          {notice.tone === "success" ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          ) : (
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      ))}

      <SettingsForm
        user={user}
        aiStatus={{ configured: aiStatus.configured, model: aiStatus.model }}
        gmailConfig={gmailConfig}
        gmailConnection={gmailConnection}
        calendarConfig={calendarConfig}
        calendarConnection={calendarConnection}
      />
    </div>
  );
}
