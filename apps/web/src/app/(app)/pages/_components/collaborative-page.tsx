"use client";

import type { Page } from "@acme/db/schema";
import type { Editor } from "@tiptap/core";
import { useMemo, useRef } from "react";
import type { CollaborativeEditSession } from "~/ai/client/document-edit-session";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";
import { PageEditorDraftContext } from "~/components/editor/page-drafts-provider";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { PageSkeleton } from "./page-skeleton";
import { PageTitleTextarea } from "./page-title-textarea";
import {
  type SharedDocument,
  useCollaborativePage,
} from "./use-collaborative-page";

function SharedEditor({
  children,
  shared,
  pageId,
  writer,
  backlinksDocumentId,
  editable,
}: {
  children: React.ReactNode;
  shared: SharedDocument;
  pageId: string;
  writer: CollaborativeEditSession;
  backlinksDocumentId?: string;
  editable: boolean;
}) {
  const editor = useRef<Editor | null>(null);
  const extensions = useMemo(() => [shared.extension], [shared]);
  return (
    <div
      className="flex flex-1 flex-col pb-52"
      data-page-writing-canvas=""
      onPointerDown={(event) => {
        const current = editor.current;
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          !event.isPrimary ||
          !current ||
          current.isDestroyed ||
          !current.isEditable ||
          !(event.target instanceof Element) ||
          event.target.closest(
            'a,button,input,textarea,select,[contenteditable],[role="button"],[data-tiptap-controls],[data-page-backlinks]',
          ) ||
          !current.isEmpty
        )
          return;
        current.commands.focus("start");
      }}
    >
      <ConnectedDocumentEditor
        agentEditorId={`page:${pageId}`}
        collaborativeWriter={writer}
        showToolbar
        editable={editable}
        extensions={extensions}
        initialBlocks={undefined}
        onReady={(instance) => {
          editor.current = instance;
        }}
      >
        {children}
      </ConnectedDocumentEditor>
      {backlinksDocumentId && (
        <div data-page-backlinks>
          <ReferenceBacklinks documentId={backlinksDocumentId} />
        </div>
      )}
    </div>
  );
}

export function CollaborativePage({
  isOwner,
  page,
  scriptedAgentEnabled,
}: {
  isOwner: boolean;
  page: Page;
  scriptedAgentEnabled: boolean;
}) {
  const {
    busy,
    controls,
    generation,
    lastAgent,
    notice,
    proposal,
    reopen,
    shared,
    status,
    unreadableDraft,
    titleDraft,
    writer,
  } = useCollaborativePage({ page });
  const { id: pageId, title } = page;
  if (!shared && status === "connecting") return <PageSkeleton />;
  const canRecover =
    status === "conflict" &&
    (unreadableDraft !== undefined || (busy && shared));
  const statusText = {
    conflict: canRecover
      ? "Editing paused. Your draft is available to download."
      : "Editing paused.",
    connecting: null,
    offline: "Offline. Edits are paused.",
    ready: null,
    reload: "Reload to update the editor.",
  }[status];

  return (
    <section className="flex min-w-0 flex-none flex-col gap-4">
      {!shared && <h1 className="font-semibold text-2xl">{title}</h1>}

      {statusText && (
        <p data-workspace-section role="status">
          {statusText}
        </p>
      )}
      {notice && <p role="alert">{notice}</p>}
      {proposal && (
        <div>
          <p>Agent proposal for review</p>
          <blockquote>{proposal}</blockquote>
        </div>
      )}
      {shared && (
        <SharedEditor
          key={generation}
          pageId={pageId}
          backlinksDocumentId={isOwner ? page.document_id : undefined}
          writer={writer}
          shared={shared}
          editable={status === "ready"}
        >
          <PageEditorDraftContext.Provider value={titleDraft}>
            <div data-editor-heading className="flex items-start gap-3">
              {isOwner ? (
                <PageTitleTextarea
                  page={page}
                  className="min-w-0 flex-1 py-2"
                />
              ) : (
                <h1 className="min-w-0 flex-1 py-2">{title || "Untitled"}</h1>
              )}
              {isOwner && <ExploreNoteLink documentId={page.document_id} />}
            </div>
          </PageEditorDraftContext.Provider>
        </SharedEditor>
      )}
      {(scriptedAgentEnabled || lastAgent || canRecover) && (
        <div data-workspace-section className="flex flex-wrap gap-4">
          {scriptedAgentEnabled && (
            <button
              type="button"
              disabled={status !== "ready" || busy}
              onClick={() => controls.current?.runAgent()}
            >
              Run scripted agent
            </button>
          )}
          {lastAgent && (
            <button
              type="button"
              disabled={status !== "ready" || busy}
              onClick={() => controls.current?.runAgent(lastAgent)}
            >
              Undo agent edit
            </button>
          )}
          {canRecover && (
            <button type="button" onClick={reopen}>
              Download draft and reopen saved version
            </button>
          )}
        </div>
      )}
    </section>
  );
}
