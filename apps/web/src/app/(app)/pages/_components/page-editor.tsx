"use client";

import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import type { Page } from "@acme/db/schema";
import type { Editor } from "@tiptap/core";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";
import { DocumentNotice } from "~/components/editor/document-notices";
import type { DocumentSource } from "~/components/editor/document-session";
import type { PageTitleWrite } from "~/components/editor/page-title-write";
import { useDocumentSession } from "~/components/editor/use-document-session";
import { usePageTitle } from "~/components/editor/use-page-title";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { documentProtocol } from "~/documents/protocol";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { PageSkeleton } from "./page-skeleton";
import { PageTitleTextarea } from "./page-title-textarea";

/** A page: its title, its document and the notes that link to it. */
export function PageEditor({ page }: { page: Page }) {
  const { id, document_id: documentId } = page;
  const title = usePageTitle(page);
  const source = useMemo<DocumentSource>(
    () => ({
      href: `/pages/${id}`,
      id: `page:${id}`,
      open: (api) =>
        api.document.open.mutate({ documentId, protocol: documentProtocol }),
    }),
    [documentId, id],
  );
  const live = useDocumentSession(source, {
    event(event) {
      if (event.type === "title")
        title.receive({ title: event.title, updated_at: event.updatedAt });
    },
  });
  const extensions = useMemo(
    () => (live.doc ? [live.doc.extension] : []),
    [live.doc],
  );
  const editor = useRef<Editor>(undefined);
  useAgentPageView(id, title);

  if (!live.doc && live.status === "connecting") return <PageSkeleton />;

  const heading = (
    <div data-editor-heading className="flex items-start gap-3">
      <PageTitleTextarea
        write={title}
        page={page}
        className="min-w-0 flex-1 py-2"
      />
      <ExploreNoteLink documentId={documentId} />
    </div>
  );

  return (
    <section className="flex min-w-0 flex-none flex-col gap-4">
      <DocumentNotice
        status={live.status}
        issue={live.issue}
        canDiscard={live.canDiscard}
        onDiscard={live.discard}
        onReload={() => window.location.reload()}
      />
      {live.doc ? (
        <div
          className="flex flex-1 flex-col pb-52"
          data-page-writing-canvas=""
          onPointerDown={(event) =>
            focusEmptyEditor(event, editor.current, "[data-page-backlinks]")
          }
        >
          <ConnectedDocumentEditor
            agentEditorId={`page:${id}`}
            writer={live.writer}
            showToolbar
            editable={live.status === "ready"}
            extensions={extensions}
            initialBlocks={undefined}
            onReady={(instance) => {
              editor.current = instance;
            }}
          >
            {heading}
          </ConnectedDocumentEditor>
          <div data-page-backlinks>
            <ReferenceBacklinks documentId={documentId} />
          </div>
        </div>
      ) : (
        heading
      )}
    </section>
  );
}

/** Tell the assistant which page is open, by its current title. */
function useAgentPageView(id: string, write: PageTitleWrite) {
  const { setView } = useJournlAgent();
  const readTitle = () => write.getSnapshot().title;
  const title = useSyncExternalStore(write.subscribe, readTitle, readTitle);
  useEffect(() => {
    setView({ id, name: "page", title });
  }, [id, setView, title]);
  useEffect(() => () => setView({ name: "other" }), [setView]);
}
