import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { useCallback, useSyncExternalStore } from "react";
import { onPagePointer } from "../engine/page-pointer";
import { useLargeControls } from "./use-meant-block";

type Visibility = {
  read: () => boolean;
  subscribe: (notify: () => void) => () => void;
};
const all = new WeakMap<Editor, Visibility>();

/** One answer for each editor. It listens only while something reads it. */
function visibilityOf(editor: Editor): Visibility {
  let visibility = all.get(editor);
  if (!visibility) {
    visibility = createVisibility(editor);
    all.set(editor, visibility);
  }
  return visibility;
}

function createVisibility(editor: Editor): Visibility {
  let visible = true;
  let stop: (() => void) | undefined;
  const readers = new Set<() => void>();
  const set = (next: boolean) => {
    if (visible === next) return;
    visible = next;
    for (const notify of [...readers]) notify();
  };
  return {
    read: () => visible,
    subscribe(notify) {
      stop ??= listen(editor, set);
      readers.add(notify);
      return () => {
        readers.delete(notify);
        if (readers.size) return;
        stop?.();
        stop = undefined;
      };
    },
  };
}

function listen(editor: Editor, set: (visible: boolean) => void) {
  const root = editor.view.dom;
  const ownControls = (target: EventTarget | null) =>
    target instanceof Element &&
    target
      .closest("[data-tiptap-controls][data-tiptap-owner]")
      ?.getAttribute("data-tiptap-owner") === String(editor.instanceId);
  const show = () => {
    if (!editor.view.composing) set(true);
  };
  const edit = () => {
    if (!ownControls(document.activeElement)) set(false);
  };
  const blur = ({ event }: { event: FocusEvent }) => {
    if (!ownControls(event.relatedTarget)) set(false);
  };
  const selection = ({ transaction }: { transaction: Transaction }) => {
    // Typing also moves the caret; only navigation revives desktop controls.
    if (!transaction.docChanged) show();
  };
  const page = ({ target, type }: PointerEvent | FocusEvent) => {
    if (type === "pointerup" || type === "pointercancel") return;
    if (
      ownControls(target) ||
      (target instanceof Node && root.contains(target))
    )
      show();
    else if (type !== "pointermove") set(false);
  };
  const inputs = ["beforeinput", "paste", "compositionstart"];
  for (const event of inputs) root.addEventListener(event, edit, true);
  root.addEventListener("keydown", show);
  editor.on("focus", show);
  editor.on("blur", blur);
  editor.on("selectionUpdate", selection);
  const stopPage = onPagePointer(page);
  return () => {
    for (const event of inputs) root.removeEventListener(event, edit, true);
    root.removeEventListener("keydown", show);
    editor.off("focus", show);
    editor.off("blur", blur);
    editor.off("selectionUpdate", selection);
    stopPage();
  };
}

/** Desktop controls hide during typing and return on editor interaction.
 * Large controls stay visible; layout still clips offscreen targets. */
export function useHandleVisibility(editor: Editor) {
  const large = useLargeControls();
  const visible = useSyncExternalStore(
    useCallback((notify) => visibilityOf(editor).subscribe(notify), [editor]),
    () => visibilityOf(editor).read(),
    () => true,
  );
  return large || visible;
}
