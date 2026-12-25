"use client";

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@acme/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@acme/ui/popover";
import { cn } from "@acme/ui/utils";
import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useRef,
} from "react";
import { useIsMobile } from "~/components/ui/use-shell-viewport";

/** A small panel beside something, or a sheet at the bottom of a phone. */
export function ResponsivePanel({
  children,
  className,
  finalFocus,
  initialFocus,
  onOpenChange,
  open,
  title,
  trigger,
  ...position
}: Pick<
  ComponentProps<typeof PopoverContent>,
  | "align"
  | "alignOffset"
  | "anchor"
  | "collisionAvoidance"
  | "side"
  | "sideOffset"
> & {
  children: ReactNode;
  /** For the small panel. A sheet always has the width of the phone. */
  className?: string;
  finalFocus?: ComponentProps<typeof PopoverContent>["finalFocus"];
  /** A sheet ignores it, so the keyboard doesn't cover half of it. */
  initialFocus?: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** Read out loud, not shown. */
  title: string;
  /** The button that opens it. Use `anchor` when something else does. */
  trigger?: ReactElement;
}) {
  const phone = useIsMobile();
  const sheet = useRef<HTMLDivElement>(null);
  if (phone)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        {trigger && <DialogTrigger render={trigger} />}
        <DialogContent
          ref={sheet}
          data-shell-menu
          // It can open from another dialog, such as the sidebar.
          dimNested
          className="flex translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0"
          finalFocus={finalFocus}
          initialFocus={sheet}
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          {children}
        </DialogContent>
      </Dialog>
    );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {trigger && <PopoverTrigger render={trigger} />}
      <PopoverContent
        {...position}
        className={cn(
          "flex max-h-[min(--spacing(108),var(--available-height))] flex-col gap-0 overflow-hidden p-0",
          className,
        )}
        collisionPadding={12}
        finalFocus={finalFocus}
        initialFocus={initialFocus}
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        {children}
      </PopoverContent>
    </Popover>
  );
}
