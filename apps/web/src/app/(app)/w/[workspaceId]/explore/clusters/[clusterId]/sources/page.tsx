import { notFound } from "next/navigation";
import { z } from "zod/v4";
import { withAuth } from "~/app/_guards/page-guards";
import { SourceContexts } from "~/app/(app)/explore/_components/source-contexts";

export default withAuth(async function SourcePage({
  params,
  searchParams,
}: PageProps<"/w/[workspaceId]/explore/clusters/[clusterId]/sources">) {
  const parsed = z.uuid().safeParse((await params).clusterId);
  const { key } = await searchParams;
  if (!parsed.success || typeof key !== "string" || !key || key.length > 2100)
    notFound();
  return <SourceContexts clusterId={parsed.data} targetKey={key} />;
});
