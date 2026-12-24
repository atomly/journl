import { notFound } from "next/navigation";
import { DynamicPageEditor } from "~/app/(app)/pages/_components/page-editor.dynamic";
import { PageShell } from "~/app/(app)/pages/_components/page-shell";
import { UnreadablePage } from "~/app/(app)/pages/_components/unreadable-page";
import { getSession } from "~/auth/server";
import { workspaceApi } from "~/trpc/server";
import { redirectToMovedItem } from "~/workspaces/routes";

export default async function Page({
  params,
}: PageProps<"/w/[workspaceId]/pages/[pageId]">) {
  const { pageId: id, workspaceId } = await params;
  const [page, session] = await Promise.all([
    workspaceApi(workspaceId).pages.getById({ id }),
    getSession(),
  ]);
  if (!session) notFound();
  if (!page) return redirectToMovedItem("pages", id);
  return (
    <PageShell page={{ id }}>
      {page.document ? (
        <DynamicPageEditor
          key={`${session.user.id}:${id}`}
          page={{ ...page, document: page.document }}
        />
      ) : (
        <UnreadablePage title={page.title} />
      )}
    </PageShell>
  );
}
