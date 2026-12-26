import { z } from "zod";

/** What the Send feedback page asks first (Aditya, 2026-12-26). */
export const FeedbackKind = z.enum(["positive", "improve"]);
export type FeedbackKind = z.infer<typeof FeedbackKind>;

export const FEEDBACK_MAX = 5000;

export const FeedbackInput = z.object({
  kind: FeedbackKind,
  message: z.string().trim().min(1, "Write your message first").max(FEEDBACK_MAX),
  /** Left out when they don't want an answer. */
  replyTo: z.string().trim().email("Enter a valid email").max(254).optional(),
  /** The screen they came from, as a path in the app. */
  from: z.string().regex(/^\/[\w\-./]*$/).max(300).optional(),
});
export type FeedbackInput = z.infer<typeof FeedbackInput>;
