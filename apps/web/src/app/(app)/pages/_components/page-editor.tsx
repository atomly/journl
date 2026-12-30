"use client";

import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { blockInAddress } from "@acme/better-editor/engine/block-address";
import { goTo } from "@acme/better-editor/engine/open-note";
import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import type { Page } from "@acme/db/schema";
import type { KnownReferences } from "@acme/references";
import type { Editor } from "@tiptap/core";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { CollaborativeDocumentEditor } from "~/components/editor/collaborative-document-editor";
import type { PageTitleWrite } from "~/components/editor/page-title-write";
import { useDocument } from "~/components/editor/use-document";
import { usePageTitle } from "~/components/editor/use-page-title";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useSamePageLinks } from "~/lib/same-page-links";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { PageTitleTextarea } from "./page-title-textarea";

/** A page: its title, its document and the notes that link to it. */
export function PageEditor({
  page,
}: {
  page: Page & { document: DocumentSnapshot; references?: KnownReferences };
}) {
  const workspaceId = useWorkspaceId();
  const { id, document_id: documentId } = page;
  const title = usePageTitle(page);
  const address = `/w/${workspaceId}/pages/${id}`;
  const { document, editable, writer } = useDocument(page.document, {
    href: address,
    onEvent(event) {
      if (event.type === "title")
        title.receive({ title: event.title, updated_at: event.updatedAt });
    },
  });
  const editor = useRef<Editor>(undefined);
  useAgentPageView(id, title);
  const goToLinkedBlock = (link: string) => {
    const block = blockInAddress(link);
    if (block && editor.current) goTo(editor.current, block);
  };
  useSamePageLinks(goToLinkedBlock);
  useEffect(() => {
    // Someone pasted a link to a block of this page into the address bar.
    const onHashChange = () => goToLinkedBlock(window.location.href);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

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
      <div
        className="flex flex-1 flex-col pb-52"
        data-page-writing-canvas=""
        onPointerDown={(event) =>
          focusEmptyEditor(event, editor.current, "[data-page-backlinks]")
        }
      >
        <CollaborativeDocumentEditor
          address={address}
          agentEditorId={`page:${id}`}
          writer={writer}
          showToolbar
          editable={editable}
          document={document}
          knownReferences={page.references}
          onReady={(instance) => {
            editor.current = instance;
            goToLinkedBlock(window.location.href);
          }}
        >
          {heading}
        </CollaborativeDocumentEditor>
        <div data-page-backlinks>
          <ReferenceBacklinks documentId={documentId} />
        </div>
      </div>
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
