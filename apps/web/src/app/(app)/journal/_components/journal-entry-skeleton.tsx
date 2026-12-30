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
        {/* The weekday and the date, as tall as in `JournalEntryHeader`. */}
        <div data-editor-heading className="journal-day-heading">
          <div className="min-w-0 flex-1">
            <div className="flex h-[1lh] items-center text-[11px] leading-[1.45]">
              <Skeleton className="h-[0.8em] w-20" />
            </div>
            <div className="journl-editor-title flex h-[1lh] items-center">
              <Skeleton className="h-[0.8em] w-56 max-w-full" />
            </div>
          </div>
        </div>
      </DocumentEditorSkeleton>
    </div>
  );
}
