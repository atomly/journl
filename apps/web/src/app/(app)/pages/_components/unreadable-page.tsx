import { DocumentProblem } from "~/components/editor/document-problem";
import { pageName } from "~/lib/page-and-folder-names";

/** Shown instead of the editor when the saved writing of a page is damaged. */
export function UnreadablePage({ title }: { title: string }) {
  return (
    <section>
      <h1 className="journl-editor-title" data-editor-heading>
        {pageName(title)}
      </h1>
      <DocumentProblem
        title="This page can’t be shown."
        description="Its saved writing is damaged. It has not been changed, and your other notes still work."
      />
    </section>
  );
}
