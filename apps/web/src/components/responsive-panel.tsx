"use client";

import { Drawer, DrawerContent, DrawerTitle } from "@acme/ui/drawer";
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

/**
 * A small panel beside something, or a drawer at the bottom of a phone.
 *
 * Both are always there, and only one of them opens. The server doesn't know
 * the width, and its button has to stay when the page finds out. A press on a
 * button that is replaced is lost.
 */
export function ResponsivePanel({
  children,
  className,
  finalFocus,
  initialFocus,
  onOpenChange,
  open,
  title,
  trigger,
  triggerLabel,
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
  /** For the small panel. A drawer always has the width of the phone. */
  className?: string;
  finalFocus?: ComponentProps<typeof PopoverContent>["finalFocus"];
  /** A drawer ignores it, so the keyboard doesn't cover half of it. */
  initialFocus?: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** Read out loud, not shown. */
  title: string;
  /** The button that opens it. Use `anchor` when something else does. */
  trigger?: ReactElement;
  /** Names the button, if it doesn't do that itself. */
  triggerLabel?: string;
}) {
  const phone = useIsMobile();
  const button = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  return (
    <>
      <Popover onOpenChange={onOpenChange} open={open && !phone}>
        {trigger && (
          <PopoverTrigger
            ref={button}
            aria-label={triggerLabel}
            render={trigger}
          />
        )}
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
      <Drawer onOpenChange={onOpenChange} open={open && phone}>
        <DrawerContent
          ref={drawer}
          // It can open from another dialog, such as the sidebar.
          dimNested
          className="journl-phone-panel max-h-[65dvh] shadow-lg ring-1 ring-popover-edge [--bleed:0px] [--drawer-inset:12px] data-[swipe-direction=down]:rounded-3xl data-[swipe-direction=down]:border-t-0"
          // The drawer has no button of its own, and Safari doesn't focus one
          // that is tapped. What the panel opened can have the focus already.
          finalFocus={
            finalFocus ??
            (trigger &&
              (() => {
                const now = document.activeElement;
                const free =
                  now === document.body || drawer.current?.contains(now);
                return free ? button.current : false;
              }))
          }
          initialFocus={drawer}
        >
          <DrawerTitle className="sr-only">{title}</DrawerTitle>
          {children}
        </DrawerContent>
      </Drawer>
    </>
  );
}
