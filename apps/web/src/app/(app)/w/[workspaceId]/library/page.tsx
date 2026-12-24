import { withAuth } from "~/app/_guards/page-guards";
import { LibraryView } from "~/app/(app)/library/_components/library-view";

export default withAuth(async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tab } = await searchParams;
  return <LibraryView tab={tab === "folders" ? "folders" : "all-pages"} />;
});
