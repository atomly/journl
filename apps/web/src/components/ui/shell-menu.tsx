"use client";

import { Dialog, DialogContent, DialogTitle } from "@acme/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@acme/ui/popover";
import { cn } from "@acme/ui/utils";
import {
  type ComponentProps,
  createContext,
  type ReactElement,
  type ReactNode,
  type RefObject,
  use,
  useRef,
} from "react";
import { useIsMobile } from "./use-shell-viewport";

type ShellMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

/** The button of the menu. */
const MenuButton = createContext<RefObject<HTMLButtonElement | null> | null>(
  null,
);

/**
 * A menu in the header: a popover, or a dialog where a phone has no room.
 *
 * Both are always there, and only one of them opens. The server doesn't know
 * the width, and its button has to stay when the page finds out. A press on a
 * button that is replaced is lost.
 */
export function ShellMenu({ open, onOpenChange, children }: ShellMenuProps) {
  const phone = useIsMobile();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <MenuButton value={button}>
      <Popover onOpenChange={onOpenChange} open={open && !phone}>
        <Dialog onOpenChange={onOpenChange} open={open && phone}>
          {children}
        </Dialog>
      </Popover>
    </MenuButton>
  );
}

export function ShellMenuTrigger(props: {
  "aria-label": string;
  render: ReactElement;
  children?: ReactNode;
}) {
  return <PopoverTrigger ref={use(MenuButton)} {...props} />;
}

export function ShellMenuContent({
  className,
  ...props
}: Pick<ComponentProps<"div">, "children" | "className">) {
  const shared = cn("flex flex-col gap-0 overflow-hidden p-0", className);
  const button = use(MenuButton);
  const dialog = useRef<HTMLDivElement>(null);
  return useIsMobile() ? (
    <DialogContent
      ref={dialog}
      data-shell-menu
      // The dialog has no button of its own, and Safari doesn't focus one that
      // is tapped. What the menu opened can have the focus already.
      finalFocus={() => {
        const now = document.activeElement;
        const free = now === document.body || dialog.current?.contains(now);
        return free ? button?.current : false;
      }}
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
