"use client";

import type { Page } from "@acme/db/schema";
import { useMemo } from "react";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";
import { PageEditorDraftContext } from "~/components/editor/page-drafts-provider";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { PageTitleTextarea } from "./page-title-textarea";
import {
  type SharedDocument,
  useCollaborativePage,
} from "./use-collaborative-page";

function SharedEditor({
  children,
  shared,
  editable,
}: {
  children: React.ReactNode;
  shared: SharedDocument;
  editable: boolean;
}) {
  const extensions = useMemo(() => [shared.extension], [shared]);
  return (
    <div data-page-writing-canvas="">
      <ConnectedDocumentEditor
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
  autoEnable,
  page,
  scriptedAgentEnabled,
}: {
  autoEnable: boolean;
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
    unreadableDraft,
    titleDraft,
  } = useCollaborativePage({ autoEnable, page });
  const { title } = page;
  const statusText = {
    conflict: "Editing paused. Your draft is available to download.",
    connecting: "Syncing…",
    offline: "Offline. Edits are paused.",
    ready: "Live",
    reload: "Reload to update the editor.",
  }[status];

  return (
    <section className="mx-auto w-full max-w-3xl space-y-4 p-6">
      {!shared && <h1 className="font-semibold text-2xl">{title}</h1>}
      {active ? (
        <>
          <p role="status">{statusText}</p>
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
              shared={shared}
              editable={status === "ready"}
            >
              <PageEditorDraftContext.Provider value={titleDraft}>
                <div data-editor-heading className="flex items-start gap-3">
                  <PageTitleTextarea
                    page={page}
                    className="min-w-0 flex-1 py-2"
                  />
                  <ExploreNoteLink documentId={page.document_id} />
                </div>
              </PageEditorDraftContext.Provider>
            </SharedEditor>
          )}
        </>
      ) : autoEnable ? (
        notice ? (
          <>
            <p role="alert">{notice}</p>
            <button type="button" onClick={() => void enable()}>
              Retry collaboration
            </button>
          </>
        ) : (
          <p role="status">Syncing…</p>
        )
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
