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
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { useIsMobile, useShellReady } from "./use-shell-viewport";

type ShellMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

/** A menu in the header: a popover, or a dialog where a phone has no room. */
export function ShellMenu(props: ShellMenuProps) {
  return useIsMobile() ? <Dialog {...props} /> : <Popover {...props} />;
}

export function ShellMenuTrigger(props: {
  "aria-label": string;
  render: ReactElement;
  children?: ReactNode;
}) {
  const Trigger = useIsMobile() ? DialogTrigger : PopoverTrigger;
  return <Trigger {...props} disabled={!useShellReady()} />;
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
