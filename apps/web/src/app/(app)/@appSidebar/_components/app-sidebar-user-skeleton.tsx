import { Skeleton } from "@acme/ui/skeleton";

export function AppSidebarUserSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-13 items-center gap-2 px-2 group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
    >
      <Skeleton className="size-6 shrink-0 rounded-full" />
      <div className="grid min-w-0 flex-1 gap-1 group-data-[collapsible=icon]:hidden">
        <Skeleton className="h-4 w-24 max-w-full" />
        <Skeleton className="h-3 w-16 max-w-full" />
      </div>
    </div>
  );
}
