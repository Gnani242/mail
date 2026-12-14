export type Priority = "low" | "medium" | "high";
export type TaskStatus = "todo" | "done";
export type EmailCategory =
  | "Work"
  | "Finance"
  | "Personal"
  | "Newsletter"
  | "Support";

export interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
  digest_frequency: "daily" | "weekly" | "off";
  notify_urgent: number;
  notify_deadlines: number;
}

export interface Email {
  id: number;
  user_id: number;
  sender_name: string;
  sender_email: string;
  subject: string;
  preview: string;
  body: string;
  category: EmailCategory;
  priority: Priority;
  received_at: string;
  is_read: number;
  is_demo: number;
  summary: string | null;
  external_id: string | null;
  external_thread_id: string | null;
}

export interface EmailReply {
  id: number;
  email_id: number;
  user_id: number;
  body: string;
  mode: string;
  created_at: string;
}

export interface Task {
  id: number;
  user_id: number;
  title: string;
  description: string;
  due_date: string | null;
  priority: Priority;
  status: TaskStatus;
  created_at: string;
  updated_at: string;
}

export interface Meeting {
  id: number;
  user_id: number;
  title: string;
  description: string;
  start_time: string;
  end_time: string;
  location: string;
  attendees: string;
  status: "scheduled" | "cancelled";
  created_at: string;
  google_event_id: string | null;
  google_event_link: string | null;
  google_event_created_at: string | null;
}

export interface Integration {
  id: number;
  user_id: number;
  provider: "gmail" | "google_calendar";
  status: "disconnected" | "connected";
  connected_at: string | null;
}

export interface GmailConnection {
  accountEmail: string;
  scopes: string[];
  canRead: boolean;
  canSend: boolean;
  lastSyncedAt: string | null;
  connectedAt: string;
}

export interface GmailConfigStatus {
  configured: boolean;
  problems: string[];
  redirectUri: string | null;
}

export interface MailboxStatus {
  connected: boolean;
  accountEmail: string | null;
  canSend: boolean;
  lastSyncedAt: string | null;
  hasImportedEmail: boolean;
}

export interface CalendarConnection {
  accountEmail: string;
  scopes: string[];
  canRead: boolean;
  canWrite: boolean;
  connectedAt: string;
  lastCheckedAt: string | null;
}

export interface CalendarConfigStatus {
  configured: boolean;
  problems: string[];
  redirectUri: string | null;
}

export interface CalendarIntegrationStatus {
  configured: boolean;
  connected: boolean;
  canWrite: boolean;
  accountEmail: string | null;
}
