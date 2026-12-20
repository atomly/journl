import { type AnyExtension, Editor, getSchema } from "@tiptap/core";
import type { AttributeSpec, Schema } from "@tiptap/pm/model";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { clipboardText } from "../serialization/clipboard";
import {
  AdapterReadError,
  createDocumentReader,
  encodeBlocks,
} from "../serialization/tiptap";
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
import { safeEditorUrl } from "./schema";
import { gapCursorAtEnd } from "./selection";
import { type SlashMenuItem, setSlashItems } from "./slash-items";
import { suggestionExtension } from "./suggestions";
import { writingExtension } from "./writing-extension";

export type EditorCommit<D extends DocumentDefinition> = (
  blocks: BlockOf<D>[],
  operations: OperationOf<D>[],
) => void;

export type DocumentEditorOptions = {
  element: HTMLElement;
  extensions: readonly AnyExtension[];
  attributes?: Record<string, string>;
  onError?: (error: unknown) => void;
  onCommitError?: (error: unknown) => void;
  editable?: boolean;
  slashItems?: readonly SlashMenuItem[];
  openLink?: (href: string) => void;
};

/**
 * Check the final Tiptap schema before ProseMirror binds to a shared document.
 * Nested extensions and global attributes can change what the editor writes,
 * even when every top-level extension looks like a presentation plugin.
 */
function checkMountedSchema(expected: Schema, mounted: Schema) {
  function reject(name: string): never {
    throw new TypeError(`Extension outside the document definition: ${name}`);
  }
  if (
    mounted.topNodeType.name !== expected.topNodeType.name ||
    mounted.topNodeType.spec.betterEditorDefinition !==
      expected.topNodeType.spec.betterEditorDefinition
  )
    reject(mounted.topNodeType.name);

  // Keep the content rules and mark order. Views, renderers and event
  // handlers can differ from the schema used by the headless reader.
  for (const kind of ["nodes", "marks"] as const) {
    const original = Object.values(expected[kind]);
    const actual = Object.values(mounted[kind]);
    if (original.length !== actual.length)
      reject(actual.find((type) => !expected[kind][type.name])?.name ?? kind);
    for (const [index, type] of actual.entries()) {
      const source = original[index];
      if (!source || source.name !== type.name) reject(type.name);
      const expectedSpec = source.spec;
      const actualSpec = type.spec;
      for (const key of [
        "content",
        "marks",
        "group",
        "inline",
        "atom",
        "code",
        "tableRole",
        "excludes",
      ])
        if (expectedSpec[key] !== actualSpec[key]) reject(type.name);
      const attrs: Record<string, AttributeSpec> = expectedSpec.attrs ?? {};
      if (
        Object.keys(attrs).length !== Object.keys(actualSpec.attrs ?? {}).length
      )
        reject(type.name);
      for (const [name, attribute] of Object.entries(attrs)) {
        const other = actualSpec.attrs?.[name];
        if (
          !other ||
          Object.hasOwn(attribute, "default") !==
            Object.hasOwn(other, "default") ||
          !Object.is(attribute.default, other.default) ||
          attribute.validate !== other.validate
        )
          reject(`${type.name}.${name}`);
      }
    }
  }
}

const commitRetries = new WeakMap<Editor, () => boolean>();
/** Retries the latest valid snapshot after a synchronous consumer callback failure. */
export function retryEditorCommit(editor: Editor): boolean {
  return !editor.isDestroyed && (commitRetries.get(editor)?.() ?? false);
}

/** Creates the Tiptap engine. The caller owns its presentation and destruction. */
export type DefinedEditorOptions<D extends DocumentDefinition> =
  DocumentEditorOptions & {
    definition: D;
    initialBlocks: readonly BlockOf<NoInfer<D>>[];
    onCommit?: EditorCommit<D>;
  };
export function createDocumentEditor<const D extends DocumentDefinition>(
  options: DefinedEditorOptions<D>,
): Editor;
export function createDocumentEditor(options: MountOptions): Editor {
  return mountDocumentEditor(options);
}

export type MountOptions = DocumentEditorOptions & {
  definition: DocumentDefinition;
  initialBlocks: readonly unknown[] | undefined;
  onCommit?(blocks: DocumentBlock[], operations: DocumentOperation[]): void;
};
export function mountDocumentEditor({
  definition,
  element,
  initialBlocks,
  onCommit,
  extensions,
  attributes = {},
  onError,
  onCommitError,
  editable = true,
  openLink,
  slashItems = [],
}: MountOptions) {
  const blocks = initialBlocks?.length
    ? initialBlocks
    : [firstBlock(definition, createEditorId())];
  let previous: readonly DocumentBlock[];
  try {
    previous = (initialBlocks ?? []).map((value) =>
      readBlock(definition, value),
    );
  } catch (cause) {
    throw new AdapterReadError(initialBlocks, cause);
  }
  const readDocument = createDocumentReader(definition);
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
  // A presentation extension can decorate a selected node, but must not add
  // content that the shared and headless readers would reject.
  const base = compileExtensions(definition);
  const schema = getSchema(base);
  const selected = new Map(base.map((item) => [item.name, item]));
  for (const extension of extensions) {
    const original = selected.get(extension.name);
    if (
      original?.type !== extension.type &&
      (original || extension.type !== "extension")
    )
      throw new TypeError(
        `Extension outside the document definition: ${extension.name}`,
      );
    selected.set(extension.name, extension);
  }
  const schemaExtensions = [...selected.values()];
  const collaborative = schemaExtensions.some(
    ({ name }) => name === "collaboration",
  );
  const editor = new Editor({
    ...(collaborative
      ? {}
      : { content: encodeBlocks(blocks, schema).toJSON() }),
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
      handleDrop: (_view, event) => {
        // A stale table-axis gesture must not become a clipboard copy.
        if (
          event.dataTransfer?.types.includes(
            "application/x-better-editor-table-axis",
          )
        )
          return true;
        return false;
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
    onBeforeCreate: ({ editor }) => checkMountedSchema(schema, editor.schema),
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
