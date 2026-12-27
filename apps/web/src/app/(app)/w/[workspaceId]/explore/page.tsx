import { withAuth } from "~/app/_guards/page-guards";
import { ExploreOverview } from "~/app/(app)/explore/_components/explore-overview";

export default withAuth(function ExplorePage() {
  return <ExploreOverview />;
});
