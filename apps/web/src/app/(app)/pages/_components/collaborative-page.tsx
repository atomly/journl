"use client";

import type { Page } from "@acme/db/schema";
import { useMemo } from "react";
import type { CollaborativeEditSession } from "~/ai/client/document-edit-session";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";
import { PageEditorDraftContext } from "~/components/editor/page-drafts-provider";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { PageEditorAccess } from "./page-editor-access";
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
  editable,
}: {
  children: React.ReactNode;
  shared: SharedDocument;
  pageId: string;
  writer: CollaborativeEditSession;
  editable: boolean;
}) {
  const extensions = useMemo(() => [shared.extension], [shared]);
  return (
    <div data-page-writing-canvas="">
      <ConnectedDocumentEditor
        agentEditorId={`page:${pageId}`}
        collaborativeWriter={writer}
        editable={editable}
        extensions={extensions}
        initialBlocks={undefined}
        tableDragToExtend={false}
      >
        {children}
      </ConnectedDocumentEditor>
    </div>
  );
}

export function CollaborativePage({
  canManageAccess,
  page,
  scriptedAgentEnabled,
}: {
  canManageAccess: boolean;
  page: Page;
  scriptedAgentEnabled: boolean;
}) {
  const {
    active,
    busy,
    controls,
    enable,
    generation,
    lastAgent,
    notice,
    proposal,
    reopen,
    shared,
    status,
    streamConnected,
    unreadableDraft,
    titleDraft,
    writer,
  } = useCollaborativePage({ page });
  const { id: pageId, title } = page;
  const statusText = {
    conflict: "Editing paused. Your draft is available to download.",
    connecting: "Syncing…",
    offline: "Offline. Edits are paused.",
    ready: streamConnected ? "Live" : "Reconnecting live updates…",
    reload: "Reload to update the editor.",
  }[status];

  return (
    <section className="mx-auto w-full max-w-3xl space-y-4 p-6">
      {!shared && <h1 className="font-semibold text-2xl">{title}</h1>}
      {active ? (
        <>
          <p role="status">{statusText}</p>
          {canManageAccess && <PageEditorAccess pageId={pageId} />}
          <div className="flex flex-wrap gap-4">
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
            {shared && (
              <button
                type="button"
                onClick={() => controls.current?.download()}
              >
                Download draft
              </button>
            )}
            {status === "conflict" && (shared || unreadableDraft) && (
              <button type="button" onClick={reopen}>
                Download draft and reopen saved version
              </button>
            )}
          </div>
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
              writer={writer}
              shared={shared}
              editable={status === "ready"}
            >
              <PageEditorDraftContext.Provider value={titleDraft}>
                <div data-editor-heading className="flex items-start gap-3">
                  {canManageAccess ? (
                    <PageTitleTextarea
                      page={page}
                      className="min-w-0 flex-1 py-2"
                    />
                  ) : (
                    <h1 className="min-w-0 flex-1 py-2">
                      {title || "Untitled"}
                    </h1>
                  )}
                  <ExploreNoteLink documentId={page.document_id} />
                </div>
              </PageEditorDraftContext.Provider>
            </SharedEditor>
          )}
        </>
      ) : (
        <>
          <p>
            Use a test page. Enabling collaboration switches this page to the
            prototype editor.
          </p>
          <button type="button" disabled={busy} onClick={() => void enable()}>
            Enable collaboration
          </button>
          {notice && <p role="alert">{notice}</p>}
        </>
      )}
    </section>
  );
}
