import { Skeleton } from "@acme/ui/skeleton";
import { DocumentEditorSkeleton } from "~/components/editor/document-editor-skeleton";

export function PageSkeleton() {
  return (
    <div className="flex flex-1 flex-col pb-52">
      <DocumentEditorSkeleton>
        <div
          data-editor-heading
          className="journl-editor-title flex h-[calc(1lh+1rem)] items-center"
        >
          <Skeleton className="h-[0.8em] w-60 max-w-full" />
        </div>
      </DocumentEditorSkeleton>
    </div>
  );
}
