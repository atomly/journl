import { notFound } from "next/navigation";
import { getSession } from "~/auth/server";
import { env } from "~/env";
import { api } from "~/trpc/server";
import { DynamicCollaborativePage } from "../_components/collaborative-page.dynamic";
import { PageShell } from "../_components/page-shell";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [page, session] = await Promise.all([
    api.pages.getById({ id }),
    getSession(),
  ]);
  if (!page) notFound();
  return (
    <PageShell page={{ id }}>
      <DynamicCollaborativePage
        key={id}
        page={page}
        canManageAccess={session?.user.id === page.user_id}
        scriptedAgentEnabled={env.NODE_ENV !== "production"}
      />
    </PageShell>
  );
}
