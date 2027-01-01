import { useState } from "react";
import { expect, fireEvent, waitFor } from "storybook/test";
import preview from "../.storybook/preview";
import { Button } from "./button";
import { GroupedStrip } from "./grouped-strip";

/** Letters, four at a time. */
function Letters({ count, start }: { count: number; start: number }) {
  const [group, setGroup] = useState(start);
  return (
    <div className="w-60">
      <GroupedStrip
        aria-label="Groups of letters"
        className="[--item-size:44px]"
        group={group}
        groupSize={4}
      >
        {[..."ABCDEFGHIJKLM"].slice(0, count).map((letter) => (
          <Button key={letter} className="w-full" variant="ghost">
            {letter}
          </Button>
        ))}
      </GroupedStrip>
      <Button onClick={() => setGroup(1)}>Show the second group</Button>
    </div>
  );
}

const meta = preview.meta({
  args: { count: 9, start: 0 },
  component: Letters,
});

const box = (element: HTMLElement) => element.getBoundingClientRect();
const strip = (item: HTMLElement) => {
  const element = item.closest<HTMLElement>("[data-slot=grouped-strip-items]");
  if (!element) throw new Error("Missing the strip");
  return element;
};
/** Wait until this is the first item in view. */
const expectFirst = (item: HTMLElement) =>
  waitFor(() =>
    expect(Math.abs(box(item).left - box(strip(item)).left)).toBeLessThan(2),
  );

/** The dots and the page around it can show a group. */
export const ShowAGroup = meta.story({
  play: async ({ canvas, userEvent }) => {
    const letter = (name: string) => canvas.getByRole("button", { name });
    await expectFirst(letter("A"));
    await userEvent.click(letter("Show the second group"));
    await expectFirst(letter("E"));
    const dots = canvas.getByRole("slider", { name: "Groups of letters" });
    await waitFor(() =>
      expect(dots).toHaveAttribute("aria-valuetext", "2 of 3"),
    );
    dots.focus();
    await userEvent.keyboard("{Home}");
    await expectFirst(letter("A"));
  },
});

/** Two quick presses of an arrow key go two groups further. */
export const ArrowKeys = meta.story({
  args: { count: 12 },
  play: async ({ canvas, userEvent }) => {
    const dots = canvas.getByRole("slider", { name: "Groups of letters" });
    dots.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(dots).toHaveAttribute("aria-valuetext", "3 of 3");
    await expectFirst(canvas.getByRole("button", { name: "I" }));
  },
});

/** A last group that isn't full is in the middle. */
export const LastGroup = meta.story({
  args: { count: 10, start: 2 },
  play: async ({ canvas }) => {
    const first = canvas.getByRole("button", { name: "I" });
    const last = canvas.getByRole("button", { name: "J" });
    const around = box(strip(first));
    await waitFor(() =>
      expect(
        Math.abs(
          box(first).left - around.left - (around.right - box(last).right),
        ),
      ).toBeLessThan(2),
    );
    await expect(box(first).left).toBeGreaterThan(around.left + 30);
  },
});

/** One turn of the wheel goes one group further. */
export const Wheel = meta.story({
  play: async ({ canvas }) => {
    const letter = canvas.getByRole("button", { name: "E" });
    await fireEvent.wheel(letter, { deltaY: 120 });
    await expectFirst(letter);
  },
});

/** One group needs no dots. */
export const OneGroup = meta.story({
  args: { count: 3 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("slider")).toBeNull();
  },
});
