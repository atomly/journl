import { cn } from "@acme/ui/utils";
import type { ComponentProps } from "react";

/** Goes between the parts of the header line. */
export function CrumbSeparator({
  className,
  ...props
}: ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="crumb-separator"
      className={cn("shrink-0 text-muted-foreground/60", className)}
      {...props}
    >
      /
    </span>
  );
}
