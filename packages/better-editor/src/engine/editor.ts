import type { Editor, EditorEvents } from "@tiptap/core";
import {
  AdapterReadError,
  createDocumentReader,
  encodeBlocks,
} from "../serialization/tiptap";
import type { DocumentBlock, DocumentOperation } from "../spec/reader";
import { readBlock } from "../spec/reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import { diffDocumentSnapshots } from "./changes";
import { createLiveReplica } from "./collaboration";
import { compileSchema, firstBlock } from "./compile";
import { lockEditing } from "./editable";
import { createEditorId } from "./id";
import { type EditorViewOptions, mountEditor } from "./mount-editor";

/** @param operations - The changes since the last call. */
export type EditorCommit<D extends DocumentDefinition> = (
  blocks: BlockOf<D>[],
  operations: OperationOf<D>[],
) => void;

export type EditorOptions<D extends DocumentDefinition> = EditorViewOptions & {
  definition: D;
  /** Read once. An empty list starts a new document. */
  initialBlocks: readonly BlockOf<NoInfer<D>>[];
  /**
   * Hears about every edit. Saving is up to you, so it must not throw. If a
   * save fails, keep the latest `blocks` and save them again.
   */
  onCommit?: EditorCommit<D>;
  /** An edit cannot be read. Editing stopped, and the text is still shown. */
  onError?: (error: unknown) => void;
};

type LocalOptions = EditorViewOptions & {
  definition: DocumentDefinition;
  initialBlocks: readonly unknown[];
  onCommit?(blocks: DocumentBlock[], operations: DocumentOperation[]): void;
  onError?(error: unknown): void;
};

/**
 * Edit blocks that you save yourself.
 *
 * To edit a document together with others, use `createCollaborativeEditor`.
 *
 * @throws If `initialBlocks` do not fit the definition.
 */
export function createEditor<const D extends DocumentDefinition>(
  options: EditorOptions<D>,
): Editor;
export function createEditor({
  initialBlocks,
  onCommit,
  onError,
  ...options
}: LocalOptions): Editor {
  const { definition } = options;
  let previous: readonly DocumentBlock[];
  try {
    previous = initialBlocks.map((value) => readBlock(definition, value));
  } catch (cause) {
    throw AdapterReadError.from(initialBlocks, cause);
  }
  const readDocument = createDocumentReader(definition);

  function onUpdate({
    appendedTransactions,
    editor,
    transaction,
  }: EditorEvents["update"]) {
    // Tiptap also emits update for option-only changes such as setEditable.
    // Those notifications must not normalize content into an edit.
    if (
      !transaction.docChanged &&
      !appendedTransactions.some((item) => item.docChanged)
    )
      return;
    let next: readonly DocumentBlock[];
    let operations: DocumentOperation[];
    try {
      next = readDocument(editor.state.doc);
      operations = diffDocumentSnapshots(previous, next, definition);
    } catch (error) {
      lockEditing(editor, "unsaved");
      onError?.(error);
      return;
    }
    // `onCommit` can edit the document again, which commits from here on.
    previous = next;
    if (operations.length)
      onCommit?.(structuredClone([...next]), structuredClone(operations));
  }

  const { destroy, ...content } = openPrivateDocument(
    definition,
    initialBlocks.length
      ? initialBlocks
      : [firstBlock(definition, createEditorId())],
  );
  const editor = mountEditor({
    ...options,
    ...content,
    onUpdate,
  });
  editor.on("destroy", destroy);
  return editor;
}

/**
 * A shared document that nobody else has. Every editor edits a shared document,
 * so that there is one undo history.
 */
export function openPrivateDocument(
  definition: DocumentDefinition,
  blocks: readonly unknown[],
) {
  const replica = createLiveReplica({ blocks, definition });
  return {
    // The editor shows the content at once. With a mapping, Yjs doesn't draw it
    // a second time.
    collaboration: replica.extension.configure({
      ySyncOptions: { mapping: new Map() },
    }),
    content: encodeBlocks(blocks, compileSchema(definition)).toJSON(),
    destroy: replica.destroy,
  };
}
