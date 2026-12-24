import "~/components/editor/document-editor.css";
import { expect } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { UnreadableEntry } from "./unreadable-entry";

const Entry = ({
  date,
  children,
}: React.PropsWithChildren<{ date: string }>) => (
  <article className="border-b pt-8 pb-20" data-reading-surface>
    <h2 className="journl-editor-title" data-editor-heading>
      {date}
    </h2>
    {children}
  </article>
);

const meta = preview.meta({
  component: UnreadableEntry,
  parameters: {
    docs: {
      description: {
        component:
          "Takes the place of one journal entry whose saved writing is damaged. The entries around it still work.",
      },
    },
  },
  render: () => (
    <div className="mx-auto w-full max-w-4xl">
      <Entry date="Thursday, December 24">
        <p>Walked to the harbor before breakfast.</p>
      </Entry>
      <article className="border-b pt-8 pb-20" data-reading-surface>
        <UnreadableEntry>
          <h2 className="journl-editor-title" data-editor-heading>
            Wednesday, December 23
          </h2>
        </UnreadableEntry>
      </article>
      <Entry date="Tuesday, December 22">
        <p>Finished the second chapter.</p>
      </Entry>
    </div>
  ),
});

export const BetweenOtherEntries = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Its saved content is unchanged.",
    );
  },
});

export const Dark = BetweenOtherEntries.extend({ globals: { theme: "dark" } });
