"use client";

import { usePathname } from "next/navigation";
import { useOnline } from "~/hooks/use-online";
import {
  saveProblem,
  useEditorWrites,
  useWriteStatuses,
} from "./editor-writes";
import { SaveIndicator } from "./save-indicator";
import { describeProblem, SaveNotice } from "./save-notice";

/**
 * The one place that shows whether writing is saved, for the whole app.
 *
 * Problems show here and not next to the document, so nothing moves or covers
 * the text, and a problem that affects every document shows once.
 */
export function SaveStatus() {
  const store = useEditorWrites();
  const writes = useWriteStatuses();
  const problem = saveProblem(writes, useOnline());
  const pathname = usePathname();
  const unsaved = problem?.write?.busy ? problem.write.href : undefined;
  const saving = writes.some((entry) => entry.busy);
  const label = problem
    ? describeProblem(problem).title
    : saving
      ? "Saving…"
      : writes.length
        ? "Saved"
        : "Autosave on";
  return (
    <SaveIndicator label={label} saving={saving}>
      {problem && (
        <SaveNotice
          problem={problem}
          documentHref={unsaved === pathname ? undefined : unsaved}
          minimized={store?.isMinimized(problem.write)}
          onMinimize={(minimized) =>
            problem.write && store?.minimize(problem.write, minimized)
          }
          onReload={() => window.location.reload()}
        />
      )}
    </SaveIndicator>
  );
}
