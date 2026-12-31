import {
  type AnyExtension,
  Editor,
  type EditorEvents,
  getSchema,
  type JSONContent,
} from "@tiptap/core";
import type { AttributeSpec, Schema } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { clipboardText } from "../serialization/clipboard";
import { copiedSlice } from "../serialization/copied-slice";
import type { DocumentDefinition } from "../spec/types";
import { blockDragExtension } from "./block-drag";
import { blockOutlineExtension } from "./block-outline";
import { blockSelectionExtension } from "./block-selection";
import { clipboardPasteExtension } from "./clipboard-paste";
import { gapCursorExtension } from "./commands";
import { compileExtensions } from "./compile";
import { editableExtension } from "./editable";
import { createEditorId } from "./id";
import { identityExtension } from "./identity";
import { keysExtension, writeBehindBlocks } from "./keys";
import { listNumberingExtension } from "./list-numbering";
import { meantBlockExtension } from "./meant-block";
import { forgetPress, keepPress, notePress, readCursor } from "./read-cursor";
import { safeEditorUrl } from "./schema";
import { nearestCursor } from "./selection";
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

type Content = {
  /** Binds the editor to a shared document. */
  collaboration: AnyExtension;
  /** What the shared document says, if it doesn't show that by itself. */
  content?: JSONContent;
  onUpdate?(event: EditorEvents["update"]): void;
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

/** Create the Tiptap editor behind every view. */
export function mountEditor({
  attributes = {},
  collaboration,
  content,
  definition,
  editable = true,
  element,
  extensions = [],
  onUpdate,
  openLink,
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
  const editor = new Editor({
    ...(content && { content }),
    editable,
    editorProps: {
      attributes,
      clipboardTextSerializer: (slice) => clipboardText(slice.content),
      handleDOMEvents: {
        blur: (view) => {
          forgetPress(view);
          return false;
        },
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
        focus: (view) => {
          keepPress(view);
          return false;
        },
        keydown: (view, event) => {
          if (view.composing || event.isComposing) return true;
          // A key that an input method takes. A phone doesn't name it, and it
          // can be a deletion.
          if (event.keyCode === 229) {
            if (event.key !== "Unidentified")
              writeBehindBlocks(view, createEditorId);
            return true;
          }
          readCursor(view);
          if (view.state.selection instanceof TextSelection) notePress(view);
          return false;
        },
        mousedown: (view) => {
          notePress(view);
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
      ...selected.values(),
      collaboration,
      editableExtension,
      blockDragExtension,
      meantBlockExtension,
      clipboardPasteExtension(() => createEditorId()),
      gapCursorExtension,
      writingExtension(() => createEditorId()),
      keysExtension(() => createEditorId()),
      suggestionExtension(),
      identityExtension(() => createEditorId()),
      toggleExtension,
      blockSelectionExtension,
      blockOutlineExtension,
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
    ...(onUpdate && { onUpdate }),
  });
  const { selection, tr } = editor.state;
  if (!selection.$from.parent.isTextblock) {
    const start = nearestCursor(selection.$from);
    if (start) editor.view.dispatch(tr.setSelection(start));
  }
  return editor;
}
