import { Skeleton } from "@acme/ui/skeleton";

/** Most months touch five weeks. */
const DAYS = Array.from({ length: 5 * 7 }, (_, day) => day);

/** A month before the browser knows today's date, as large as the real one. */
export function JournalMonthSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex h-9 items-center px-1.5">
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="mt-[30px] grid auto-rows-[36px] grid-cols-7 place-items-center">
        {DAYS.map((day) => (
          <Skeleton key={day} className="size-4 rounded-sm" />
        ))}
      </div>
    </div>
  );
}
