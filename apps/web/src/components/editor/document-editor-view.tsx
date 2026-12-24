"use client";
import "./reference.css";

import { atomSelectionPlugin } from "@acme/better-editor/engine/atom-selection";
import { blockSelectionExtension } from "@acme/better-editor/engine/block-selection";
import { createSyntaxHighlighting } from "@acme/better-editor/engine/code-block";
import type { CollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { dropCursorExtension } from "@acme/better-editor/engine/drop-cursor";
import { documentExtensions } from "@acme/better-editor/engine/schema";
import {
  defaultSlashItems,
  type SlashItemSource,
} from "@acme/better-editor/engine/slash-items";
import { BlockHandle } from "@acme/better-editor/ui/block-handle";
import { BlockMarquee } from "@acme/better-editor/ui/block-marquee";
import { blockPresentationExtensions } from "@acme/better-editor/ui/block-presentation";
import { createCodeBlockPresentation } from "@acme/better-editor/ui/code-block";
import { EditorContextMenu } from "@acme/better-editor/ui/context-menu";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useHandleVisibility } from "@acme/better-editor/ui/handle-visibility";
import { SlashMenu } from "@acme/better-editor/ui/slash-menu";
import { TableControls } from "@acme/better-editor/ui/table-controls-root";
import { tablePresentationExtensions } from "@acme/better-editor/ui/table-presentation";
import { useCollaborativeEditor } from "@acme/better-editor/ui/use-collaborative-editor";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import type { ReferenceClient } from "@acme/references";
import { useIsMobile } from "@acme/ui/use-mobile";
import type { AnyExtension, Editor } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { cn } from "cn";
import { common } from "lowlight";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BlockActions } from "./block-actions";
import type { DocumentEditorServices } from "./document-editor-services";
import { BlockMenuContent, DocumentToolbar } from "./document-toolbar";
import { useDocumentReadError } from "./editor-writes";
import { ReferenceActions } from "./reference-actions";
import { ReferenceClientContext } from "./reference-client";
import { insertTiptapReference } from "./reference-insertion";
import { referencePaste } from "./reference-paste";
import { ReferenceViews, useReferenceViews } from "./reference-views";
import { DocumentTableMenu } from "./table-menu";

const highlighting = createSyntaxHighlighting(common);
const codePresentation = createCodeBlockPresentation({
  languages: highlighting.languages,
});

type ViewProps = {
  extensions?: readonly AnyExtension[];
  className?: string;
  children?: React.ReactNode;
  afterContent?: React.ReactNode;
  services?: DocumentEditorServices;
  /**
   * On phones the toolbar is always there. With `writing` it waits until
   * someone starts writing, for a list with many editors.
   */
  showToolbar?: boolean | "writing";
  onReady?: (editor: Editor) => void;
  slashMenu?: React.ReactNode;
  slashItems?: SlashItemSource;
};
export type DocumentEditorProps = ViewProps & {
  document: CollaborativeDocument<typeof journlDocument>;
  editable: boolean;
};

export type DocumentPreviewProps = ViewProps & {
  blocks: readonly DocumentBlock[];
};

export function DocumentEditor({
  document,
  editable,
  ...props
}: DocumentEditorProps) {
  const { options, ...view } = useDocumentOptions(props);
  const binding = useCollaborativeEditor({ ...options, document, editable });
  return <EditorView {...props} {...view} binding={binding} />;
}

export function DocumentPreview({ blocks, ...props }: DocumentPreviewProps) {
  const { options, ...view } = useDocumentOptions(props);
  const binding = useEditor({
    ...options,
    definition: journlDocument,
    editable: false,
    initialBlocks: blocks,
  });
  return <EditorView {...props} {...view} binding={binding} />;
}

