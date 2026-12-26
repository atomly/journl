"use client";
import type { KnownReferences } from "@acme/references";
import { toast } from "@acme/ui/toast";
import { cn } from "cn";
import { useEffect, useMemo, useState } from "react";
import type { DocumentEditorServices } from "./document-editor-services";
import {
  DocumentEditor,
  type DocumentEditorProps,
} from "./document-editor-view";
import "./document-editor.css";
import type { Editor } from "@tiptap/core";
import type {
  DocumentEditSession,
  DocumentWriter,
} from "~/ai/client/document-edit-session";
import type { JournlAgentContext } from "~/ai/mastra/agents/journl-agent-context";
import { useMentionedNames } from "~/components/references/use-mentioned-names";
import { useReferenceClient } from "~/components/references/use-reference-client";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { noteCommands } from "./block-commands";
import { DocumentWritingStatus } from "./document-writing-status";
import { NoteLinkMenu } from "./note-link-menu";
import { createNoteLinks } from "./note-links";
import {
  KnownReferencesContext,
  ReferenceClientContext,
} from "./reference-client";
import { SelectionQuoteAction } from "./selection-quote";

export function CollaborativeDocumentEditor({
  knownReferences,
  revealLinkedBlock = true,
  ...props
}: DocumentEditorProps & {
  agentEditorId?: JournlAgentContext["activeEditors"][number];
  /** What the notes in it are called, so that they show with their names. */
  knownReferences?: KnownReferences;
  /** Go to the block in the address, if this document has it. On by default. */
  revealLinkedBlock?: boolean;
  /** Lets the assistant save whole-document edits on the server. */
  writer?: DocumentWriter;
}) {
  const references = useReferenceClient();
  useMentionedNames(props.document.id);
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
      <KnownReferencesContext.Provider value={knownReferences}>
        <DocumentEditor
          slashItems={noteCommands}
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
      </KnownReferencesContext.Provider>
      {/* App-owned affordance driven by the editor's exposed selection state. */}
      {instance ? <SelectionQuoteAction editor={instance} /> : null}
      {instance ? (
        <NoteLinkMenu
          documentId={props.document.id}
          editor={instance}
          keys={noteLinks.keys}
        />
      ) : null}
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
