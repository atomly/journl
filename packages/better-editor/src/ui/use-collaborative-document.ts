"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { OpenDocuments } from "../collaboration/account-documents";
import type { DocumentSnapshot } from "../collaboration/document-transport";
import { liveOf } from "../collaboration/live-document";
import { AdapterReadError } from "../serialization/tiptap";
import type { DocumentDefinition } from "../spec/types";

/** One object for one document, until its edits are discarded. */
export function useCollaborativeDocument<const D extends DocumentDefinition>(
  documents: Pick<OpenDocuments<D>, "open">,
  snapshot: DocumentSnapshot,
) {
  const open = () => ({ document: documents.open(snapshot), documents });
  const [opened, setOpened] = useState(open);
  let { document } = opened;
  if (document.id !== snapshot.documentId || opened.documents !== documents) {
    const next = open();
    ({ document } = next);
    setOpened(next);
  }

  const reopen = useEffectEvent(() => setOpened(open()));

  useEffect(
    () =>
      whenReadable(() => {
        const stop = document.sync();
        const stopListening = liveOf(document).onDiscard(() => reopen());
        return () => {
          stop();
          stopListening();
        };
      }),
    [document],
  );

  useEffect(
    () => whenReadable(() => liveOf(document).offer(snapshot)),
    [document, snapshot],
  );

  return document;
}

/** The view of a damaged document reports the error. Do not crash the page. */
function whenReadable<T>(run: () => T) {
  try {
    return run();
  } catch (cause) {
    if (!(cause instanceof AdapterReadError)) throw cause;
  }
}
