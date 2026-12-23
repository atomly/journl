"use client";

import type { AnyExtension, Editor } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { DocumentEditorOptions } from "../engine/editor";
import { env } from "../env";
import { AdapterReadError } from "../serialization/tiptap";
import type { DocumentDefinition } from "../spec/types";

export type EditorViewOptions = Pick<
  DocumentEditorOptions,
  "editable" | "openLink" | "slashItems"
> & {
  extensions?: readonly AnyExtension[];
  onReady?: (editor: Editor) => void;
};

type Engine = {
  definition: DocumentDefinition;
  extensions: readonly AnyExtension[];
  document?: object;
  editor?: Editor;
  error?: AdapterReadError;
};

const emptyExtensions: readonly AnyExtension[] = [];

/** Where the caret was when a focused view was replaced. */
type Caret = { blockId?: string; offset: number };

function caretOf(editor: Editor): Caret | undefined {
  if (editor.isDestroyed || !editor.view.hasFocus()) return undefined;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name !== "betterEditorBlock") continue;
    // Only a caret in the block's own text keeps its offset.
    const inBody = depth === $from.depth - 1 && $from.parent.isTextblock;
    return { blockId: node.attrs.id, offset: inBody ? $from.parentOffset : 0 };
  }
  return { offset: 0 };
}

/**
 * Put the caret back in the same block, or at the end if the new document
 * does not have that block.
 */
function resumeCaret(editor: Editor, caret: Caret) {
  const { state, view } = editor;
  let position: number | undefined;
  state.doc.descendants((node, pos) => {
    if (position !== undefined) return false;
    if (
      node.type.name !== "betterEditorBlock" ||
      node.attrs.id !== caret.blockId
    )
      return;
    const body = node.firstChild;
    // The block's body starts after the block's own opening token.
    if (body?.isTextblock)
      position = pos + 2 + Math.min(caret.offset, body.content.size);
    return false;
  });
  view.dispatch(
    state.tr
      .setSelection(
        position === undefined
          ? Selection.atEnd(state.doc)
          : TextSelection.create(state.doc, position),
      )
      .scrollIntoView(),
  );
  // Tiptap's focus command waits for the next frame, and keys typed before it
  // would be lost. The view is already in the page, so focus it now.
  view.focus();
}

/** Own the Tiptap instance and DOM for one view. The caller owns its content. */
export function useEditorEngine<
  Options extends EditorViewOptions & { definition: DocumentDefinition },
>(
  options: Options,
  mount: (view: DocumentEditorOptions, callbacks: RefObject<Options>) => Editor,
  sharedDocument?: object,
) {
  const host = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine>();
  const current = engine?.document === sharedDocument ? engine : undefined;
  const editor = current?.editor;
  const callbacks = useRef(options);
  /** The caret of a view being replaced, for the next view to take over. */
  const handoff = useRef<{ from: Editor; caret?: Caret }>(undefined);
  // Read during render: committing the new document moves the old view out of
  // the page, which takes its focus. Reading twice for one view is harmless.
  const previous = engine?.editor;
  if (previous && !current && handoff.current?.from !== previous)
    handoff.current = { caret: caretOf(previous), from: previous };
  const { extensions = emptyExtensions, editable = true } = options;
  const sameDefinition = current?.definition === options.definition;
  const [unexpected, setUnexpected] = useState<{ cause: unknown }>();

  useLayoutEffect(() => {
    if (sameDefinition) callbacks.current = options;
  });

  // A layout effect, so the new view, its editability and its focus are all in
  // place before the browser paints or handles another key. A passive effect
  // would show the new document a task before it could take typing.
  useLayoutEffect(() => {
    callbacks.current = options;
    const binding = {
      definition: options.definition,
      document: sharedDocument,
      extensions,
    };
    let instance: Editor;
    try {
      instance = mount(
        {
          attributes: {
            "aria-label": editable ? "Document editor" : "Document content",
            class: "better-editor-tiptap min-h-32 outline-none",
          },
          editable,
          element: host.current ?? document.createElement("div"),
          extensions,
          onError(cause) {
            if (!(cause instanceof AdapterReadError)) {
              // React boundaries do not catch exceptions in editor event handlers.
              setUnexpected({ cause });
              return;
            }
            setEngine((previous) => ({
              ...previous,
              ...binding,
              error: cause,
            }));
          },
          openLink: (href) => callbacks.current.openLink?.(href),
          slashItems: options.slashItems,
        },
        callbacks,
      );
    } catch (cause) {
      if (!(cause instanceof AdapterReadError)) throw cause;
      setEngine({ ...binding, error: cause });
      return;
    }
    setEngine({ ...binding, editor: instance });
    return () => instance.destroy();
  }, [sharedDocument]);

  useEffect(() => {
    if (env.NODE_ENV === "production" || !current) return;
    const old = current.extensions;
    if (
      !sameDefinition ||
      old.length !== extensions.length ||
      old.some((item, i) => item !== extensions[i])
    )
      console.warn(
        "Editor definition and extensions are fixed at mount. Save the draft and change the component key to replace them.",
      );
  }, [current, sameDefinition, extensions]);

  useLayoutEffect(() => {
    if (
      (!sameDefinition && editable) ||
      !editor ||
      editor.isDestroyed ||
      current?.error
    )
      return;
    if (editor.isEditable !== editable) editor.setEditable(editable);
    const dom = editor.view.dom;
    dom.setAttribute("role", editable ? "textbox" : "document");
    const label = dom.getAttribute("aria-label");
    if (!label || label === "Document editor" || label === "Document content")
      dom.setAttribute(
        "aria-label",
        editable ? "Document editor" : "Document content",
      );
    if (editable) dom.setAttribute("aria-multiline", "true");
    else dom.removeAttribute("aria-multiline");
  }, [editor, editable, sameDefinition, current?.error]);

  // Someone typing while the document is replaced keeps typing. The content
  // component has moved the new view into the page, and the effect above has
  // made it editable, so it can take focus in this same commit.
  useLayoutEffect(() => {
    const pending = handoff.current;
    if (!editor || !pending || pending.from === editor) return;
    handoff.current = undefined;
    if (pending.caret && editor.isEditable) resumeCaret(editor, pending.caret);
  }, [editor]);

  useEffect(() => {
    if (editor) callbacks.current.onReady?.(editor);
  }, [editor]);

  if (unexpected) throw unexpected.cause;
  return { editor, error: current?.error, host };
}
