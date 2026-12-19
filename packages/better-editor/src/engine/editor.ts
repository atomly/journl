import {
  type DocumentBlock as LegacyBlock,
  type DocumentOperation as LegacyOperation,
  parseBlock,
} from "@acme/document";
import { getPlainUrlForAutomaticReference } from "@acme/references";
import { type AnyExtension, Editor, getSchema } from "@tiptap/core";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { clipboardText } from "../serialization/clipboard";
import { createDocumentReader, encodeBlocks } from "../serialization/tiptap";
import type { DocumentBlock, DocumentOperation } from "../spec/reader";

import { readBlock } from "../spec/reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";

import { diffDocumentSnapshots } from "./changes";
import { clipboardPasteExtension } from "./clipboard-paste";
import { editingExtension } from "./commands";
import { compileExtensions, firstBlock } from "./compile";
import { createEditorId } from "./id";
import { identityExtension } from "./identity";
import { listNumberingExtension } from "./list-numbering";
import { nativeBlockDragExtension } from "./native-block-drag";
import {
  insertTiptapReference,
  type ReferenceResolver,
} from "./reference-insertion";
import { documentExtensions, safeEditorUrl } from "./schema";
import { gapCursorAtEnd } from "./selection";
import { type SlashMenuItem, setSlashItems } from "./slash-items";
import { suggestionExtension } from "./suggestions";
import { writingExtension } from "./writing-extension";

export type EditorCommit = (
  blocks: LegacyBlock[],
  operations: LegacyOperation[],
) => void;

export type DocumentEditorOptions = {
  element: HTMLElement;
  initialBlocks: readonly LegacyBlock[] | undefined;
  onCommit?: EditorCommit;
  resolveUrl: ReferenceResolver;
  extensions: readonly AnyExtension[];
  attributes?: Record<string, string>;
  onError?: (error: unknown) => void;
  onCommitError?: (error: unknown) => void;
  editable?: boolean;
  slashItems?: readonly SlashMenuItem[];
  referenceBehavior?: boolean;
  openLink?: (href: string) => void;
  normalizeReferenceUrl?: (url: string) => string;
};

const commitRetries = new WeakMap<Editor, () => boolean>();
/** Retries the latest valid snapshot after a synchronous consumer callback failure. */
export function retryEditorCommit(editor: Editor): boolean {
  return !editor.isDestroyed && (commitRetries.get(editor)?.() ?? false);
}

/** Creates the Tiptap engine. The caller owns its presentation and destruction. */
export type DefinedEditorOptions<D extends DocumentDefinition> = Omit<
  DocumentEditorOptions,
  "initialBlocks" | "onCommit" | "resolveUrl"
> & {
  definition: D;
  initialBlocks: readonly BlockOf<NoInfer<D>>[];
  onCommit?: (blocks: BlockOf<D>[], operations: OperationOf<D>[]) => void;
  resolveUrl?: ReferenceResolver;
};
export function createDocumentEditor<const D extends DocumentDefinition>(
  options: DefinedEditorOptions<D>,
): Editor;
export function createDocumentEditor(options: DocumentEditorOptions): Editor;
export function createDocumentEditor(options: MountOptions): Editor {
  return mountDocumentEditor(options);
}

export type MountOptions = Omit<
  DocumentEditorOptions,
  "resolveUrl" | "initialBlocks" | "onCommit"
