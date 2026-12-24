"use client";

import { CloudCheckIcon, LoaderCircleIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useOnline } from "~/hooks/use-online";
import {
  saveProblem,
  useEditorWrites,
  useWriteStatuses,
} from "./editor-writes";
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
  const status = problem
    ? describeProblem(problem).title
    : saving
      ? "Saving…"
      : writes.length
        ? "Saved"
        : "Autosave on";
  const Icon = saving ? LoaderCircleIcon : CloudCheckIcon;
  return (
    <div
      data-save-status
      className="inline-flex pointer-coarse:size-11 size-8 shrink-0 items-center justify-center"
      title={problem ? undefined : status}
    >
      <span role="status" aria-atomic="true" className="sr-only">
        {status}
      </span>
      {problem ? (
        <SaveNotice
          problem={problem}
          documentHref={unsaved === pathname ? undefined : unsaved}
          minimized={store?.isMinimized(problem.write)}
          onMinimize={(minimized) =>
            problem.write && store?.minimize(problem.write, minimized)
          }
          onReload={() => window.location.reload()}
        />
      ) : (
        <Icon
          aria-hidden="true"
          className={
            saving
              ? "size-4 animate-spin text-muted-foreground motion-reduce:animate-none"
              : "size-4 text-muted-foreground"
          }
        />
      )}
    </div>
  );
}
