import { useState } from "react";
import { expect, fn } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { JournalMonth } from "./journal-month";

const meta = preview.meta({
  args: {
    month: "2026-12",
    onMonthChange: fn(),
    onPick: fn(),
    reading: "2026-12-14",
    today: "2026-12-24",
    written: ["2026-12-06", "2026-12-13", "2026-12-14", "2026-12-23"],
  },
  component: JournalMonth,
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          "The journal's calendar. A dot marks a day with writing, the filled day is the one being read, and the outline is today.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const Month = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole("button", {
        name: "Monday, December 14, 2026, has writing",
      }),
    ).toBeVisible();
    // Days without writing can be picked too.
    await userEvent.click(
      canvas.getByRole("button", { name: "Thursday, December 17, 2026" }),
    );
    await expect(args.onPick).toHaveBeenLastCalledWith("2026-12-17");
    await userEvent.click(
      canvas.getByRole("button", { name: /previous month/i }),
    );
    await expect(args.onMonthChange).toHaveBeenLastCalledWith("2026-11");
  },
});

export const ReadingToday = meta.story({
  args: { reading: "2026-12-24" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", {
        name: "Thursday, December 24, 2026, today",
      }),
    ).toBeVisible();
  },
});

export const OtherYears = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.selectOptions(
      canvas.getByRole("combobox", { name: /year/i }),
      "1999",
    );
    await expect(canvas.getByRole("grid")).toHaveAccessibleName(
      "December 1999",
    );
  },
  render: function Render(args) {
    const [month, setMonth] = useState(args.month);
    return <JournalMonth {...args} month={month} onMonthChange={setMonth} />;
  },
});
