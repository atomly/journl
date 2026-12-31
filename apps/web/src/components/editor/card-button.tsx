import { Button } from "@acme/ui/button";
import type { ComponentProps } from "react";

/** The round button in a card, such as "…" and "Copy link". */
export function CardButton(
  props: Omit<ComponentProps<typeof Button>, "className" | "size" | "variant">,
) {
  return (
    <Button
      className="size-9 cursor-pointer rounded-full text-muted-foreground dark:hover:bg-muted"
      size="icon"
      variant="ghost"
      {...props}
    />
  );
}
