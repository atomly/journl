"use client";

import { useEffect, useRef, useState } from "react";
import {
  type CollaborativeDocumentOptions,
  createCollaborativeDocument,
} from "../collaboration/collaborative-document";
import { liveOf } from "../collaboration/live-document";
import { AdapterReadError } from "../serialization/tiptap";
import type { DocumentDefinition } from "../spec/types";

/**
 * Edit one saved document, and follow it while the component is mounted.
 *
 * Pass the snapshot that came with the rest of the page. The document can be
 * edited at once. A newer snapshot is taken over, and an older one is ignored.
 * After unmounting, edits that were already made are still sent.
 *
 * Show it with `useCollaborativeEditor`. That also reports a damaged snapshot.
 */
export function useCollaborativeDocument<const D extends DocumentDefinition>(
  options: CollaborativeDocumentOptions<D>,
) {
  const { snapshot, storage } = options;
  const { documentId } = snapshot;
  const latest = useRef(options);
  const open = (from: CollaborativeDocumentOptions<D>) => ({
    document: createCollaborativeDocument(from),
    storage: from.storage,
  });
  const [opened, setOpened] = useState(() => open(options));
  let { document } = opened;
  if (document.id !== documentId || opened.storage !== storage) {
    const next = open(options);
    ({ document } = next);
    setOpened(next);
  }

  useEffect(() => {
    latest.current = options;
  });

  useEffect(
    () =>
      whenReadable(() => {
        const stop = document.sync();
        const stopListening = liveOf(document).onDiscard(() =>
          setOpened(open(latest.current)),
        );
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
