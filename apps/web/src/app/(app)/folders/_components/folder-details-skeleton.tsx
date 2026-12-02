import { Skeleton } from "@acme/ui/skeleton";

export function FolderDetailsSkeleton() {
  return (
    <div
      data-workspace-section
      className="flex min-h-full flex-col gap-8 pt-8 pb-20"
      aria-hidden="true"
    >
      <section className="space-y-2">
        <div className="flex h-8 items-center justify-between">
          <Skeleton className="h-4 w-10" />
          <Skeleton className="size-8" />
        </div>
        <div className="flex h-11 items-center rounded-lg border px-2.5">
          <Skeleton className="h-5 w-40 max-w-full" />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex h-6 items-center">
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="flex h-5 items-center">
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
          </div>
          <Skeleton className="size-8 shrink-0" />
        </div>
        <div className="rounded-3xl border p-2">
          <div className="py-1">
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        </div>
      </section>
    </div>
  );
}
