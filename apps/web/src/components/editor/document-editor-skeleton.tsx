import { Skeleton } from "@acme/ui/skeleton";
import type { ReactNode } from "react";
import "./document-editor.css";

export function DocumentEditorSkeletonToolbar() {
  return (
    <Skeleton
      aria-hidden="true"
      data-editor-skeleton-toolbar=""
      className="h-[54px] md:hidden"
    />
  );
}

export function DocumentEditorSkeletonBody({
  hasContent = true,
}: {
  hasContent?: boolean;
}) {
  return (
    <div aria-hidden="true" data-editor-skeleton-body="" className="min-h-32">
      {hasContent ? (
        <>
          <div className="flex h-[30px] items-center">
            <Skeleton className="h-4 w-11/12" />
          </div>
          <div className="flex h-[30px] items-center">
            <Skeleton className="h-4 w-4/5" />
          </div>
          <div className="flex h-[30px] items-center">
            <Skeleton className="h-4 w-3/5" />
          </div>
        </>
      ) : (
        <div className="flex h-[30px] items-center">
          <Skeleton className="h-4 w-32" />
        </div>
      )}
    </div>
  );
}

export function DocumentEditorSkeleton({
  children,
  hasContent,
}: {
  children: ReactNode;
  hasContent?: boolean;
}) {
  return (
    <div aria-hidden="true">
      <DocumentEditorSkeletonToolbar />
      {children}
      <DocumentEditorSkeletonBody hasContent={hasContent} />
    </div>
  );
}
