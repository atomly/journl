import { z } from "zod/v4";
import { isIconName, workspaceIcons } from "./icon-names";

const graphemes = new Intl.Segmenter();
const workspaceEmoji = z
  .emoji()
  .max(48)
  .refine(
    (value) => Array.from(graphemes.segment(value)).length === 1,
    "Use one emoji.",
  );

export const workspaceIdentity = z.object({
  icon: z.union([z.string().refine(isIconName), workspaceEmoji]),
  name: z.string().trim().min(1).max(40),
});
export type WorkspaceIdentity = z.infer<typeof workspaceIdentity>;

/** A new workspace starts with an icon that the others don't have. */
export function unusedWorkspaceIcon(used: readonly string[]) {
  return workspaceIcons.find(([icon]) => !used.includes(icon))?.[0] ?? "House";
}
