"use client";

import type { AnyExtension, Editor } from "@tiptap/core";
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
  const { extensions = emptyExtensions, editable = true } = options;
  const sameDefinition = current?.definition === options.definition;
  const [unexpected, setUnexpected] = useState<{ cause: unknown }>();

  useLayoutEffect(() => {
    if (sameDefinition) callbacks.current = options;
  });

  useEffect(() => {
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

  useEffect(() => {
    if (editor) callbacks.current.onReady?.(editor);
  }, [editor]);

  if (unexpected) throw unexpected.cause;
  return { editor, error: current?.error, host };
}
