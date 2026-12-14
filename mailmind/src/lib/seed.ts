import type { DatabaseSync } from "node:sqlite";

const HOUR = 60 * 60 * 1000;

function iso(date: Date) {
  return date.toISOString();
}

function atDay(offsetDays: number, hourUtc: number, minutes = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  d.setUTCHours(hourUtc, minutes, 0, 0);
  return d;
}

interface DemoEmail {
  senderName: string;
  senderEmail: string;
  subject: string;
  preview: string;
  body: string;
  category: string;
  priority: "low" | "medium" | "high";
  hoursAgo: number;
  isRead: number;
}

const DEMO_EMAILS: DemoEmail[] = [
  {
    senderName: "Priya Raman",
    senderEmail: "priya.raman@northwind.io",
    subject: "Q3 roadmap review — deck needed by Thursday",
    preview:
      "Hi, can you update the roadmap deck with the analytics milestones before Thursday's leadership review?",
    body: `Hi there,

Thanks for the great discussion on Monday. Before Thursday's leadership review, could you update the Q3 roadmap deck with the analytics milestones we agreed on? Please include the revised launch dates and the resourcing gaps for the mobile team.

I need the final version by Thursday at 5 PM so I can print copies for the exec session. If anything is blocked, reply today and we can jump on a quick call.

Thanks,
Priya`,
    category: "Work",
    priority: "high",
    hoursAgo: 2,
    isRead: 0,
  },
  {
    senderName: "Stripe Billing",
    senderEmail: "billing@stripe.com",
    subject: "Your invoice for November is ready",
    preview:
      "Invoice #10293 for $248.00 has been generated. Payment will be attempted on December 16.",
    body: `Hello,

Your invoice for November is now available.

Invoice number: 10293
Amount due: $248.00
Payment method: Visa ending in 4242
Automatic payment date: December 16

No action is needed if your card details are current. You can download a PDF copy from the billing portal. If you believe this charge is incorrect, contact us within 14 days.

The Stripe Billing team`,
    category: "Finance",
    priority: "medium",
    hoursAgo: 5,
    isRead: 0,
  },
  {
    senderName: "Marcus Lee",
    senderEmail: "marcus.lee@northwind.io",
    subject: "Re: API migration — one blocker left",
    preview:
      "The staging environment still returns 401 for service tokens. Can we pair for 30 minutes tomorrow morning?",
    body: `Hey,

Quick update on the API migration. Everything is green except one blocker: staging returns 401 for service account tokens. I suspect the audience claim in the new middleware is wrong, but I'd like a second pair of eyes.

Can we pair for 30 minutes tomorrow morning, ideally before 11 AM? I'm flexible after that too. If you can share the token config beforehand I'll take a first pass tonight.

Thanks,
Marcus`,
    category: "Work",
    priority: "high",
    hoursAgo: 8,
    isRead: 0,
  },
  {
    senderName: "Northwind Design Weekly",
    senderEmail: "newsletter@northwinddesign.com",
    subject: "Issue #48: designing calmer dashboards",
    preview:
      "This week: reducing visual noise, better empty states, and a teardown of three productivity apps.",
    body: `Issue #48 — Designing calmer dashboards

This week we look at how high-performing product teams reduce visual noise without losing information density. Inside:

1. A framework for deciding what belongs above the fold.
2. Three empty-state patterns that actually help users start.
3. A teardown of the onboarding flows in three productivity apps.

Read time: 7 minutes. You are receiving this because you subscribed to the Northwind Design Weekly newsletter. Unsubscribe anytime from the footer.

— The Northwind Design team`,
    category: "Newsletter",
    priority: "low",
    hoursAgo: 11,
    isRead: 1,
  },
  {
    senderName: "Elena Fischer",
    senderEmail: "elena.fischer@brightpath.co",
    subject: "Coffee next week? + intro to our new PM",
    preview:
      "Would love to reconnect and introduce you to our new product manager. Are you free Tuesday or Wednesday?",
    body: `Hi!

It has been a while. I hope the new role is going well.

I'd love to grab coffee next week and introduce you to Jonah, our new product manager. He is exploring integrations and I immediately thought of you. Are you free Tuesday or Wednesday afternoon? I can come to your side of town.

Let me know what works and I'll book something.

Warmly,
Elena`,
    category: "Personal",
    priority: "low",
    hoursAgo: 26,
    isRead: 1,
  },
  {
    senderName: "Acme Cloud Support",
    senderEmail: "support@acmecloud.com",
    subject: "Ticket #8812 — elevated error rate resolved",
    preview:
      "The incident affecting EU-West has been resolved. We have posted a full postmortem in your dashboard.",
    body: `Hello,

We are writing to confirm that the elevated error rate affecting the EU-West region has been resolved.

Incident window: 09:12–09:47 UTC
Impact: intermittent 502 responses for approximately 4% of requests
Root cause: a misconfigured load balancer health check during a routine deployment

A full postmortem is available in your Acme Cloud dashboard under Status > Incidents. No action is required from your side, but we recommend reviewing your retry settings.

Thank you for your patience,
Acme Cloud Support`,
    category: "Support",
    priority: "medium",
    hoursAgo: 30,
    isRead: 1,
  },
  {
    senderName: "David Okafor",
    senderEmail: "david.okafor@northwind.io",
    subject: "Contract renewal — signature needed by Friday",
    preview:
      "Legal approved the renewal. Please review the attached terms and sign by Friday so we don't lapse coverage.",
    body: `Hi,

Good news — legal has approved the vendor contract renewal with the updated data processing terms.

Please review the renewal summary and sign by Friday so we don't have a coverage gap at the end of the month. The only material change is the 30-day termination clause, which now matches our standard.

If you want to walk through it, I have 20 minutes open tomorrow at 2 PM. Otherwise, the signature link in the portal is ready.

Best,
David`,
    category: "Finance",
    priority: "high",
    hoursAgo: 33,
    isRead: 0,
  },
  {
    senderName: "Notion",
    senderEmail: "team@notion.so",
    subject: "What's new in your workspace this month",
    preview:
      "Databases got faster, comments have a new look, and a few tips for keeping your workspace tidy.",
    body: `Hi there,

Here's what's new in Notion this month:

- Database views load up to 40% faster.
- Comments now support mentions inside table cells.
- A new "tidy up" suggestion helps archive pages nobody has opened in a year.

You can manage email preferences in your account settings. This message was sent to you because you have a Notion workspace.

— The Notion team`,
    category: "Newsletter",
    priority: "low",
    hoursAgo: 50,
    isRead: 1,
  },
];