> & {
  definition?: DocumentDefinition;
  resolveUrl?: ReferenceResolver;
  initialBlocks: readonly unknown[] | undefined;
  onCommit?(blocks: DocumentBlock[], operations: DocumentOperation[]): void;
};
export function mountDocumentEditor({
  definition,
  element,
  initialBlocks,
  onCommit,
  resolveUrl = async () => ({ items: [] }),
  extensions,
  attributes = {},
  onError,
  onCommitError,
  editable = true,
  openLink,
  normalizeReferenceUrl,
  slashItems = [],
  referenceBehavior = false,
}: MountOptions) {
  const blocks = initialBlocks?.length
    ? initialBlocks
    : [firstBlock(definition, createEditorId())];
  let previous: readonly DocumentBlock[] = (initialBlocks ?? []).map((value) =>
    definition ? readBlock(definition, value) : parseBlock(value),
  );
  const readDocument = createDocumentReader();
  let pending: readonly DocumentBlock[] | undefined;
  let delivering = false;
  const deliver = (updated: Editor): boolean => {
    if (delivering) return false;
    delivering = true;
    try {
      while (pending) {
        const next = pending;
        pending = undefined;
        let operations: DocumentOperation[];
        try {
          operations = diffDocumentSnapshots(previous, next, definition);
        } catch (error) {
          updated.setEditable(false, false);
          onError?.(error);
          return false;
        }
        if (operations.length) {
          try {
            onCommit?.(structuredClone([...next]), structuredClone(operations));
          } catch (error) {
            // Keep the last delivered baseline so the next attempt includes any
            // missed edits. Reentrant updates may have supplied a newer snapshot.
            pending ??= next;
            onCommitError?.(error);
            return false;
          }
        }
        previous = next;
      }
      return true;
    } finally {
      delivering = false;
    }
  };
  // Later consumer extensions replace matching schema names, including optional
  // feature schemas. Presentation overrides must not register duplicate nodes.
  const schemaExtensions = [
    ...new Map(
      [
        ...(definition ? compileExtensions(definition) : documentExtensions()),
        ...extensions,
      ].map((extension) => [extension.name, extension]),
    ).values(),
  ];
  const collaborative = schemaExtensions.some(
    ({ name }) => name === "collaboration",
  );
  const editor = new Editor({
    ...(collaborative
      ? {}
      : {
          content: encodeBlocks(blocks, getSchema(schemaExtensions)).toJSON(),
        }),
    editable,
    editorProps: {
      attributes,
      clipboardTextSerializer: (slice) => clipboardText(slice.content),
      handleDOMEvents: {
        click: (view, event) => {
          if (
            !view.editable ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            !(event.target instanceof Element) ||
            !event.target.closest("a[data-better-editor-link]")
          )
            return false;
          event.preventDefault();
          return true;
        },
        dblclick: (view, event) => {
          if (!view.editable || !(event.target instanceof Element))
            return false;
          const anchor = event.target.closest<HTMLAnchorElement>(
            "a[data-better-editor-link]",
          );
          const href =
            anchor && safeEditorUrl(anchor.getAttribute("href") ?? "");
          if (!href || !openLink) return false;
          event.preventDefault();
          openLink(href);
          return true;
        },
        keydown: (view, event) =>
          view.composing || event.isComposing || event.keyCode === 229,
      },
      handleDrop: (view, event, _slice, moved) => {
        // A stale table-axis gesture must not become a clipboard copy.
        if (
          event.dataTransfer?.types.includes(
            "application/x-better-editor-table-axis",
          )
        )
          return true;
        if (moved || !referenceBehavior) return false;
        const url = getPlainUrlForAutomaticReference({
          html: event.dataTransfer?.getData("text/html") ?? "",
          selectionEmpty: true,
          text: event.dataTransfer?.getData("text/plain") ?? "",
        });
        if (!url) return false;
        const target = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });
        if (target)
          view.dispatch(
            view.state.tr.setSelection(
              TextSelection.near(view.state.doc.resolve(target.pos)),
            ),
          );
        return insertTiptapReference(
          view,
          url,
          (value) => resolveUrl(value),
          "",
          undefined,
          normalizeReferenceUrl,
        );
      },
      handlePaste: (view, event) => {
        if (!referenceBehavior) return false;
        const url = getPlainUrlForAutomaticReference({
          html: event.clipboardData?.getData("text/html") ?? "",
          selectionEmpty: view.state.selection.empty,
          text: event.clipboardData?.getData("text/plain") ?? "",
        });
        return Boolean(
          url &&
            insertTiptapReference(
              view,
              url,
              (value) => resolveUrl(value),
              "",
              undefined,
              normalizeReferenceUrl,
            ),
        );
      },
    },
    element,
    enableContentCheck: true,
    extensions: [
      ...schemaExtensions,
      clipboardPasteExtension(() => createEditorId()),
      editingExtension(() => createEditorId(), { history: !collaborative }),
      writingExtension(() => createEditorId()),
      suggestionExtension(() => createEditorId()),
      identityExtension(() => createEditorId()),
      nativeBlockDragExtension,
      listNumberingExtension,
    ],
    onUpdate: ({ editor: updated, transaction, appendedTransactions }) => {
      if (collaborative) return;
      // Tiptap also emits update for option-only changes such as setEditable.
      // Those notifications must not normalize content into a persistence edit.
      if (
        !transaction.docChanged &&
        !appendedTransactions.some((item) => item.docChanged)
      )
        return;
      try {
        pending = readDocument(updated.state.doc);
      } catch (error) {
        updated.setEditable(false, false);
        onError?.(error);
        return;
      }
      deliver(updated);
    },
  });
  // Atom-only documents have no text caret. Initialize an empty native gap
  // selection before user input rather than implicitly selecting an atom.
  if (
    editor.state.selection instanceof NodeSelection &&
    !Selection.findFrom(editor.state.doc.resolve(0), 1, true)
  ) {
    const gap = gapCursorAtEnd(editor.state.doc);
    if (gap) editor.view.dispatch(editor.state.tr.setSelection(gap));
  }
  commitRetries.set(editor, () => deliver(editor));
  editor.on("destroy", () => commitRetries.delete(editor));
  if (slashItems)
    setSlashItems(editor, {
      enabled: slashItems.length > 0,
      items: slashItems,
    });
  return editor;
}
