import { hasEdit, markEdit, snapshotOf } from "../engine/check-write";
import { diffCollaborationSnapshots } from "../engine/collaboration";
import type { DocumentDefinition } from "../spec/types";
import {
  DocumentError,
  type DocumentTransport,
  decodeBytes,
  encodeBytes,
} from "./document-transport";
import { mergeWrite } from "./merge-write";
import { join } from "./replay";

/** An edit, and what its tab had when it was made. */
export type MadeEdit = {
  /** The saved copy that it was made on. */
  base: Uint8Array;
  /**
   * Edits of the same tab between that copy and this one. They are saved, unless
   * they were refused and discarded.
   */
  resumes?: Uint8Array;
  /** The edit alone. It has to add something, see `markEdit`. */
  update: Uint8Array;
};

/**
 * Save one edit, whatever others saved since it was made.
 *
 * The server joins edits, and never decides between them. If somebody changed
 * the same thing, it stores nothing and sends what is missing here. Only this
 * side knows what the note was like before the edit. So it repeats the edit on
 * the new note, and sends that. This always starts from what was typed, never
 * from an earlier repetition, so letters keep their place however often it is
 * needed.
 *
 * @param options.saved - The newest saved copy that this tab knows.
 * @returns The saved copy with the edit in it. `isExact` says that it is the
 *   copy from before with this edit, and nothing else.
 * @throws A `DocumentError` if it can't be saved.
 */
export async function saveEdit({
  commit,
  definition,
  documentId,
  edit,
  saved: latestKnown,
}: {
  commit: DocumentTransport["commit"];
  definition: DocumentDefinition;
  documentId: string;
  edit: MadeEdit;
  saved: Uint8Array;
}) {
  const { base, resumes } = edit;
  let known = join(resumes, base);
  let { update } = edit;
  if (resumes && !hasEdit(latestKnown, resumes)) {
    known = latestKnown;
    update = diffCollaborationSnapshots(known, repeat(definition, edit, known));
  }
  /** Since when the edit is repeated. */
  let repeatedAt: number | undefined;
  for (;;) {
    const { latest, saved } = await commit({
      documentId,
      known: encodeBytes(snapshotOf(known)),
      update: encodeBytes(update),
    });
    const { revision } = latest;
    const isExact = saved && !latest.update && repeatedAt === undefined;
    if (saved) known = join(known, update);
    if (latest.update) known = join(known, decodeBytes(latest.update));
    // Another tab can have restored the same edit, and saved it.
    if (saved || hasEdit(known, edit.update))
      return { isExact, revision, state: known };
    // Nobody saved in between, so the same answer would come again.
    if (repeatedAt === revision) throw new DocumentError("refused");
    repeatedAt = revision;
    update = diffCollaborationSnapshots(known, repeat(definition, edit, known));
  }
}

function repeat(
  definition: DocumentDefinition,
  { base, resumes, update }: MadeEdit,
  state: Uint8Array,
) {
  try {
    const merged = mergeWrite({
      ancestor: base,
      definition,
      resumes,
      state,
      update: join(resumes, update),
    });
    return merged.state;
  } catch (cause) {
    throw new DocumentError("refused", { cause });
  }
}

/** Read an edit that a closed tab left. */
export function readEdit({
  snapshot,
  write,
}: {
  snapshot: { state: string };
  write: { resumes?: string; update: string };
}): MadeEdit {
  const base = decodeBytes(snapshot.state);
  const resumes = write.resumes ? decodeBytes(write.resumes) : undefined;
  const update = diffCollaborationSnapshots(
    join(resumes, base),
    decodeBytes(write.update),
  );
  return { base, resumes, update: markEdit(update) };
}
