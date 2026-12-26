import { DocumentProblem } from "~/components/editor/document-problem";

/** Shown instead of the editor when the saved writing of a day is damaged. */
export function UnreadableEntry({ children }: { children?: React.ReactNode }) {
  return (
    <div data-journal-content-unavailable>
      {children}
      <DocumentProblem
        title="This entry can’t be shown."
        description="Its saved writing is damaged. It has not been changed, and your other entries still work."
      />
    </div>
  );
}
