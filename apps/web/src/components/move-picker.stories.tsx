import { Button } from "@acme/ui/button";
import { type ComponentProps, useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import type { MoveFolder } from "~/lib/move-destinations";
import preview from "../../.storybook/preview";
import { MovePicker } from "./move-picker";

const folder = (
  node_id: string,
  parent_node_id: string | null = null,
): MoveFolder => ({ name: node_id, node_id, parent_node_id });
const personal = { icon: "House", id: "personal", name: "Personal" };
const work = { icon: "BriefcaseBusiness", id: "work", name: "Work" };
const garden = { icon: "🌿", id: "garden", name: "Garden club" };

/** The panel sits beside the thing that moves. */
function Beside(props: ComponentProps<typeof MovePicker>) {
  const [row, setRow] = useState<HTMLElement | null>(null);
  return (
    <div className="h-[460px] w-52 rounded-2xl bg-sidebar p-3 text-sidebar-foreground">
      <div ref={setRow} className="rounded-lg bg-sidebar-accent px-3 py-2">
        Reading list
      </div>
      {row && <MovePicker {...props} anchor={row} />}
    </div>
  );
}

const meta = preview.meta({
  args: {
    anchor: null,
    groups: [
      {
        folders: [
          folder("Books"),
          folder("Recipes"),
          folder("Desserts", "Recipes"),
        ],
        here: "Books",
        workspace: personal,
      },
      {
        folders: [folder("Clients"), folder("Launch", "Clients")],
        workspace: work,
      },
      { folders: [], workspace: garden },
    ],
    label: "Reading list",
    onChoose: fn(),
    onOpenChange: fn(),
    open: true,
  },
  component: MovePicker,
  render: (args) => <Beside {...args} />,
});

const option = (name: string) => screen.findByRole("option", { name });

export const PagesAndFolders = meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox", {
      name: "Move Reading list to",
    });
    await waitFor(() => expect(search).toHaveFocus());
    await expect(await option("Books Here now")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(await option("Personal")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // The arrow button is for pointers. It leaves the focus in the field.
    const toggle = document.querySelector('[data-toggle-folders="Work"]');
    if (!toggle) throw new Error("Missing the button of Work");
    await userEvent.click(toggle);
    await expect(await option("Clients")).toBeVisible();
    await userEvent.click(toggle);
    await expect(screen.queryByRole("option", { name: "Clients" })).toBeNull();
    await expect(search).toHaveFocus();
    await userEvent.hover(await option("Personal"));
    // Down past the current place and the other folders, then into Work.
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await expect(args.onChoose).toHaveBeenCalledWith({
      folderId: "Launch",
      workspace: work,
    });
  },
});

export const Searching = meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "laun");
    await expect(await option("Clients / Launch")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onChoose).toHaveBeenCalledWith({
      folderId: "Launch",
      workspace: work,
    });
  },
});

/** A search takes the selected row away. Enter picks what it found. */
export const SearchingAfterSelectingARow = meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{End}");
    await expect(await option("Garden club")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.type(search, "laun");
    await expect(await option("Clients / Launch")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: "Launch",
      workspace: work,
    });
  },
});

/** Enter never picks a folder that the list doesn't show any more. */
export const HidingTheSelectedFolder = meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    await expect(await option("Recipes")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const toggle = document.querySelector('[data-toggle-folders="Personal"]');
    if (!toggle) throw new Error("Missing the button of Personal");
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(screen.queryByRole("option", { name: "Recipes" })).toBeNull(),
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onChoose).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowDown}");
    await expect(await option("Personal")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
});

export const NothingFound = meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "zebra{Enter}");
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "No folder or workspace by that name",
    );
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
});

export const JournalEntry = meta.story({
  args: {
    groups: [
      { here: null, workspace: personal },
      { unavailable: "Already has an entry", workspace: work },
      { workspace: garden },
    ],
    label: "December 24, 2026",
  },
  play: async ({ args, userEvent }) => {
    await expect(await option("Work Already has an entry")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(await option("Garden club"));
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: null,
      workspace: garden,
    });
  },
});

export const LoadingFolders = meta.story({
  args: {
    groups: [
      { folders: [], here: null, workspace: personal },
      { folders: [], workspace: work },
    ],
    status: "Loading folders…",
  },
  play: async () => {
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "Loading folders…",
    );
  },
});

/** The folders of other workspaces can arrive while someone is choosing. */
export const FoldersArriveLater = meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    await expect(await option("Work")).toHaveAttribute("aria-selected", "true");
    // Nothing is found yet, so there is nothing to pick.
    await userEvent.type(search, "laun{Enter}");
    await expect(args.onChoose).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Load the folders" }),
    );
    await expect(await option("Clients / Launch")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.type(search, "{Enter}");
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: "Launch",
      workspace: work,
    });
  },
  render: function Render(args) {
    const [loaded, setLoaded] = useState(false);
    const groups = args.groups.map((group) => ({ ...group, folders: [] }));
    return (
      <>
        <Beside {...args} groups={loaded ? args.groups : groups} />
        <Button onClick={() => setLoaded(true)}>Load the folders</Button>
      </>
    );
  },
});

/** What did load can still be chosen. Opening the panel again tries again. */
export const SomeFoldersFailed = meta.story({
  args: {
    groups: [
      { folders: [folder("Books")], here: null, workspace: personal },
      { folders: [], workspace: work },
    ],
    status: "Couldn’t load every folder. Check your connection.",
  },
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "Couldn’t load every folder.",
    );
    await userEvent.click(await option("Books"));
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: "Books",
      workspace: personal,
    });
  },
});

/** A sheet at the bottom. The keyboard waits for a tap on the search. */
export const OnAPhone = meta.story({
  globals: { viewport: { value: "mobile" } },
  play: async () => {
    const sheet = await screen.findByRole("dialog", {
      name: "Move Reading list",
    });
    await waitFor(() => expect(sheet).toHaveFocus());
    const { bottom, top } = sheet.getBoundingClientRect();
    await expect(window.innerHeight - bottom).toBeLessThan(top);
  },
});
