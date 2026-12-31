import { type ComponentProps, useState } from "react";
import { expect, screen, waitFor } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { type RecentFilter, RecentNotesFilter } from "./recent-notes-filter";

function Filter(
  props: Omit<ComponentProps<typeof RecentNotesFilter>, "onChange">,
) {
  const [filter, setFilter] = useState<RecentFilter>(props);
  return (
    <RecentNotesFilter
      {...filter}
      onChange={(next) => setFilter((old) => ({ ...old, ...next }))}
    />
  );
}

const meta = preview.meta({
  args: { sort: "latest", unlinkedOnly: false },
  component: Filter,
});

export const Sort = meta.story({
  play: async ({ canvas, userEvent }) => {
    const sort = canvas.getByRole("combobox", { name: "Sort recent notes" });
    await expect(sort).toHaveTextContent("Newest first");
    await userEvent.click(sort);
    await userEvent.click(
      await screen.findByRole("option", { name: "Oldest first" }),
    );
    await expect(sort).toHaveTextContent("Oldest first");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  },
});

/** The heading says that some notes are left out. */
export const UnlinkedOnly = meta.story({
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole("heading", { name: "Recent notes" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Unlinked only" }),
    );
    await expect(
      canvas.getByRole("heading", { name: "Unlinked notes" }),
    ).toBeVisible();
  },
});
