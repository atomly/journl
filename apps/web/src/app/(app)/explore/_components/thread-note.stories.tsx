import { popupsSettled } from "@acme/ui/testing/popups-settled";
import { type ComponentProps, useState } from "react";
import { expect } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { ThreadNote } from "./thread-note";

type Props = ComponentProps<typeof ThreadNote>;

function Note(props: Pick<Props, "note" | "open">) {
  const [open, setOpen] = useState(props.open);
  return (
    <div className="rounded-xl border">
      <ThreadNote
        note={props.note}
        noteHref="#explore"
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}

const note: Props["note"] = {
  evidence: [
    {
      excerpt: "The tomatoes need the same bed as last year.",
      href: "#block=tomatoes",
      id: "tomatoes",
      kind: "document",
    },
    { excerpt: "", href: "#block=seeds", id: "seeds", kind: "document" },
  ],
  href: "#garden",
  kind: "page",
  role: "primary",
  title: "Garden plan for the spring",
};

const meta = preview.meta({
  args: { note, open: false },
  component: Note,
});

/** "Why here?" shows the passages, and hides them again. */
export const WhyHere = meta.story({
  play: async ({ canvas, userEvent }) => {
    const why = canvas.getByRole("button", { name: "Why here?" });
    await expect(why).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(why);
    await expect(why).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByText("The tomatoes need the same bed as last year."),
    ).toBeVisible();
    // Base UI leaves its mark of the opening when the fold closes in the same frame.
    await popupsSettled();
    await userEvent.keyboard("{Enter}");
    await expect(why).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByRole("blockquote")).toBeNull();
  },
});

export const Open = meta.story({ args: { open: true } });

export const OpenDark = meta.story({
  args: { open: true },
  globals: { theme: "dark" },
});

/** Nothing explains this note, so it has no "Why here?". */
export const WithoutPassages = meta.story({
  args: { note: { ...note, evidence: [] } },
});

/** The buttons go below the title before it disappears. */
export const Narrow = meta.story({
  args: { open: true },
  play: async ({ canvas }) => {
    const title = canvas.getByRole("link", { name: note.title });
    const why = canvas.getByRole("button", { name: "Why here?" });
    await expect(title.getBoundingClientRect().width).toBeGreaterThan(140);
    await expect(why.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom,
    );
  },
  render: (args) => (
    <div className="w-60">
      <Note {...args} />
    </div>
  ),
});
