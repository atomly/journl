"use client";

import { Dialog, DialogContent, DialogTitle } from "@acme/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@acme/ui/popover";
import { cn } from "@acme/ui/utils";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { useIsMobile } from "./use-shell-viewport";

type ShellMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

/**
 * A menu in the header: a popover, or a dialog where a phone has no room.
 *
 * Both are always there, and only one of them opens. The server doesn't know
 * the width, and its button has to stay when the page finds out. A press on a
 * button that is replaced is lost.
 */
export function ShellMenu({ open, onOpenChange, children }: ShellMenuProps) {
  const phone = useIsMobile();
  return (
    <Popover onOpenChange={onOpenChange} open={open && !phone}>
      <Dialog onOpenChange={onOpenChange} open={open && phone}>
        {children}
      </Dialog>
    </Popover>
  );
}

export function ShellMenuTrigger(props: {
  "aria-label": string;
  render: ReactElement;
  children?: ReactNode;
}) {
  return <PopoverTrigger {...props} />;
}

export function ShellMenuContent({
  className,
  ...props
}: Pick<ComponentProps<"div">, "children" | "className">) {
  const shared = cn("flex flex-col gap-0 overflow-hidden p-0", className);
  return useIsMobile() ? (
    <DialogContent
      data-shell-menu
      className={cn("translate-x-0 translate-y-0", shared)}
      showCloseButton={false}
      {...props}
    />
  ) : (
    <PopoverContent align="start" className={shared} {...props} />
  );
}

export function ShellMenuTitle(
  props: Pick<ComponentProps<"h2">, "children" | "className">,
) {
  return useIsMobile() ? (
    <DialogTitle {...props} />
  ) : (
    <PopoverTitle {...props} />
  );
}
