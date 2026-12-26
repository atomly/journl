"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { SaveIndicator } from "./save-indicator";
import { describeProblem, SaveNotice } from "./save-notice";
import { type SaveProblem, useSaveState } from "./use-save-state";

const LABELS = {
  "nothing yet": "Autosave on",
  saved: "Saved",
  saving: "Saving…",
};

/**
 * The one place that shows whether writing is saved, for the whole app.
 *
 * Problems show here and not next to the document, so nothing moves or covers
 * the text, and a problem that affects every document shows once.
 */
export function SaveStatus() {
  const { problem, state } = useSaveState();
  const pathname = usePathname();
  /** The problem whose dialog the user closed without resolving it. */
  const [minimized, setMinimized] = useState<string>();
  // Solved. If the same thing happens again, its dialog opens again.
  if (!problem && minimized) setMinimized(undefined);
  return (
    <SaveIndicator
      label={problem ? describeProblem(problem).title : LABELS[state]}
      saving={state === "saving"}
    >
      {problem && (
        <SaveNotice
          problem={problem}
          documentHref={placeOfEdits(problem, pathname)}
          minimized={minimized === keyOf(problem)}
          onMinimize={(minimized) =>
            setMinimized(minimized ? keyOf(problem) : undefined)
          }
          onReload={() => window.location.reload()}
        />
      )}
    </SaveIndicator>
  );
}

const keyOf = ({ documentId, kind }: SaveProblem) => `${documentId} ${kind}`;

/** Where the unsaved edits are, if that is somewhere else. */
function placeOfEdits(problem: SaveProblem, pathname: string) {
  const { href, kind, unsaved } = problem;
  // Nobody can type in an entry that can't be shown.
  if (kind === "unreadable" || !unsaved) return;
  return href?.split("?")[0] === pathname ? undefined : href;
}
