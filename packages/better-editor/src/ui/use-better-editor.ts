"use client";

import type { AnyExtension, Editor } from "@tiptap/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CollaborativeDocument } from "../engine/collaboration";
import {
  type DocumentEditorOptions,
  type MountOptions,
  mountDocumentEditor,
  retryEditorCommit,
} from "../engine/editor";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";

export type UseBetterEditorOptions = Omit<
  DocumentEditorOptions,
  "element" | "attributes" | "resolveUrl" | "extensions"
> & {
  extensions?: readonly AnyExtension[];
  resolveUrl?: DocumentEditorOptions["resolveUrl"];
  /** Changing this key deliberately loads current initialBlocks and clears history. */
  resetKey?: string | number;
  onReady?: (editor: Editor) => void;
};

/** Owns one engine until unmount or an explicit reset, independently of UI layout. */
const emptyExtensions: readonly AnyExtension[] = [];
const unresolved: DocumentEditorOptions["resolveUrl"] = async () => ({
  items: [],
});

type Source<D extends DocumentDefinition> =
  | {
      shared: CollaborativeDocument<D>;
      definition?: never;
      initialBlocks?: never;
      onCommit?: never;
    }
  | {
      definition: D;
      initialBlocks: readonly BlockOf<NoInfer<D>>[];
      shared?: never;
      onCommit?: (blocks: BlockOf<D>[], operations: OperationOf<D>[]) => void;
    };
type Options<D extends DocumentDefinition> = Omit<
  UseBetterEditorOptions,
  "initialBlocks" | "onCommit"
> &
  Source<D>;
type RuntimeOptions = Omit<
  UseBetterEditorOptions,
  "initialBlocks" | "onCommit"
> & {
  definition?: DocumentDefinition;
  initialBlocks?: readonly unknown[];
  shared?: { definition: DocumentDefinition; extension: AnyExtension };
  onCommit?: MountOptions["onCommit"];
};
export function useBetterEditor<const D extends DocumentDefinition>(
  options: Options<D>,
): ReturnType<typeof useMountedEditor>;
export function useBetterEditor(
  options: UseBetterEditorOptions & { definition?: never; shared?: never },
): ReturnType<typeof useMountedEditor>;
export function useBetterEditor(options: RuntimeOptions) {
  return useMountedEditor(options);
}
function useMountedEditor({
  extensions = emptyExtensions,
  resolveUrl = unresolved,
  referenceBehavior = false,
  slashItems = [],
  ...input
}: RuntimeOptions) {
  const options = {
    ...input,
    extensions,
    referenceBehavior,
    resolveUrl,
    slashItems,
  };
  const host = useRef<HTMLDivElement>(null);
  const active = useRef({ callbacks: options, initial: options });
  // A suspended render can leave the old document visible and editable.
  // Publish callbacks only after React commits a compatible source.
  useLayoutEffect(() => {
    const { initial } = active.current;
    if (
      Object.is(initial.resetKey, options.resetKey) &&
      initial.definition === options.definition &&
      initial.shared === options.shared
    )
      active.current.callbacks = options;
  });
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState(false);
  const [cause, setCause] = useState<unknown>();
  const [callbackError, setCallbackError] = useState<unknown>();
  const [configurationError, setConfigurationError] = useState<Error>();
  const { resetKey } = options;
  const editable = options.editable ?? true;

  // biome-ignore lint/correctness/useExhaustiveDependencies: resetKey deliberately owns engine lifetime; other options are live refs or mount-time configuration.
  useEffect(() => {
    const currentOptions = options;
    const source = { callbacks: currentOptions, initial: currentOptions };
    active.current = source;
    setError(false);
    setCause(undefined);
    setCallbackError(undefined);
    setConfigurationError(undefined);
    let current: Editor | undefined;
    try {
      const { shared, definition, initialBlocks, extensions } = currentOptions;
      if (
        shared &&
        (definition !== undefined ||
          initialBlocks !== undefined ||
          currentOptions.onCommit)
      )
        throw new TypeError(
          "A shared document owns its content and definition",
        );
      current = mountDocumentEditor({
        ...currentOptions,
        attributes: {
          "aria-label":
            (currentOptions.editable ?? true)
              ? "Document editor"
              : "Document content",
          class: "better-editor-tiptap min-h-32 outline-none",
        },
        definition: shared?.definition ?? definition,
        editable: currentOptions.editable ?? true,
        element: host.current ?? document.createElement("div"),
        extensions: shared ? [...extensions, shared.extension] : extensions,
        initialBlocks,
        normalizeReferenceUrl: (url) =>
          source.callbacks.normalizeReferenceUrl?.(url) ?? url,
        onCommit: (blocks, operations) => {
          source.callbacks.onCommit?.(blocks, operations);
          setCallbackError((previous: unknown) =>
            previous === undefined ? previous : undefined,
          );
        },
        onCommitError: (failure) => {
          setCallbackError(failure);
          source.callbacks.onCommitError?.(failure);
        },
        onError: (failure) => {
          setError(true);
          setCause(failure);
          source.callbacks.onError?.(failure);
        },
        openLink: (href) => source.callbacks.openLink?.(href),
        resolveUrl: (url) => source.callbacks.resolveUrl(url),
      });
      setEditor(current);
    } catch (failure) {
      setEditor(undefined);
      setError(true);
      setCause(failure);
      source.callbacks.onError?.(failure);
    }
    return () => current?.destroy();
  }, [resetKey]);

  useEffect(() => {
    const initial = active.current.initial;
    const changed =
      initial.definition !== options.definition ||
      initial.shared !== options.shared ||
      initial.extensions.length !== options.extensions.length ||
      initial.extensions.some(
        (item, index) => item !== options.extensions[index],
      );
    setConfigurationError((previous) =>
      changed
        ? (previous ??
          new Error(
            "The editor source and extensions are mount-time configuration. Change resetKey to explicitly recreate the editor.",
          ))
        : undefined,
    );
  }, [options.extensions, options.definition, options.shared]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || error) return;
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
  }, [editor, editable, error]);

  useEffect(() => {
    if (editor) active.current.callbacks.onReady?.(editor);
  }, [editor]);

  return {
    callbackError,
    cause,
    configurationError,
    editor,
    error,
    host,
    retryCommit: () => (editor && !error ? retryEditorCommit(editor) : false),
  };
}
