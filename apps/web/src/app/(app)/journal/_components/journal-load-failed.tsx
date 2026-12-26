import { Button } from "@acme/ui/button";
import { DocumentProblem } from "~/components/editor/document-problem";

type JournalLoadFailedProps = {
  /** What is missing, at the start of a sentence. */
  part: "The journal" | "Newer entries" | "Older entries";
  loading: boolean;
  onRetry(): void;
};

/** Shown where the journal, or more of it, did not load. */
export function JournalLoadFailed({
  part,
  loading,
  onRetry,
}: JournalLoadFailedProps) {
  return (
    <DocumentProblem
      title={`${part} couldn’t be loaded.`}
      description="Your writing is safe. Check your connection and try again."
    >
      <Button disabled={loading} onClick={onRetry}>
        {loading ? "Retrying…" : "Try again"}
      </Button>
    </DocumentProblem>
  );
}
