import { Button } from "@acme/ui/button";
import { Skeleton } from "@acme/ui/skeleton";
import { cn } from "@acme/ui/utils";
import { ChevronDown, XIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { ResponsivePanel } from "~/components/responsive-panel";

/** The last part of the header line: what is open now. */
export function CurrentCrumb({ children }: { children: ReactNode }) {
  return <span className="min-w-0 truncate font-medium">{children}</span>;
}

/** Stands in the line for a name that is still loading. */
export function CrumbSkeleton({ className }: { className?: string }) {
  return (
    <Skeleton
      aria-hidden
      className={cn("h-3.5 w-28 shrink max-[701px]:w-20", className)}
    />
  );
}

/** The same place in the line, for `RouteMenu` to open from. */
export function crumbTrigger(text: string) {
  return (
    <Button
      variant="ghost"
      className="h-8 min-w-0 shrink gap-1.5 rounded-lg px-1.5 text-[13px] max-[701px]:h-11"
    >
      <span className="truncate">{text}</span>
      <ChevronDown className="size-3.5 text-muted-foreground" />
    </Button>
  );
}

/** A titled menu that opens from the header line. */
export function RouteMenu({
  open,
  onOpenChange,
  label,
  title,
  trigger,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names the trigger. */
  label: string;
  title: string;
  trigger: ReactElement;
  children: ReactNode;
}) {
  return (
    <ResponsivePanel
      align="start"
      className="journl-route-panel max-h-[min(65dvh,var(--available-height,65dvh))]"
      onOpenChange={onOpenChange}
      open={open}
      title={title}
      trigger={trigger}
      triggerLabel={label}
    >
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-3 border-b py-1 pr-3 pl-4 max-[701px]:py-0 max-[701px]:pr-1.5">
        <span aria-hidden className="font-semibold text-sm">
          {title}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close route menu"
          className="rounded-xs min-[701px]:size-8 [&>svg]:size-5"
          onClick={() => onOpenChange(false)}
        >
          <XIcon />
        </Button>
      </div>
      <div className="journl-route-menu flex min-h-0 flex-col gap-0.5 overflow-auto p-1.5 min-[701px]:[&>button]:min-h-11">
        {children}
      </div>
    </ResponsivePanel>
  );
}
