import { Skeleton } from "@acme/ui/skeleton";

export function AppSidebarUserSkeleton() {
  return (
    <div
      aria-hidden
      className="grid pointer-coarse:size-11 size-8 shrink-0 place-items-center"
    >
      <Skeleton className="size-7 rounded-full max-[701px]:size-[34px]" />
    </div>
  );
}
