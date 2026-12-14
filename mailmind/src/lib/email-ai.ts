import "server-only";
import type { Email } from "./types";

export interface EmailInsights {
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  suggestedReply: string | null;
  replyNeeded: boolean;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "with", "this", "from", "have", "will", "your",
  "about", "would", "there", "their", "been", "were", "they", "them", "than",
  "then", "into", "more", "some", "what", "when", "which", "while", "you",
  "our", "can", "could", "should", "just", "also", "very", "much", "here",
  "there", "these", "those", "over", "under", "again", "still", "only",
  "because", "before", "after", "between", "through", "during", "without",
]);

const URGENCY_WORDS = [
  "urgent", "asap", "deadline", "by friday", "by thursday", "by monday",
  "today", "tomorrow", "blocker", "sign", "renewal", "payment", "due",
];

const ACTION_PATTERN =
  /\b(please|could you|can you|need|needs|required?|review|sign|confirm|send|reply|book|schedule|update|share|submit|complete|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today)|before \d)\b/i;

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15);
}

function wordFrequency(sentences: string[]): Map<string, number> {
  const freq = new Map<string, number>();
  for (const sentence of sentences) {
    for (const raw of sentence.toLowerCase().match(/[a-z']{4,}/g) ?? []) {
      if (STOP_WORDS.has(raw)) continue;
      freq.set(raw, (freq.get(raw) ?? 0) + 1);
    }
  }
  return freq;
}

function scoreSentence(sentence: string, index: number, freq: Map<string, number>) {
  const words = sentence.toLowerCase().match(/[a-z']{4,}/g) ?? [];
  const unique = new Set(words);
  let score = 0;
  for (const word of unique) {
    score += freq.get(word) ?? 0;
  }
  score /= Math.sqrt(Math.max(words.length, 4));
  if (index <= 1) score += 0.75;
  if (URGENCY_WORDS.some((w) => sentence.toLowerCase().includes(w))) score += 0.6;
  return score;
}

function cleanSentence(sentence: string) {
  return sentence.replace(/\s+/g, " ").trim();
}

function shorten(text: string, max = 180) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export function generateEmailInsights(
  email: Pick<
    Email,
    "sender_name" | "subject" | "body" | "category" | "priority"
  >,
  userName: string,
): EmailInsights {
  const sentences = splitSentences(email.body);
  const freq = wordFrequency(sentences);

  const ranked = sentences
    .map((sentence, index) => ({
      sentence,
      index,
      score: scoreSentence(sentence, index, freq),
    }))
    .sort((a, b) => b.score - a.score);

  const top = ranked.slice(0, 3).sort((a, b) => a.index - b.index);
  const summary =
    top.length > 0
      ? top.map((item) => cleanSentence(item.sentence)).join(" ")
      : email.body.slice(0, 220);

  const actionItems = sentences
    .filter((sentence) => ACTION_PATTERN.test(sentence))
    .map((sentence) => shorten(cleanSentence(sentence), 160))
    .slice(0, 3);

  const firstName = email.sender_name.split(" ")[0] || "there";
  const deadlineMatch = email.body.match(
    /\b(by (?:monday|tuesday|wednesday|thursday|friday|today|tomorrow)[^.,\n]*)/i,
  );
  const deadline = deadlineMatch ? deadlineMatch[1].trim() : null;

  const replyNeeded =
    email.category !== "Newsletter" || email.priority === "high";

  let suggestedReply: string | null = null;

  if (replyNeeded) {
    const signOff = `Best,\n${userName}`;
    switch (email.category) {
      case "Work":
        suggestedReply = `Hi ${firstName},\n\nThanks for the detailed note. I've reviewed the request and I'm on it. ${
          deadline ? `I'll make sure everything is with you ${deadline}.` : "I'll share an update as soon as I have something concrete."
        } If anything blocks the timeline, I'll flag it right away.\n\n${signOff}`;
        break;
      case "Finance":
        suggestedReply = `Hi ${firstName},\n\nThanks for flagging this. I've noted the details and will review them carefully. ${
          deadline ? `I'll get back to you ${deadline} with confirmation.` : "I'll confirm as soon as the review is complete."
        } Let me know if you need anything else from my side.\n\n${signOff}`;
        break;
      case "Support":
        suggestedReply = `Hi ${firstName},\n\nThanks for the update and for the clear postmortem. We'll review the recommendations on our side and reach out if we have follow-up questions.\n\nAppreciate the quick resolution.\n\n${signOff}`;
        break;
      case "Personal":
        suggestedReply = `Hi ${firstName},\n\nGreat to hear from you! I'd love to catch up and meet your new colleague. ${
          deadline ? "Let's find a time that works — I'll confirm shortly." : "Tuesday or Wednesday afternoon could work for me. I'll confirm which day shortly."
        }\n\nTalk soon,\n${userName}`;
        break;
      default:
        suggestedReply = `Hi ${firstName},\n\nThanks for the note. I've reviewed it and will follow up with any questions.\n\n${signOff}`;
    }
  }

  return {
    summary,
    keyPoints: top.map((item) => shorten(cleanSentence(item.sentence), 140)),
    actionItems,
    suggestedReply,
    replyNeeded,
  };
}
