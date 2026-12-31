import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@acme/ui/input-group";
import { useState } from "react";
import { expect, screen, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { ReadFrom, ReadOnlyNote } from "./read-from";
import "./chat.css";

const personal = { icon: "House", id: "personal", name: "Personal" };
const work = { icon: "BriefcaseBusiness", id: "work", name: "Work" };
const garden = { icon: "🌿", id: "garden", name: "Garden club" };

/** The message field, while the reader is in "Personal". */
function Composer({ list }: { list: (typeof personal)[] }) {
  const [readFrom, setReadFrom] = useState<"all" | string[]>("all");
  const sources = { activeId: personal.id, list, readFrom };
  return (
    <div className="flex h-90 w-80 flex-col justify-end gap-2">
      <InputGroup className="journl-chat-input">
        <InputGroupTextarea
          aria-label="Message"
          placeholder="Ask anything..."
        />
        <InputGroupAddon align="block-end">
          <ReadFrom {...sources} onChange={setReadFrom} />
        </InputGroupAddon>
      </InputGroup>
      <ReadOnlyNote {...sources} />
    </div>
  );
}

const meta = preview.meta({
  args: { list: [personal, work, garden] },
  component: Composer,
  parameters: {
    // Base UI puts these at the ends of an open menu on purpose. They catch the
    // Tab key, so they can have the focus and are hidden from screen readers.
    a11y: { context: { exclude: ["[data-base-ui-focus-guard]"] } },
    docs: {
      description: {
        component:
          "Which workspaces the assistant reads. It only edits in the one on screen, and only while it may read that one.",
      },
    },
  },
});

export const WithoutTheCurrentWorkspace = meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: /^Read from/ });
    await expect(button).toHaveTextContent("All workspaces");
    await userEvent.click(button);
    const menu = within(await screen.findByRole("menu"));
    const choice = (name: RegExp) =>
      menu.getByRole("menuitemcheckbox", { name });

    await userEvent.click(choice(/^Personal/));
    await expect(button).toHaveTextContent("2 workspaces");
    await userEvent.click(choice(/^Garden club/));
    await expect(button).toHaveTextContent("Work");
    await expect(
      menu.getByText("Select Personal to let Journl edit here."),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Journl can’t edit here, because Personal isn’t selected.",
    );
  },
});

/** Selecting the last one that was missing is the same as all of them. */
export const AllAgain = meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: /^Read from/ });
    await userEvent.click(button);
    const menu = within(await screen.findByRole("menu"));
    const current = menu.getByRole("menuitemcheckbox", { name: /^Personal/ });
    await userEvent.click(current);
    await userEvent.click(current);
    await expect(
      menu.getByRole("menuitemcheckbox", { name: "All workspaces" }),
    ).toBeChecked();
    await expect(button).toHaveTextContent("All workspaces");
    await expect(canvas.queryByRole("status")).toBeNull();
  },
});

/** There is no choice with one workspace, so there is no button. */
export const OneWorkspace = meta.story({
  args: { list: [personal] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
});
