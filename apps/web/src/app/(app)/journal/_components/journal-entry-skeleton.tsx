import { Skeleton } from "@acme/ui/skeleton";
import { DocumentEditorSkeleton } from "~/components/editor/document-editor-skeleton";

type JournalEntrySkeletonProps = Omit<
  React.ComponentProps<"div">,
  "children"
> & {
  hasContent?: boolean;
};

export function JournalEntrySkeleton({
  hasContent = true,
  ...rest
}: JournalEntrySkeletonProps) {
  return (
    <div {...rest}>
      <DocumentEditorSkeleton hasContent={hasContent}>
        <div
          data-editor-heading
          className="flex h-10 pointer-coarse:min-h-11 items-center lg:h-12"
        >
          <Skeleton className="h-[0.8em] w-40 max-w-full text-3xl md:text-4xl lg:text-5xl" />
        </div>
      </DocumentEditorSkeleton>
    </div>
  );
}
