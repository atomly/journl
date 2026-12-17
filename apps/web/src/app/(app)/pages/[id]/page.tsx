import { notFound } from "next/navigation";
import { getSession } from "~/auth/server";
import { api } from "~/trpc/server";
import { DynamicPageEditor } from "../_components/page-editor.dynamic";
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
  if (!page || !session) notFound();
  return (
    <PageShell page={{ id }}>
      <DynamicPageEditor key={`${session.user.id}:${id}`} page={page} />
    </PageShell>
  );
}
