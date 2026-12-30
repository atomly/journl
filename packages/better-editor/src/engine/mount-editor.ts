import {
  type AnyExtension,
  Editor,
  type EditorEvents,
  getSchema,
} from "@tiptap/core";
import type { AttributeSpec, Schema } from "@tiptap/pm/model";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { clipboardText } from "../serialization/clipboard";
import { copiedSlice } from "../serialization/copied-slice";
import { encodeBlocks } from "../serialization/tiptap";
import type { DocumentDefinition } from "../spec/types";
import { blockDragExtension } from "./block-drag";
import { blockSelectionExtension } from "./block-selection";
import { clipboardPasteExtension } from "./clipboard-paste";
import { editingExtension } from "./commands";
import { compileExtensions, firstBlock } from "./compile";
import { editableExtension } from "./editable";
import { createEditorId } from "./id";
import { identityExtension } from "./identity";
import { listNumberingExtension } from "./list-numbering";
import { meantBlockExtension } from "./meant-block";
import { nativeBlockDragExtension } from "./native-block-drag";
import { readCursor } from "./read-cursor";
import { safeEditorUrl } from "./schema";
import { gapCursorAtEnd } from "./selection";
import { suggestionExtension } from "./suggestions";
import { toggleExtension } from "./toggle";
import { writingExtension } from "./writing-extension";

/** How any editor looks and behaves, whatever it edits. */
export type EditorViewOptions = {
  element: HTMLElement;
  /** Views and plugins. They cannot change what the definition stores. */
  extensions?: readonly AnyExtension[];
  /** HTML attributes of the editable element. */
  attributes?: Record<string, string>;
  /** True unless you set it to false. */
  editable?: boolean;
  /** Opens a link that someone double-clicked. */
  openLink?: (href: string) => void;
};

type Content =
  | {
      blocks: readonly unknown[];
      onUpdate(event: EditorEvents["update"]): void;
      collaboration?: undefined;
    }
  | {
      /** Binds the editor to a shared document. */
      collaboration: AnyExtension;
      blocks?: undefined;
      onUpdate?: undefined;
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

/** Create the Tiptap editor behind every view, for local or shared content. */
export function mountEditor({
  attributes = {},
  definition,
  editable = true,
  element,
  extensions = [],
  openLink,
  ...content
}: EditorViewOptions & { definition: DocumentDefinition } & Content): Editor {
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
  const { blocks, collaboration } = content;
  if (collaboration) schemaExtensions.push(collaboration);
  const editor = new Editor({
    ...(blocks && {
      content: encodeBlocks(
        blocks.length ? blocks : [firstBlock(definition, createEditorId())],
        schema,
      ).toJSON(),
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
        keydown: (view, event) => {
          if (view.composing || event.isComposing || event.keyCode === 229)
            return true;
          readCursor(view);
          return false;
        },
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
      transformCopied: copiedSlice,
    },
    element,
    enableContentCheck: true,
    extensions: [
      ...schemaExtensions,
      editableExtension,
      blockDragExtension,
      meantBlockExtension,
      clipboardPasteExtension(() => createEditorId()),
      editingExtension(() => createEditorId(), { history: !collaboration }),
      writingExtension(() => createEditorId()),
      suggestionExtension(() => createEditorId()),
      identityExtension(() => createEditorId()),
      toggleExtension,
      blockSelectionExtension,
      nativeBlockDragExtension,
      listNumberingExtension,
    ],
    onBeforeCreate: ({ editor }) => {
      // Check the flattened list so bundles cannot add a second write path.
      const bindings = editor.extensionManager.extensions.filter(
        (item) => item.name === "collaboration",
      );
      if (bindings.length > 1 || bindings[0] !== collaboration)
        throw new TypeError(
          "Remove collaboration from extensions. Use createCollaborativeEditor instead.",
        );
      checkMountedSchema(schema, editor.schema);
    },
    ...(content.onUpdate && { onUpdate: content.onUpdate }),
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
  return editor;
}
