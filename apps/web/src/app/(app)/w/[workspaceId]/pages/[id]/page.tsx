import { notFound } from "next/navigation";
import { DynamicPageEditor } from "~/app/(app)/pages/_components/page-editor.dynamic";
import { PageShell } from "~/app/(app)/pages/_components/page-shell";
import { UnreadablePage } from "~/app/(app)/pages/_components/unreadable-page";
import { getSession } from "~/auth/server";
import { api } from "~/trpc/server";
import { redirectMovedItem } from "~/workspaces/legacy-page";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id, workspaceId } = await params;
  const [page, session] = await Promise.all([
    api.pages.getById({ id }),
    getSession(),
  ]);
  if (!session) notFound();
  if (!page)
    return redirectMovedItem("pages", id, workspaceId, await searchParams);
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
