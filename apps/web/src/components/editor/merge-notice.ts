import { toast } from "@acme/ui/toast";
import type { MergeOutcome } from "~/documents/merge-blocks";

const count = (ids: readonly string[]) =>
  ids.length === 1 ? "1 block" : `${ids.length} blocks`;

/**
 * Say what happened to an edit that overlapped with someone else's.
 *
 * Typing is not interrupted. Ignoring the message leaves the document as it is.
 *
 * @param sourceId - A newer message about the same document replaces this one.
 * @param remove - Removes the kept blocks after all.
 */
export function showMergeNotice(
  sourceId: string,
  { copied, kept }: MergeOutcome,
  remove: (ids: readonly string[]) => Promise<void>,
) {
  if (kept.length) {
    const id = `kept:${sourceId}`;
    toast.add({
      actionProps: {
        children: "Remove anyway",
        onClick() {
          toast.close(id);
          void remove(kept).catch(() =>
            toast.add({
              title: "Could not remove it. Please try again.",
              type: "error",
            }),
          );
        },
      },
      id,
      timeout: 10_000,
      title: `Kept ${count(kept)} because someone was editing.`,
    });
  }
  if (copied.length)
    toast.add({
      id: `copied:${sourceId}`,
      timeout: 10_000,
      title:
        "Someone else changed the same text. Your version is below theirs.",
    });
}
