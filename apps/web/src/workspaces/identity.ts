import { z } from "zod/v4";

export const workspaceIcons = [
  "House",
  "BriefcaseBusiness",
  "Sprout",
  "Mountain",
  "Camera",
  "BookOpen",
  "Coffee",
  "Music",
  "Heart",
  "Star",
  "Globe",
  "Sparkles",
] as const;

export const workspaceIcon = z.enum(workspaceIcons);
const graphemes = new Intl.Segmenter();
export const workspaceEmoji = z
  .emoji()
  .max(48)
  .refine(
    (value) => Array.from(graphemes.segment(value)).length === 1,
    "Use one emoji.",
  );

export const workspaceIdentity = z.object({
  icon: z.union([workspaceIcon, workspaceEmoji]),
  name: z.string().trim().min(1).max(40),
});

/** Suggestions only: a workspace accepts any single emoji. */
export const workspaceEmojiChoices = [
  "🪐",
  "🧳",
  "💻",
  "🤓",
  "📓",
  "🎨",
  "🌿",
  "🍳",
  "🚲",
  "🎧",
  "🏡",
  "✨",
] as const;

/** A new workspace starts with an icon that the others don't have. */
export function unusedWorkspaceIcon(used: readonly string[]) {
  return workspaceIcons.find((icon) => !used.includes(icon)) ?? "House";
}
