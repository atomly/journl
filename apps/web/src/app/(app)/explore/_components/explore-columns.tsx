import { cn } from "@acme/ui/utils";
import type { ReactNode } from "react";

/**
 * A map of Explore, with the preview of what is selected beside it. The room
 * that is left decides, and not the window: the preview goes below the map when
 * the sidebar and the chat leave too little for both. A phone shows the preview
 * in a sheet instead.
 */
export function ExploreColumns({
  children,
  className,
  map,
  preview,
  previewClassName,
  previewLabel,
}: {
  /** What follows the map, such as the list of its notes. */
  children?: ReactNode;
  className?: string;
  map: ReactNode;
  preview: ReactNode;
  previewClassName?: string;
  previewLabel?: string;
}) {
  return (
    <div className="@container min-w-0">
      <div
        className={cn(
          "grid min-w-0 @2xl:grid-cols-[minmax(0,1fr)_20rem] @2xl:grid-rows-[auto_1fr] gap-5",
          className,
        )}
      >
        <div className="min-w-0">{map}</div>
        <aside
          aria-label={previewLabel}
          className={cn(
            "@2xl:sticky @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 hidden min-w-0 @2xl:self-start @2xl:overflow-auto rounded-2xl border md:block",
            previewClassName,
          )}
        >
          {preview}
        </aside>
        {children && <div className="min-w-0 space-y-5">{children}</div>}
      </div>
    </div>
  );
}
