import { expect, fn } from "storybook/test";
import preview from "../../../.storybook/preview";
import { type LinkableNote, NoteLinkList } from "./note-link-list";

const personal = { icon: "House", id: "personal", name: "Personal" };
const work = { icon: "BriefcaseBusiness", id: "work", name: "Work" };

const note = (
  title: string,
  folder: string | null = null,
  workspaceId = personal.id,
): LinkableNote => ({
  documentId: `${workspaceId}/${title}`,
  folder,
  href: "/pages/1",
  kind: /^\d{4}-/.test(title) ? "journal" : "page",
  title,
  workspaceId,
});

const meta = preview.meta({
  args: {
    active: 0,
    everywhere: false,
    id: "notes",
    notes: [
      note("A small balcony garden", "Home"),
      note("2026-12-18"),
      note("Weekend in Lisbon"),
      note("2026-12-12"),
    ],
    onActiveChange: fn(),
    onPick: fn(),
    query: "",
    today: "2026-12-19",
    workspace: personal,
    workspaces: [personal, work],
  },
  component: NoteLinkList,
  parameters: {
    docs: {
      description: {
        component:
          "Shown under the caret after typing @, to link to a page or a journal entry. The editor keeps the focus and sends it the arrow keys and Enter.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const Recent = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const [first, entry] = canvas.getAllByRole("option");
    await expect(first).toHaveTextContent("A small balcony gardenHome");
    await expect(entry).toHaveTextContent("December 18, 2026Yesterday");
    await userEvent.click(
      canvas.getByRole("option", { name: "Search all workspaces" }),
    );
    await expect(args.onPick).toHaveBeenLastCalledWith(4);
  },
});

export const Matches = meta.story({
  args: {
    active: 1,
    notes: [
      note("A small balcony garden", "Home"),
      note("Basil and tomatoes", "Home"),
    ],
    query: "ba",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("option", { selected: true }),
    ).toHaveTextContent("Basil and tomatoes");
    await expect(canvas.queryByText("Recent")).toBeNull();
  },
});

export const EveryWorkspace = meta.story({
  args: {
    everywhere: true,
    notes: [
      note("A small balcony garden", "Home"),
      note("Backlog", "Spring launch", work.id),
    ],
    query: "ba",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("option", { name: "Backlog Work" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("option", { name: "Only search Personal" }),
    ).toBeVisible();
  },
});

export const NoMatch = meta.story({
  args: { notes: [], query: "offsite" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Nothing in Personal matches “offsite”",
    );
    await expect(
      canvas.getByRole("option", { selected: true }),
    ).toHaveTextContent("Search all workspaces");
  },
});

export const OneWorkspace = meta.story({
  args: { workspaces: [personal] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("option")).toHaveLength(4);
  },
});

export const Offline = meta.story({
  args: { notes: [], status: "failed" },
});
