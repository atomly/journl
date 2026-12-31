"use client";

import { FieldError } from "@acme/ui/field";
import { Input } from "@acme/ui/input";
import { useRef, useState } from "react";
import { maxTitleLength } from "~/documents/protocol";

type PageNameInputProps = {
  /** The saved name, or a new one that did not go through. */
  name: string;
  failed: boolean;
  onCancel(): void;
  /** @param from - The name that the person started with. */
  onRename(name: string, from: string): void;
};

/** Takes the place of a page's name in a list while someone changes it. */
export function PageNameInput({
  name,
  failed,
  onCancel,
  onRename,
}: PageNameInputProps) {
  // Somebody else can rename the page meanwhile.
  const [from] = useState(name);
  const leftWith = useRef<string>(undefined);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Input
        // A name that failed comes back by itself. It must not take the focus.
        autoFocus={!failed}
        maxLength={maxTitleLength}
        defaultValue={from}
        aria-label="Page title"
        onBlur={({ target: { value } }) => {
          const key = leftWith.current;
          leftWith.current = undefined;
          if (key === "Escape") onCancel();
          else if (value !== from || (failed && key === "Enter"))
            onRename(value, from);
          else if (!failed) onCancel();
        }}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          leftWith.current = event.key;
          event.currentTarget.blur();
        }}
        onPointerDown={(event) => event.stopPropagation()}
        placeholder="New page"
        className="h-8 w-full"
      />
      {failed && (
        <FieldError className="text-xs">
          Title not saved. Your draft is kept.
        </FieldError>
      )}
    </div>
  );
}