export function seedWorkspace(db: DatabaseSync, userId: number, demo = true) {
  const now = Date.now();

  const insertEmail = db.prepare(`
    INSERT INTO emails
      (user_id, sender_name, sender_email, subject, preview, body, category, priority, received_at, is_read, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const email of DEMO_EMAILS) {
    insertEmail.run(
      userId,
      email.senderName,
      email.senderEmail,
      email.subject,
      email.preview,
      email.body,
      email.category,
      email.priority,
      iso(new Date(now - email.hoursAgo * HOUR)),
      email.isRead,
      demo ? 1 : 0,
    );
  }

  const insertTask = db.prepare(`
    INSERT INTO tasks (user_id, title, description, due_date, priority, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tasks: Array<{
    title: string;
    description: string;
    due: string | null;
    priority: "low" | "medium" | "high";
    status: "todo" | "done";
  }> = [
    {
      title: "Update Q3 roadmap deck",
      description: "Add analytics milestones and revised launch dates for Priya's leadership review.",
      due: iso(atDay(0, 17)),
      priority: "high",
      status: "todo",
    },
    {
      title: "Pair with Marcus on API token bug",
      description: "Debug staging 401 responses for service account tokens.",
      due: iso(atDay(1, 10, 30)),
      priority: "high",
      status: "todo",
    },
    {
      title: "Review contract renewal terms",
      description: "Legal approved the 30-day termination clause. Sign by Friday.",
      due: iso(atDay(2, 16)),
      priority: "medium",
      status: "todo",
    },
    {
      title: "Book coffee with Elena",
      description: "Suggest Tuesday or Wednesday afternoon for the intro with Jonah.",
      due: iso(atDay(4, 12)),
      priority: "low",
      status: "todo",
    },
    {
      title: "Archive old design newsletter issues",
      description: "Clean up the inbox before the monthly review.",
      due: null,
      priority: "low",
      status: "done",
    },
  ];

  for (const task of tasks) {
    const timestamp = iso(new Date(now - 6 * HOUR));
    insertTask.run(
      userId,
      task.title,
      task.description,
      task.due,
      task.priority,
      task.status,
      timestamp,
      timestamp,
    );
  }

  const insertMeeting = db.prepare(`
    INSERT INTO meetings (user_id, title, description, start_time, end_time, location, attendees, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)
  `);

  const meetings = [
    {
      title: "Roadmap review prep",
      description: "Walk through the analytics milestones before the leadership session.",
      start: atDay(0, 15),
      end: atDay(0, 15, 45),
      location: "Zoom",
      attendees: "Priya Raman, Marcus Lee",
    },
    {
      title: "API migration pairing",
      description: "Debug the staging service-token 401 together.",
      start: atDay(1, 10),
      end: atDay(1, 10, 30),
      location: "Google Meet",
      attendees: "Marcus Lee",
    },
    {
      title: "Coffee with Elena & Jonah",
      description: "Intro chat about potential integrations.",
      start: atDay(3, 14),
      end: atDay(3, 15),
      location: "Blue Bottle, Market St",
      attendees: "Elena Fischer, Jonah Park",
    },
  ];

  for (const meeting of meetings) {
    insertMeeting.run(
      userId,
      meeting.title,
      meeting.description,
      iso(meeting.start),
      iso(meeting.end),
      meeting.location,
      meeting.attendees,
      iso(new Date(now - 12 * HOUR)),
    );
  }

  const insertIntegration = db.prepare(
    "INSERT INTO integrations (user_id, provider, status, connected_at) VALUES (?, ?, 'disconnected', NULL)",
  );
  insertIntegration.run(userId, "gmail");
  insertIntegration.run(userId, "google_calendar");
}
