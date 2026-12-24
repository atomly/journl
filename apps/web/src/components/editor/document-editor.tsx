"use client";
import { toast } from "@acme/ui/toast";
import { cn } from "cn";
import { useEffect, useMemo, useState } from "react";
import type { DocumentEditorServices } from "./document-editor-services";
import {
  DocumentEditor,
  type DocumentEditorProps,
  DocumentPreview,
  type DocumentPreviewProps,
} from "./document-editor-view";
import "./document-editor.css";
import type { Editor } from "@tiptap/core";
import type {
  DocumentEditSession,
  DocumentWriter,
} from "~/ai/client/document-edit-session";
import type { JournlAgentContext } from "~/ai/mastra/agents/journl-agent-context";
import { useReferenceClient } from "~/components/references/use-reference-client";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { DocumentWritingStatus } from "./document-writing-status";
import { NoteLinkMenu } from "./note-link-menu";
import { createNoteLinks } from "./note-links";
import { ReferenceClientContext } from "./reference-client";
import { SelectionQuoteAction } from "./selection-quote";

type LinkedBlockProps = {
  /** Go to the block in the address, if this document has it. On by default. */
  revealLinkedBlock?: boolean;
};

export function ConnectedDocumentEditor({
  revealLinkedBlock = true,
  ...props
}: DocumentEditorProps &
  LinkedBlockProps & {
    agentEditorId?: JournlAgentContext["activeEditors"][number];
    /** Lets the assistant save whole-document edits on the server. */
    writer?: DocumentWriter;
    /** The note being edited, which `@` leaves out of its suggestions. */
    documentId?: string;
  }) {
  const references = useReferenceClient();
  const { registerEditor } = useJournlAgent();
  const [mounted, setMounted] = useState<{
    document: DocumentEditorProps["document"];
    editor: Editor;
  }>();
  const instance =
    mounted?.document === props.document ? mounted.editor : undefined;
  const [session, setSession] = useState<DocumentEditSession>();
  useEffect(() => {
    if (!instance || !props.agentEditorId) return;
    const binding = registerEditor(props.agentEditorId, instance, props.writer);
    setSession(binding.session);
    return () => {
      binding.dispose();
      setSession(undefined);
    };
  }, [instance, props.agentEditorId, props.writer, registerEditor]);
  const services = useDocumentServices(props.services);
  const [noteLinks] = useState(createNoteLinks);
  const [extensions] = useState(() => [
    ...(props.extensions ?? []),
    noteLinks.extension,
  ]);
  return (
    <ReferenceClientContext.Provider value={references ?? null}>
      <DocumentEditor
        {...props}
        className={cn("journl-document-editor", props.className)}
        afterContent={
          instance && session ? (
            <DocumentWritingStatus session={session} />
          ) : undefined
        }
        extensions={extensions}
        services={services}
        onReady={(editor) => {
          setMounted({ document: props.document, editor });
          if (revealLinkedBlock) goToLinkedBlock(editor);
          props.onReady?.(editor);
        }}
      />
      {/* App-owned affordance driven by the editor's exposed selection state. */}
      {instance ? <SelectionQuoteAction editor={instance} /> : null}
      {instance ? (
        <NoteLinkMenu
          documentId={props.documentId}
          editor={instance}
          keys={noteLinks.keys}
        />
      ) : null}
    </ReferenceClientContext.Provider>
  );
}

export function ConnectedDocumentPreview({
  revealLinkedBlock = true,
  ...props
}: DocumentPreviewProps & LinkedBlockProps) {
  const references = useReferenceClient();
  const services = useDocumentServices(props.services);
  return (
    <ReferenceClientContext.Provider value={references ?? null}>
      <DocumentPreview
        {...props}
        className={cn("journl-document-editor", props.className)}
        services={services}
        onReady={(editor) => {
          if (revealLinkedBlock) goToLinkedBlock(editor);
          props.onReady?.(editor);
        }}
      />
    </ReferenceClientContext.Provider>
  );
}

function goToLinkedBlock(editor: Editor) {
  const targetId = new URLSearchParams(window.location.hash.slice(1)).get(
    "block",
  );
  if (targetId) {
    const target = Array.from(
      editor.view.dom.querySelectorAll<HTMLElement>("[data-block-id]"),
    ).find((item) => item.dataset.blockId === targetId);
    target?.scrollIntoView({ block: "center" });
    target?.classList.add("reference-target-highlight");
  }
}

function useDocumentServices(services?: DocumentEditorServices) {
  return useMemo<DocumentEditorServices>(
    () => ({
      getBlockUrl: (id) => {
        const url = new URL(window.location.href);
        url.hash = new URLSearchParams({ block: id }).toString();
        return url.href;
      },
      normalizeReferenceUrl: (url) => new URL(url, window.location.origin).href,
      onActionError: () =>
        toast.add({
          description: "Could not copy the block link. Please try again.",
          priority: "high",
          type: "error",
        }),
      openLink: (href) => {
        window.open(href, "_blank", "noopener,noreferrer");
      },
      ...services,
    }),
    [services],
  );
}
