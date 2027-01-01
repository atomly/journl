import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../.storybook/preview";
import { EntryMenu, PageMenu } from "./note-menus";

const meta = preview.meta({
  args: { exploreHref: "#explore", onDelete: fn(), onMove: fn() },
  component: PageMenu,
  decorators: [
    (Story) => (
      <div className="flex justify-end p-6">
        <Story />
      </div>
    ),
  ],
  parameters: {
    // Base UI puts these at the ends of an open menu on purpose. They catch the
    // Tab key, so they can have the focus and are hidden from screen readers.
    // The authors advise this: https://github.com/mui/base-ui/issues/6340
    a11y: { context: { exclude: ["[data-base-ui-focus-guard]"] } },
  },
});

const dark = { globals: { theme: "dark" } };
const phone = { globals: { viewport: { value: "mobile" } } };

const items = () =>
  screen.getAllByRole("menuitem").map(({ textContent }) => textContent);

/** The menu beside the title of a page. */
export const Page = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Page actions" });
    await userEvent.click(button);
    await screen.findByRole("menu");
    await expect(items()).toEqual([
      "Explore this note",
      "Move to…",
      "Delete page",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Move to…" }));
    await expect(args.onMove).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    // Leave it open, so the accessibility check covers the menu too.
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByRole("menu")).toBeVisible());
  },
});
export const PageDark = Page.extend(dark);
export const PageOnPhone = Page.extend(phone);

const convert = fn();

/** The menu beside the date of an entry. */
export const Entry = meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Entry actions" });
    await userEvent.click(button);
    await screen.findByRole("menu");
    await expect(items()).toEqual([
      "Explore this note",
      "Move to workspace…",
      "Convert to page…",
    ]);
    await expect(
      screen.getByRole("menuitem", { name: "Explore this note" }),
    ).toHaveAttribute("href", "#explore");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Convert to page…" }),
    );
    await expect(convert).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByRole("menu")).toBeVisible());
  },
  render: ({ exploreHref, onMove }) => (
    <EntryMenu exploreHref={exploreHref} onConvert={convert} onMove={onMove} />
  ),
});
export const EntryDark = Entry.extend(dark);
export const EntryOnPhone = Entry.extend(phone);

/** There is no other workspace to move it to. */
export const EntryWithOneWorkspace = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Entry actions" }),
    );
    await screen.findByRole("menu");
    await expect(items()).toEqual(["Explore this note", "Convert to page…"]);
  },
  render: ({ exploreHref }) => (
    <EntryMenu exploreHref={exploreHref} onConvert={convert} />
  ),
});
