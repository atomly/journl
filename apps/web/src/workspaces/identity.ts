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
/** What to call each icon, for people who can't see it. */
export const workspaceIconLabels: Record<
  z.infer<typeof workspaceIcon>,
  string
> = {
  BookOpen: "Open book",
  BriefcaseBusiness: "Briefcase",
  Camera: "Camera",
  Coffee: "Coffee cup",
  Globe: "Globe",
  Heart: "Heart",
  House: "House",
  Mountain: "Mountain",
  Music: "Music note",
  Sparkles: "Sparkles",
  Sprout: "Sprout",
  Star: "Star",
};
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
export type WorkspaceIdentity = z.infer<typeof workspaceIdentity>;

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
