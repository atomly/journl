import "~/components/editor/document-editor.css";
import "../journal.css";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { journlDocument } from "@acme/document/definition";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import { EntryMenu } from "~/components/note-menus";
import preview from "../../../../../.storybook/preview";
import { JournalDay, JournalDayHeading } from "./journal-day";

const onOpen = fn();

/** Two days: one with writing and its menu, and one without. */
function Day({ date, text = "" }: { date: string; text?: string }) {
  const { editor } = useEditor({
    definition: journlDocument,
    initialBlocks: [{ content: text, id: date, type: "paragraph" }],
  });
  return (
    <JournalDay date={date} editor={{ current: editor ?? undefined }}>
      <JournalDayHeading
        date={date}
        href={`#${date}`}
        onOpen={onOpen}
        today="2026-12-24"
      >
        {text && (
          <EntryMenu exploreHref="#explore" onConvert={fn()} onMove={fn()} />
        )}
      </JournalDayHeading>
      <EditorRoot className="journl-document-editor" editor={editor}>
        <EditorContent className="better-editor-tiptap-host" />
      </EditorRoot>
    </JournalDay>
  );
}

const meta = preview.meta({ component: Day });
const phone = { globals: { viewport: { value: "mobile" } } };

/** A press below the only line of an empty day starts writing. */
export const Empty = meta.story({
  args: { date: "2026-12-14" },
  play: async ({ canvas }) => {
    const day = canvas.getByRole("region", { name: "December 14, 2026" });
    const editor = await canvas.findByRole("textbox");
    await expect(editor).not.toHaveFocus();
    const { bottom, left } = day.getBoundingClientRect();
    const place = { clientX: left + 15, clientY: bottom - 5 };
    const target = document.elementFromPoint(place.clientX, place.clientY);
    if (!target) throw new Error("The day is not on screen");
    await expect(editor).not.toContainElement(
      target instanceof HTMLElement ? target : null,
    );
    await userEvent.pointer({ coords: place, keys: "[MouseLeft]", target });
    await waitFor(() => expect(editor).toHaveFocus());
  },
});

export const Written = meta.story({
  args: { date: "2026-12-24", text: "Sowed the beans" },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("link", { name: "December 24, 2026" }),
    );
    await expect(onOpen).toHaveBeenCalled();
  },
});

/** A long date stays on one line. The menu that comes with writing moves nothing. */
export const LongDateOnPhone = meta.story({
  args: { date: "2026-09-23" },
  ...phone,
  play: async ({ canvas }) => {
    const [empty, written] = canvas.getAllByRole("heading");
    if (!empty || !written) throw new Error("A day is missing");
    const lineHeight = Number.parseFloat(getComputedStyle(empty).lineHeight);
    await expect(Math.round(empty.clientHeight / lineHeight)).toBe(1);
    await expect(written.clientHeight).toBe(empty.clientHeight);
    await expect(written.clientWidth).toBe(empty.clientWidth);
  },
  render: ({ date }) => (
    <>
      <Day date={date} />
      <Day date="2027-09-23" text="Sowed the beans" />
    </>
  ),
});
