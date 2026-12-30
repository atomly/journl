import { Button } from "@acme/ui/button";
import { useState } from "react";
import { expect, screen, waitFor } from "storybook/test";
import { CrumbSeparator } from "~/components/ui/crumb-separator";
import { WorkspaceCrumb } from "~/workspaces/workspace-menus";
import preview from "../../../../../.storybook/preview";
import {
  CrumbSkeleton,
  CurrentCrumb,
  crumbTrigger,
  RouteMenu,
} from "./header-crumbs";

function Line() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-80 items-center gap-2 text-sm">
      <RouteMenu
        open={open}
        onOpenChange={setOpen}
        label="Trips, show path"
        title="Path"
        trigger={crumbTrigger("Trips")}
      >
        <Button variant="ghost" className="justify-start">
          Trips
        </Button>
        <Button variant="ghost" className="justify-start">
          Packing list
        </Button>
      </RouteMenu>
      <CrumbSeparator />
      <CurrentCrumb>
        Packing list for a long weekend in the mountains
      </CurrentCrumb>
    </div>
  );
}

const meta = preview.meta({ component: Line });

/** A name that doesn't fit is cut off. The rest of the line stays readable. */
export const Closed = meta.story({});

export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Trips, show path" }),
    );
    const title = await screen.findByText("Path");
    await waitFor(() => expect(title).toBeVisible());
  },
});

/** The workspace is always known. The page's name waits for its folders. */
export const Loading = meta.story({
  render: () => (
    <div className="flex w-80 items-center gap-2 text-[13px]">
      <WorkspaceCrumb
        item={{ icon: "House", id: "personal", name: "Personal" }}
      />
      <CrumbSeparator />
      <CrumbSkeleton />
    </div>
  ),
});
