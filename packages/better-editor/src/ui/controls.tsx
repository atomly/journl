"use client";

import { DropdownMenuItem } from "@acme/ui/dropdown-menu";
import { Kbd, KbdGroup } from "@acme/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@acme/ui/tooltip";
import { Toolbar } from "@base-ui/react/toolbar";
import { type Editor, isMacOS } from "@tiptap/core";
import { cn } from "cn";
import type { ComponentProps, ReactElement } from "react";

const keyNames: Record<string, [mac: string, other: string, aria: string]> = {
  Alt: ["⌥", "Alt", "Alt"],
  ArrowDown: ["↓", "↓", "ArrowDown"],
  ArrowLeft: ["←", "←", "ArrowLeft"],
  ArrowRight: ["→", "→", "ArrowRight"],
  ArrowUp: ["↑", "↑", "ArrowUp"],
  Ctrl: ["⌃", "Ctrl", "Control"],
  Enter: ["↵", "Enter", "Enter"],
  Mod: ["⌘", "Ctrl", "Control"],
  Shift: ["⇧", "Shift", "Shift"],
  Tab: ["⇥", "Tab", "Tab"],
};

/**
 * The keys of a shortcut written the way Tiptap writes them, such as
 * `Mod-Shift-z`, for display and for `aria-keyshortcuts`. `Mod` is Command on
 * Apple devices and Control elsewhere.
 */
export function shortcutKeys(shortcut: string, mac = isMacOS()) {
  const keys = shortcut.split(/-(?!$)/);
  const name = (key: string, index: 0 | 1 | 2) => {
    const known = keyNames[key];
    if (known)
      return index === 2 && key === "Mod" && mac ? "Meta" : known[index];
    return key.length === 1 ? key.toUpperCase() : key;
  };
  return {
    aria: keys.map((key) => name(key, 2)).join("+"),
    labels: keys.map((key) => name(key, mac ? 0 : 1)),
  };
}

/**
 * Compose onto the actual control: no wrapper in menus or nested buttons.
 *
 * @param shortcut - Keys that do the same, such as `Mod-z`. Shown next to the
 *   label, except on touch screens, where there is usually no keyboard.
 */
export function EditorHint({
  children,
  label,
  shortcut,
  ...props
}: Omit<ComponentProps<typeof TooltipTrigger>, "children"> & {
  children: ReactElement;
  label: string;
  shortcut?: string;
}) {
  const keys = shortcut ? shortcutKeys(shortcut) : undefined;
  return (
    <TooltipProvider delay={150}>
      <Tooltip>
        <TooltipTrigger
          aria-keyshortcuts={keys?.aria}
          {...props}
          render={children}
        />
        <TooltipContent role="tooltip" data-tiptap-controls="">
          {label}
          {keys && (
            // The trigger already reports these keys as aria-keyshortcuts, so
            // screen readers hear the label alone instead of "⌘" or "Ctrl K".
            <KbdGroup aria-hidden className="pointer-coarse:hidden">
              {keys.labels.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </KbdGroup>
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Assistive activation can dispatch click without pointerdown or keydown. */
export function isPointerClick(event: {
  detail: number;
  nativeEvent: MouseEvent;
}) {
  return (
    event.detail > 0 ||
    ("pointerType" in event.nativeEvent &&
      Boolean(event.nativeEvent.pointerType))
  );
}

/** Restore ProseMirror's selection as well as DOM focus. Bare element.focus()
 * can replace a multi-range cell selection with the browser's text range. */
export function restoreEditorFocus(editor: Editor): false {
  if (!editor.isDestroyed) editor.view.focus();
  return false;
}

/** Toolbar.Button must own disabled state and wrap popup triggers so the
 * library's roving focus can skip unavailable controls correctly. */
export function EditorToolbarControl({
  label,
  shortcut,
  disabled = false,
  children,
}: {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  children: ReactElement;
}) {
  return (
    <EditorHint label={label} shortcut={shortcut}>
      <Toolbar.Button
        disabled={disabled}
        focusableWhenDisabled={false}
        render={children}
      />
    </EditorHint>
  );
}

export function EditorMenuItem({
  hint,
  shortcut,
  className,
  ...props
}: ComponentProps<typeof DropdownMenuItem> & {
  hint: string;
  shortcut?: string;
}) {
  return (
    <EditorHint label={hint} shortcut={shortcut}>
      <DropdownMenuItem
        {...props}
        className={cn("data-disabled:pointer-events-auto", className)}
      />
    </EditorHint>
  );
}