function useDocumentOptions({
  extensions: extraExtensions,
  services,
  onReady,
}: ViewProps) {
  const references = useContext(ReferenceClientContext);
  const resolveUrl: ReferenceClient["resolveUrl"] =
    references?.resolveUrl ?? (async () => ({ items: [] }));
  const lookup = useRef({
    normalizeUrl: services?.normalizeReferenceUrl,
    resolveUrl,
  });
  useLayoutEffect(() => {
    lookup.current = {
      normalizeUrl: services?.normalizeReferenceUrl,
      resolveUrl,
    };
  });
  const referenceViews = useReferenceViews();
  const builtIns = useMemo(
    () => [
      Extension.create({
        addProseMirrorPlugins: () => [atomSelectionPlugin()],
        name: "journlReferenceSelection",
      }),
      referencePaste(() => lookup.current),
      ...tablePresentationExtensions(),
      highlighting.extension,
      ...blockPresentationExtensions(),
      blockSelectionExtension,
      dropCursorExtension.configure({ color: "var(--ring)", width: 2 }),
      ...documentExtensions()
        .filter((extension) => extension.name === "codeBlock")
        .map((extension) => extension.extend(codePresentation)),
      referenceViews.extension,
    ],
    [referenceViews.extension],
  );
  const extensions = useMemo(
    () => (extraExtensions ? [...builtIns, ...extraExtensions] : builtIns),
    [builtIns, extraExtensions],
  );
  return {
    options: { extensions, onReady, openLink: services?.openLink },
    resolveUrl,
    views: referenceViews,
  };
}

function EditorView({
  views,
  resolveUrl,
  binding: { editor, host, error },
  className,
  children,
  afterContent,
  showToolbar = false,
  slashMenu,
  slashItems = defaultSlashItems(),
  services,
}: ViewProps & {
  views: ReturnType<typeof useReferenceViews>;
  resolveUrl: ReferenceClient["resolveUrl"];
  binding: Pick<ReturnType<typeof useEditor>, "editor" | "host" | "error">;
}) {
  const mobile = useIsMobile();
  const unavailable = error?.kind === "read";
  const canEdit = useEditorEditable(editor) && !unavailable;
  useDocumentReadError(
    !unavailable
      ? undefined
      : editor
        ? "Copy any unsaved text before reopening this document."
        : "Try reopening this document. If it still won’t open, contact support.",
  );
  const handlesVisible = useHandleVisibility(editor);
  const [focused, setFocused] = useState(false);
  const started = showToolbar !== "writing" || focused;
  useEffect(() => {
    const onFocus = () => setFocused(true);
    editor?.on("focus", onFocus);
    return () => {
      editor?.off("focus", onFocus);
    };
  }, [editor]);
  return (
    <EditorRoot
      editor={editor}
      onActionError={services?.onActionError}
      className={cn(
        "better-editor-editor-shell min-w-0",
        showToolbar && "flex flex-col",
        className,
      )}
    >
      {children}
      <EditorContent
        ref={host}
        editor={editor}
        className="better-editor-tiptap-host min-h-32"
      />
      {afterContent}
      {showToolbar && (
        <div className="journl-editor-toolbar-row">
          {editor && !unavailable && (mobile ? started : canEdit) && (
            <DocumentToolbar
              services={services}
              editor={editor}
              mode={mobile ? "inline" : "floating"}
              visibility={mobile ? "always" : "selection"}
              insertReference={(url, label, display) => {
                insertTiptapReference(
                  editor.view,
                  url,
                  resolveUrl,
                  label,
                  display,
                  services?.normalizeReferenceUrl,
                );
              }}
            />
          )}
        </div>
      )}
      <ReferenceViews
        maxEmbedDepth={2}
        renderActions={(target) => <ReferenceActions {...target} />}
        store={views}
        renderEmbeddedContent={(blocks) => (
          <DocumentPreview blocks={blocks} services={services} />
        )}
      />
      {canEdit && (
        <>
          {editor && (
            <>
              <BlockHandle
                editor={editor}
                visible={handlesVisible}
                renderMenu={({ editor, blockId }) => (
                  <BlockMenuContent
                    services={services}
                    editor={editor}
                    blockId={blockId}
                  />
                )}
              />
              <BlockMarquee editor={editor} surface="[data-reading-surface]" />
              <TableControls
                editor={editor}
                visible={handlesVisible}
                renderMenu={({ editor, axis }) => (
                  <DocumentTableMenu editor={editor} axis={axis} />
                )}
              />
            </>
          )}
          {slashMenu !== undefined ? (
            slashMenu
          ) : (
            <SlashMenu editor={editor} items={slashItems} />
          )}
          <EditorContextMenu
            editor={editor}
            renderMenu={({ editor, blockId }) => (
              <BlockActions
                services={services}
                editor={editor}
                blockId={blockId}
              />
            )}
          />
        </>
      )}
    </EditorRoot>
  );
}
