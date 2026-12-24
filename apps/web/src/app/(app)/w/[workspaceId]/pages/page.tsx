import { withAuth } from "~/app/_guards/page-guards";
import { PagesView } from "~/app/(app)/pages/_components/pages-view";

export default withAuth(async function PagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tab } = await searchParams;
  return <PagesView tab={tab === "folders" ? "folders" : "pages"} />;
});
