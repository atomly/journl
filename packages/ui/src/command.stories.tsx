import { expect } from "storybook/test";
import preview from "../.storybook/preview";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";

const pages = Array.from({ length: 24 }, (_, index) => `Page ${index + 1}`);

const meta = preview.meta({
  component: Command,
  render: () => (
    <Command className="w-72 border" label="Search pages">
      <CommandInput placeholder="Search pages…" />
      <CommandList label="Pages">
        <CommandGroup>
          {pages.map((page) => (
            <CommandItem key={page}>{page}</CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  ),
  title: "Command",
});

/** The list scrolls under a mouse that rests. The keyboard goes on. */
export const LongList = meta.story({
  play: async ({ canvas, userEvent }) => {
    const row = (name: string) => canvas.getByRole("option", { name });
    const mouse = { clientX: 80, clientY: 120 };
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.pointer({ target: row("Page 2") });
    await userEvent.pointer({ coords: mouse, target: row("Page 3") });
    await expect(row("Page 3")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{End}");
    // WebKit says that the mouse moved, at the same place, to another row.
    await userEvent.pointer({ coords: mouse, target: row("Page 20") });
    await expect(row("Page 24")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowUp}");
    await expect(row("Page 23")).toHaveAttribute("aria-selected", "true");
  },
});
