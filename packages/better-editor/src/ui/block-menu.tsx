"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@acme/ui/dropdown-menu";
import type { Editor } from "@tiptap/core";
import {
  type EditorState,
  NodeSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { cn } from "cn";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { selectedBlocks } from "../engine/commands";
import { blockAt } from "../engine/identity";
import { EditorMenuItem } from "./controls";
import { useEditorInstance, useEditorSelector } from "./editor-root";

type Target = {
  editor: Editor;
  /** The block that the menu is for. Without it, the selection decides. */
  blockId?: string;
};

const TargetContext = createContext<Target | undefined>(undefined);

/** Says which block the actions inside it are for. */
export function BlockMenuTarget({
  blockId,
  children,
  editor,
}: Target & { children: ReactNode }) {
  return <TargetContext value={{ blockId, editor }}>{children}</TargetContext>;
}

/** The menu of one of several selected blocks works on all of them. */
function targetState({ blockId }: Target, state: EditorState) {
  if (!blockId) return state;
  const selected = selectedBlocks(state);
  if (selected.length > 1 && selected.some(({ id }) => id === blockId))
    return state;
  try {
    const { pos } = blockAt(state.doc, blockId);
    return state.apply(
      state.tr.setSelection(NodeSelection.create(state.doc, pos)),
    );
  } catch {
    return null;
  }
}

/** The editor of the menu, and the block that it is for. */
export function useBlockMenuTarget(): Target {
  const target = useContext(TargetContext);
  const editor = useEditorInstance(target?.editor);
  if (!editor) throw new Error("A block menu needs an EditorRoot around it");
  return { blockId: target?.blockId, editor };
}

/** Read something from the state in which the blocks of the menu are selected. */
export function useBlockMenuState<T>(selector: (state: EditorState) => T) {
  const target = useBlockMenuTarget();
  const value = useEditorSelector((editor) => {
    const state = editor.isDestroyed ? null : targetState(target, editor.state);
    return state && selectedBlocks(state).length ? selector(state) : undefined;
  }, target.editor);
  return value ?? undefined;
}

/** Run a command on the blocks of the menu. */
export function useBlockCommand() {
  const target = useBlockMenuTarget();
  const bar = useBlockBar();
  return (command: (state: EditorState) => Transaction | null) => {
    const { editor } = target;
    if (editor.isDestroyed || !editor.isEditable) return;
    const state = targetState(target, editor.state);
    const transaction = state && command(state);
    // The bar covers a part of the page, and scrolls the blocks above it.
    if (transaction)
      editor.view.dispatch(bar ? transaction : transaction.scrollIntoView());
    if (!bar) editor.view.focus();
  };
}

export type OpenList = {
  id: string;
  /** Colors only look right without a tint on the blocks. */
  untinted?: boolean;
};

/** What the parts of a menu need to draw themselves in the bar of a phone. */
export type BlockBarParts = {
  /** Where the buttons above the rows go. */
  above: HTMLElement | null;
  close: () => void;
  /**
   * After an action: go on with these blocks, or with the selected ones if any
   * of these is gone. They stay above the bar.
   */
  follow: (ids?: readonly string[]) => void;
  list: OpenList | undefined;
  /** Where an open list goes. */
  lists: HTMLElement | null;
  setList: (
    list:
      | OpenList
      | undefined
      | ((open: OpenList | undefined) => OpenList | undefined),
  ) => void;
};

export const BlockBarContext = createContext<BlockBarParts | undefined>(
  undefined,
);
const InListContext = createContext(false);

/** The bar that this part of a menu is drawn in, or nothing if it is a menu. */
export const useBlockBar = () => useContext(BlockBarContext);

/** A button of the bar with a short name below its icon. */
export function BarTile({
  children,
  className,
  icon,
  short,
  ...props
}: Omit<ComponentProps<typeof Button>, "size" | "variant"> & {
  icon?: ReactNode;
  short?: ReactNode;
}) {
  return (
    <Button
      className={cn(
        "h-auto min-w-0 touch-manipulation flex-col gap-1 rounded-sm px-0 py-0 font-normal text-[11px] text-muted-foreground leading-tight hover:bg-transparent data-disabled:pointer-events-none data-disabled:opacity-40",
        className,
      )}
      // A disabled button would lose the focus of someone with a keyboard.
      focusableWhenDisabled
      variant="ghost"
      {...props}
    >
      <span className="grid h-11 w-full place-items-center rounded-sm bg-foreground/8 text-foreground group-active/button:bg-foreground/20 [&_svg]:size-5">
        {icon}
      </span>
      {short ? (
        <>
          <span aria-hidden>{short}</span>
          <span className="sr-only">{children}</span>
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/** An action in a list of the bar. */
export function BarRow({
  children,
  className,
  current,
  icon,
  ...props
}: Omit<ComponentProps<typeof Button>, "size" | "variant"> & {
  current?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Button
      aria-pressed={current}
      className={cn(
        "min-w-0 justify-start rounded-sm px-2.5 font-normal text-[15px] data-disabled:pointer-events-none data-disabled:opacity-40",
        current && "bg-foreground/8",
        className,
      )}
      focusableWhenDisabled
      variant="ghost"
      {...props}
    >
      {icon}
      <span className="min-w-0 truncate">{children}</span>
      {current && <Check className="ml-auto" />}
    </Button>
  );
}

export function BarGroup({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const id = useId();
  return (
    <fieldset
      aria-labelledby={id}
      className="col-span-full grid grid-cols-2 gap-x-1.5"
    >
      <p
        id={id}
        className="col-span-full px-2.5 pt-2 pb-1 text-muted-foreground text-xs"
      >
        {label}
      </p>
      {children}
    </fieldset>
  );
}

// A new list takes the focus, so that a screen reader goes on inside it.
const takeFocus = (button: HTMLElement | null) =>
  button?.focus({ preventScroll: true });

/** Whether a list of the bar is open, and its part of the bar. */
function useBarList(untinted?: boolean) {
  const bar = useBlockBar();
  const id = useId();
  const setList = bar?.setList;
  // What offered the list can go away, such as the table that it is for.
  useEffect(
    () => () => setList?.((open) => (open?.id === id ? undefined : open)),
    [id, setList],
  );
  const open = bar?.list?.id === id;
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    return () => takeFocus(opener.current);
  }, [open]);
  return {
    draw: (label: string, children: ReactNode, aside?: ReactNode) =>
      open &&
      bar.lists &&
      createPortal(
        <InListContext value>
          <div className="flex h-11 shrink-0 items-center gap-1 pr-2.5 pl-1">
            <Button
              aria-label="Back"
              ref={takeFocus}
              size="icon"
              variant="ghost"
              onClick={() => setList?.(undefined)}
            >
              <ChevronLeft className="size-5" />
            </Button>
            <h3 className="font-semibold text-[15px]">{label}</h3>
            {aside}
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-2.5 pb-2.5">
            {children}
          </div>
        </InListContext>,
        bar.lists,
      ),
    onClick: () => setList?.({ id, untinted }),
    ref: opener,
  };
}

/**
 * One action for the blocks of the menu. It draws itself as an item of a menu
 * or, on a phone, as a button of the bar.
 *
 * @param children - The full name, such as "Move block up".
 * @param icon - Drawn in the bar.
 * @param short - A shorter name below the icon in the bar.
 * @param hint - Says more when someone points at it in a menu.
 * @param current - For a list of what a block can be: whether it is this
 *   already. The bar checks that one, and a menu leaves it out.
 * @param closes - Whether the bar closes after the action. A menu always does.
 */
export function BlockMenuItem({
  children,
  closes,
  current,
  disabled,
  hint,
  icon,
  onSelect,
  short,
  shortcut,
  variant,
}: {
  children: ReactNode;
  closes?: boolean;
  current?: boolean;
  disabled?: boolean;
  hint: string;
  icon?: ReactNode;
  onSelect: (blocks: readonly { id: string }[]) => void;
  short?: string;
  shortcut?: string;
  variant?: "default" | "destructive";
}) {
  const bar = useBlockBar();
  const inList = useContext(InListContext);
  const target = useBlockMenuTarget();
  const select = () => {
    const { editor } = target;
    if (editor.isDestroyed) return;
    const state = targetState(target, editor.state);
    if (state) onSelect(selectedBlocks(state).map(({ id }) => ({ id })));
    if (!bar) editor.view.focus();
    else if (closes) bar.close();
    else {
      bar.follow();
      if (current !== undefined) bar.setList(undefined);
    }
  };
  if (!bar)
    return current ? null : (
      <EditorMenuItem
        disabled={disabled}
        hint={hint}
        shortcut={shortcut}
        variant={variant}
        onClick={select}
      >
        {children}
      </EditorMenuItem>
    );
  const danger = variant === "destructive";
  if (inList)
    return (
      <BarRow
        className={cn(danger && "text-destructive")}
        current={current}
        disabled={disabled}
        icon={icon}
        onClick={select}
      >
        {children}
      </BarRow>
    );
  return (
    <BarTile
      className={cn(danger && "text-destructive [&>span]:text-destructive")}
      disabled={disabled}
      icon={icon}
      short={short}
      onClick={select}
    >
      {children}
    </BarTile>
  );
}

/** A line between the actions of a menu. The bar has none. */
export function BlockMenuSeparator() {
  return useBlockBar() ? null : <DropdownMenuSeparator />;
}

/**
 * More actions behind one: a submenu, or a list that opens inside the bar. In
 * another list of the bar, it is a group with a name.
 */
export function BlockMenuSubmenu({
  aside,
  children,
  disabled,
  icon,
  label,
  short,
  untinted,
}: {
  /** Drawn beside the name of the list in the bar. */
  aside?: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  icon?: ReactNode;
  label: string;
  short?: string;
  /** Colors only look right without a tint on the blocks. */
  untinted?: boolean;
}) {
  const bar = useBlockBar();
  const inList = useContext(InListContext);
  const { editor } = useBlockMenuTarget();
  const { draw, ...opener } = useBarList(untinted);
  if (bar && inList) return <BarGroup label={label}>{children}</BarGroup>;
  if (bar)
    return (
      <>
        <BarTile disabled={disabled} icon={icon} short={short} {...opener}>
          {label}
        </BarTile>
        {draw(label, children, aside)}
      </>
    );
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className="data-disabled:pointer-events-none data-disabled:opacity-50"
        disabled={disabled}
      >
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        className="max-h-[min(26rem,var(--available-height))] overflow-y-auto"
        // It belongs to this editor, so opening it keeps the selection.
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
      >
        {children}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * Actions that only some blocks have, such as those of a table. A menu shows
 * them all under their name. The bar has a wide button above its rows for them.
 */
export function BlockMenuSection({
  children,
  icon,
  label,
}: {
  children: ReactNode;
  icon?: ReactNode;
  label: string;
}) {
  const bar = useBlockBar();
  const { draw, ...opener } = useBarList();
  if (!bar)
    return (
      <DropdownMenuGroup>
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        {children}
      </DropdownMenuGroup>
    );
  return (
    <>
      {bar.above &&
        createPortal(
          <Button
            className="mt-2 w-full justify-start rounded-sm bg-foreground/8 px-3.5 font-normal hover:bg-foreground/8 active:bg-foreground/20"
            variant="ghost"
            {...opener}
          >
            {icon}
            {label}
            <ChevronRight className="ml-auto text-muted-foreground" />
          </Button>,
          bar.above,
        )}
      {draw(
        label,
        <div className="grid grid-cols-2 gap-x-1.5">{children}</div>,
      )}
    </>
  );
}
