"use client";
import "./reference.css";

import { atomSelectionPlugin } from "@acme/better-editor/engine/atom-selection";
import { createSyntaxHighlighting } from "@acme/better-editor/engine/code-block";
import type { CollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { dropCursorExtension } from "@acme/better-editor/engine/drop-cursor";
import type { EditorCommit } from "@acme/better-editor/engine/editor";
import { documentExtensions } from "@acme/better-editor/engine/schema";
import {
  defaultSlashItems,
  type SlashItemSource,
} from "@acme/better-editor/engine/slash-items";
import { BlockHandle } from "@acme/better-editor/ui/block-handle";
import { blockPresentationExtensions } from "@acme/better-editor/ui/block-presentation";
import { createCodeBlockPresentation } from "@acme/better-editor/ui/code-block";
import { EditorContextMenu } from "@acme/better-editor/ui/context-menu";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useHandleVisibility } from "@acme/better-editor/ui/handle-visibility";
import { SlashMenu } from "@acme/better-editor/ui/slash-menu";
import { TableControls } from "@acme/better-editor/ui/table-controls-root";
import { tablePresentationExtensions } from "@acme/better-editor/ui/table-presentation";
import { useBetterEditor } from "@acme/better-editor/ui/use-better-editor";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import type { ReferenceClient } from "@acme/references";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import { useIsMobile } from "@acme/ui/use-mobile";
import type { AnyExtension, Editor } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { cn } from "cn";
import { common } from "lowlight";
import { useContext, useMemo, useRef } from "react";
import { BlockActions } from "./block-actions";
import type { DocumentEditorServices } from "./document-editor-services";
import { BlockMenuContent, DocumentToolbar } from "./document-toolbar";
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

/** Owns a mounted view, never the unsaved edits or their save queue. */
type DocumentEditorProps = {
  shared?: CollaborativeDocument<typeof journlDocument>;
  initialBlocks: readonly DocumentBlock[] | undefined;
  onCommit?: EditorCommit<typeof journlDocument>;
  extensions?: readonly AnyExtension[];
  className?: string;
  children?: React.ReactNode;
  afterContent?: React.ReactNode;
  references?: ReferenceClient;
  services?: DocumentEditorServices;
  editable?: boolean;
  showToolbar?: boolean;
  resetKey?: string | number;
  onReady?: (editor: Editor) => void;
  slashMenu?: React.ReactNode;
  slashItems?: SlashItemSource;
};
export function DocumentEditor({ references, ...props }: DocumentEditorProps) {
  const parent = useContext(ReferenceClientContext);
  return (
    <ReferenceClientContext.Provider value={references ?? parent}>
      <EditorView {...props} />
    </ReferenceClientContext.Provider>
  );
}
function EditorView({
  shared,
  initialBlocks,
  onCommit,
  extensions: extraExtensions,
  className,
  children,
  afterContent,
  editable = Boolean(onCommit),
  showToolbar = editable,
  resetKey,
  onReady,
  slashMenu,
  slashItems = defaultSlashItems(),
  services,
}: DocumentEditorProps) {
  const mobile = useIsMobile();
  const references = useContext(ReferenceClientContext);
  const resolveUrl: ReferenceClient["resolveUrl"] =
    references?.resolveUrl ?? (async () => ({ items: [] }));
  const lookup = useRef({
    normalizeUrl: services?.normalizeReferenceUrl,
    resolveUrl,
  });
  lookup.current = {
    normalizeUrl: services?.normalizeReferenceUrl,
    resolveUrl,
  };
  const referenceViews = useReferenceViews();
  const extensions = useMemo(
    () => [
      Extension.create({
        addProseMirrorPlugins: () => [atomSelectionPlugin()],
        name: "journlReferenceSelection",
      }),
      referencePaste(() => lookup.current),
      ...tablePresentationExtensions(),
      highlighting.extension,
      ...blockPresentationExtensions(),
      dropCursorExtension.configure({ color: "var(--ring)", width: 2 }),
      ...documentExtensions()
        .filter((extension) => extension.name === "codeBlock")
        .map((extension) => extension.extend(codePresentation)),
      referenceViews.extension,
      ...(extraExtensions ?? []),
    ],
    [extraExtensions, referenceViews.extension],
  );
  const { editor, error, host, configurationError } = useBetterEditor<
    typeof journlDocument
  >({
    editable,
    extensions,
    ...(shared
      ? { shared }
      : {
          definition: journlDocument,
          initialBlocks: initialBlocks ?? [],
          onCommit,
        }),
    onReady,
    openLink: services?.openLink,
    resetKey,
    slashItems: [],
  });
  const handlesVisible = useHandleVisibility(editor);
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
      {(error || configurationError) && (
        <Alert variant="destructive">
          <AlertTitle>
            {error
              ? "This document can’t be edited safely"
              : "The editor couldn’t switch to the new settings"}
          </AlertTitle>
          <AlertDescription>
            {editor
              ? "Copy any unsaved text before reopening this document."
              : "Try reopening this document. If it still won’t open, contact support."}
          </AlertDescription>
        </Alert>
      )}
      <EditorContent
        ref={host}
        editor={editor}
        className="better-editor-tiptap-host min-h-32"
      />
      {afterContent}
      {showToolbar && (
        <div className="journl-editor-toolbar-row" inert={!editable}>
          {editor && !error && (mobile || editable) && (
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
        store={referenceViews}
        renderEmbeddedContent={(blocks) => (
          <DocumentEditor
            initialBlocks={blocks}
            references={references ?? undefined}
            services={services}
            editable={false}
          />
        )}
      />
      {editable && !error && (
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
