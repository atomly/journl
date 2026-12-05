import { notFound } from "next/navigation";
import { getSession } from "~/auth/server";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { canEnablePageCollaboration, env } from "~/env";
import { api } from "~/trpc/server";
import { DynamicCollaborativePage } from "../_components/collaborative-page.dynamic";
import { EnableCollaborationButton } from "../_components/enable-collaboration-button";
import { DynamicPageEditor } from "../_components/page-editor.dynamic";
import { PageShell } from "../_components/page-shell";
import { PageTitleTextarea } from "../_components/page-title-textarea";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ collaboration?: string }>;
}) {
  const { id } = await params;

  const page = await api.pages.getById({ id });

  if (!page) {
    notFound();
  }

  const { collaboration } = await searchParams;
  if (
    page.collaboration_enabled ||
    (canEnablePageCollaboration() && collaboration === "1")
  ) {
    const session = await getSession();
    return (
      <PageShell page={{ id }}>
        <DynamicCollaborativePage
          canManageAccess={session?.user.id === page.user_id}
          key={id}
          page={page}
          scriptedAgentEnabled={env.NODE_ENV !== "production"}
        />
      </PageShell>
    );
  }

  const { blocks, ...pageDetails } = page;

  return (
    <PageShell
      page={{
        id,
      }}
    >
      <DynamicPageEditor page={pageDetails} initialBlocks={blocks}>
        <div data-editor-heading className="flex items-start gap-3">
          <PageTitleTextarea
            page={{
              id: page.id,
              node_id: page.node_id,
              parent_node_id: page.parent_node_id,
              title: page.title,
            }}
            className="min-w-0 flex-1 py-2"
          />
          <EnableCollaborationButton pageId={id} />
          <ExploreNoteLink documentId={page.document_id} />
        </div>
      </DynamicPageEditor>
    </PageShell>
  );
}
