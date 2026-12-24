import { z } from "zod";
import type { JournlAgentContext } from "./mastra/agents/journl-agent-context";

export const zWorkspaceSelection = z.strictObject({
  activeId: z.string(),
  readFrom: z.union([z.literal("all"), z.array(z.string().min(1))]),
});
export type WorkspaceSelection = z.infer<typeof zWorkspaceSelection>;

type Workspace = { id: string; name: string };
export type WorkspaceScope = {
  active: Workspace | undefined;
  sources: Workspace[];
  unrestricted: boolean;
};

export function includesActiveWorkspace(selection: WorkspaceSelection) {
  return (
    !!selection.activeId &&
    (selection.readFrom === "all" ||
      selection.readFrom.includes(selection.activeId))
  );
}

/** Resolve names and IDs exclusively from the owner's current memberships. */
export function resolveWorkspaceScope(
  owned: Workspace[],
  selection: WorkspaceSelection,
): WorkspaceScope | undefined {
  const personal = owned.map(({ id, name }) => ({ id, name }));
  const active = personal.find(({ id }) => id === selection.activeId);
  if (!active && selection.activeId) return;
  const selected =
    selection.readFrom === "all" ? null : new Set(selection.readFrom);
  const sources = personal.filter(({ id }) => !selected || selected.has(id));
  if (selected && selected.size !== sources.length) return;
  return { active, sources, unrestricted: !selected };
}

/** Omit active document metadata and unsaved selections on both sides of the wire. */
export function editorContext(
  context: Omit<JournlAgentContext, "user">,
  allowed: boolean,
): Omit<JournlAgentContext, "user"> {
  if (allowed) return context;
  return {
    activeEditors: [],
    currentDate: context.currentDate,
    highlightedText: [],
    reasoning: context.reasoning,
    view: { name: "other" },
  };
}
