import { z } from "zod";

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(60, "Name is too long."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(72, "Password is too long."),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const taskCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required.")
    .max(160, "Keep the title under 160 characters."),
  description: z.string().trim().max(2000, "Description is too long.").default(""),
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
});

export const taskUpdateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title is required.")
      .max(160, "Keep the title under 160 characters.")
      .optional(),
    description: z.string().trim().max(2000, "Description is too long.").optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
    priority: z.enum(["low", "medium", "high"]).optional(),
    status: z.enum(["todo", "done"]).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export const taskQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(100, "Search term must be 100 characters or fewer.")
    .optional(),
  priority: z
    .enum(["low", "medium", "high"], {
      error: "Priority must be low, medium, or high.",
    })
    .optional(),
  status: z
    .enum(["todo", "done"], { error: "Status must be todo or done." })
    .optional(),
});

export const meetingCreateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Meeting title is required.")
      .max(160, "Keep the title under 160 characters."),
    description: z.string().trim().max(2000).default(""),
    startTime: z.string().datetime({ offset: true, message: "Choose a valid start time." }),
    endTime: z.string().datetime({ offset: true, message: "Choose a valid end time." }),
    location: z.string().trim().max(160).default(""),
    attendees: z.string().trim().max(400).default(""),
  })
  .refine(
    (data) => new Date(data.endTime).getTime() > new Date(data.startTime).getTime(),
    { message: "End time must be after the start time.", path: ["endTime"] },
  );

export const meetingUpdateSchema = z.object({
  status: z.enum(["scheduled", "cancelled"]),
});

export const settingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(60)
    .optional(),
  digestFrequency: z.enum(["daily", "weekly", "off"]).optional(),
  notifyUrgent: z.boolean().optional(),
  notifyDeadlines: z.boolean().optional(),
});

export const replySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write a reply before sending.")
    .max(5000, "Reply is too long."),
  approved: z.literal(true, {
    error: "You must approve this reply before it can be sent.",
  }),
});

export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check the form and try again.";
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !result[key]) result[key] = issue.message;
  }
  return result;
}

export const aiReplySchema = z.object({
  instructions: z
    .string()
    .trim()
    .max(500, "Keep drafting instructions under 500 characters.")
    .optional(),
});

export const calendarEventSchema = z.object({
  approved: z.literal(true, {
    error: "You must confirm creating the Google Calendar event.",
  }),
});
