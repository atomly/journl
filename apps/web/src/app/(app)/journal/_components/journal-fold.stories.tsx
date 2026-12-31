import { useState } from "react";
import { expect, fn } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { JournalGap, JournalUpcoming } from "./journal-fold";
import "../journal.css";

const today = "2026-12-24";

const meta = preview.meta({
  args: {
    gap: {
      days: 3,
      from: "2026-12-15",
      key: "gap",
      to: "2026-12-17",
      type: "gap",
    },
    onPick: fn(),
    onShowMonth: fn(),
    onToggle: fn(),
    open: false,
    today,
  },
  component: JournalGap,
  parameters: {
    docs: {
      description: {
        component:
          "Days without writing take one line in the journal. A short run opens into a button for each day. A long one opens the calendar instead.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const ShortGap = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const line = canvas.getByRole("button", {
      name: "Dec 15 – 17 3 days without writing",
    });
    await expect(line).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(line);
    await expect(line).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(
      canvas.getByRole("button", { name: "16 Wed, December 2026" }),
    );
    await expect(args.onPick).toHaveBeenCalledWith("2026-12-16");
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open);
    return <JournalGap {...args} open={open} onToggle={() => setOpen(!open)} />;
  },
});

export const LongGap = meta.story({
  args: {
    gap: {
      days: 34,
      from: "2027-01-09",
      key: "gap",
      to: "2027-02-11",
      type: "gap",
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    const line = canvas.getByRole("button", {
      name: "Jan 9, 2027 – Feb 11, 2027 34 days without writing",
    });
    // It opens the calendar, so there is nothing here to expand.
    await expect(line).not.toHaveAttribute("aria-expanded");
    await userEvent.click(line);
    // It opens where the gap ends, to look back from there.
    await expect(args.onShowMonth).toHaveBeenCalledWith("2027-02");
    await expect(args.onToggle).not.toHaveBeenCalled();
  },
});

const onOpen = fn();

export const Upcoming = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Upcoming Dec 31 · Jan 8, 2027" }),
    );
    await expect(onOpen).toHaveBeenCalled();
  },
  render: () => (
    <div className="journal-column">
      <JournalUpcoming
        dates={["2026-12-31", "2027-01-08"]}
        onOpen={onOpen}
        today={today}
      />
    </div>
  ),
});
