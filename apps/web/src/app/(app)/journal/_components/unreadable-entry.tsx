import { useDocumentReadError } from "~/components/editor/editor-writes";

type UnreadableEntryProps = {
  /** Names the entry in the header, away from the entry itself. */
  date: string;
  children?: React.ReactNode;
};

/**
 * Shown instead of the editor when the saved writing of a date is damaged. The
 * header says so. It does not interrupt, because the other entries still work.
 */
export function UnreadableEntry({ date, children }: UnreadableEntryProps) {
  useDocumentReadError(
    `The writing of ${date} can’t be shown. It has not been changed, and your other entries still work.`,
    "unreadable",
  );
  return <div data-journal-content-unavailable>{children}</div>;
}
