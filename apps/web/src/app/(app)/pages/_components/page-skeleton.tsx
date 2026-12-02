import { Skeleton } from "@acme/ui/skeleton";
import { DocumentEditorSkeleton } from "~/components/editor/document-editor-skeleton";

export function PageSkeleton() {
  return (
    <div className="flex flex-1 flex-col pb-52">
      <DocumentEditorSkeleton>
        <div
          data-editor-heading
          className="flex h-13 items-center md:h-14 lg:h-16"
        >
          <Skeleton className="h-[0.8em] w-60 max-w-full text-3xl md:text-4xl lg:text-5xl" />
        </div>
      </DocumentEditorSkeleton>
    </div>
  );
}
