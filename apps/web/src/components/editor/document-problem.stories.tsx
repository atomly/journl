import "./document-editor.css";
import "../../app/(app)/journal/journal.css";
import { Button, buttonVariants } from "@acme/ui/button";
import { expect, fn, waitFor, within } from "storybook/test";
import { JournalLoadFailed } from "~/app/(app)/journal/_components/journal-load-failed";
import { UnreadableEntry } from "~/app/(app)/journal/_components/unreadable-entry";
import { WaitingForConnection } from "~/app/(app)/journal/_components/waiting-for-connection";
import { UnreadablePage } from "~/app/(app)/pages/_components/unreadable-page";
import preview from "../../../.storybook/preview";
import { DocumentProblem } from "./document-problem";
import { SaveIndicator } from "./save-indicator";
import { SaveNotice } from "./save-notice";

const meta = preview.meta({
  component: DocumentProblem,
  parameters: {
    docs: {
      description: {
        component:
          "Takes the place of a page or journal entry that cannot be shown. These are all the places that use it. Problems with text that is on the screen show in the header, see `SaveNotice`.",
      },
    },
  },
  tags: ["ai-generated"],
});

const retry = fn();

function DayHeading({ children }: React.PropsWithChildren) {
  return (
    <div className="journal-day-heading" data-editor-heading>
      <div className="min-w-0 flex-1">
        <h2 className="journl-editor-title">{children}</h2>
      </div>
    </div>
  );
}

function Day({ date, children }: React.PropsWithChildren<{ date: string }>) {
  return (
    <section className="journal-column journal-day" data-reading-surface>
      <DayHeading>{date}</DayHeading>
      <p className="px-(--workspace-gutter-start)">{children}</p>
    </section>
  );
}

/** What `LoadError` shows on the error page of a route with notes. */
export const PageNotLoaded = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(retry).toHaveBeenCalled();
  },
  render: () => (
    <div className="flex h-120">
      <DocumentProblem
        title="This page couldn’t be loaded."
        description="Your writing is safe. Check your connection and try again."
      >
        <Button onClick={retry}>Try again</Button>
        <a href="/journal" className={buttonVariants({ variant: "outline" })}>
          Go to the journal
        </a>
      </DocumentProblem>
    </div>
  ),
});

export const PageNotReadable = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Summer in Lisbon" }),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "It has not been changed",
    );
  },
  render: () => (
    <div className="mx-auto max-w-3xl">
      <UnreadablePage title="Summer in Lisbon" />
    </div>
  ),
});

export const JournalNotLoaded = meta.story({
  render: () => (
    <div className="journal-column flex h-120">
      <JournalLoadFailed part="The journal" loading={false} onRetry={retry} />
    </div>
  ),
});

export const OlderEntriesNotLoaded = meta.story({
  render: () => (
    <>
      <Day date="December 24">Walked to the harbor before breakfast.</Day>
      <div className="journal-column">
        <JournalLoadFailed
          part="Older entries"
          loading={false}
          onRetry={retry}
        />
      </div>
    </>
  ),
});

export const EntryNotReadable = meta.story({
  render: () => (
    <>
      <Day date="December 24">Walked to the harbor before breakfast.</Day>
      <section className="journal-column journal-day" data-reading-surface>
        <UnreadableEntry>
          <DayHeading>December 23</DayHeading>
        </UnreadableEntry>
      </section>
      <Day date="December 22">Finished the second chapter.</Day>
    </>
  ),
});

function JournalWithDamagedDay({
  unsaved,
  written,
}: {
  unsaved: boolean;
  written: string;
}) {
  return (
    <>
      <header className="flex justify-end p-2">
        <SaveIndicator label="A journal entry could not be opened.">
          <SaveNotice
            onMinimize={fn()}
            onReload={fn()}
            problem={{
              kind: "unreadable",
              unsaved,
              write: {
                busy: false,
                id: "view:1",
                issue:
                  "The writing of December 23 can’t be shown. It has not been changed.",
                status: "unreadable",
              },
            }}
          />
        </SaveIndicator>
      </header>
      <Day date="December 24">{written}</Day>
      <section className="journal-column journal-day" data-reading-surface>
        <UnreadableEntry>
          <DayHeading>December 23</DayHeading>
        </UnreadableEntry>
      </section>
    </>
  );
}

/** The header keeps the same icon, and its text doesn't claim too much. */
export const EntryNotReadableWhileSaving = meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Entry not opened" }),
    );
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await waitFor(() => expect(details).toBeVisible());
    await expect(details).toHaveTextContent(
      "Your other entries are being saved.",
    );
  },
  render: () => (
    <JournalWithDamagedDay unsaved written="Walked to the harbor before" />
  ),
});

export const EntryNotReadableAfterSaving = meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Entry not opened" }),
    );
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await waitFor(() => expect(details).toBeVisible());
    await expect(details).toHaveTextContent("Your other entries are saved.");
  },
  render: () => (
    <JournalWithDamagedDay
      unsaved={false}
      written="Walked to the harbor before breakfast."
    />
  ),
});

/** Someone offline picked a day in the calendar that this tab never loaded. */
export const DayNeedsConnection = meta.story({
  render: () => (
    <section className="journal-column journal-day" data-reading-surface>
      <DayHeading>December 3</DayHeading>
      <WaitingForConnection />
    </section>
  ),
});

const dark = { globals: { theme: "dark" } };
const phone = { globals: { viewport: { value: "mobile" } } };

export const DarkPageNotLoaded = PageNotLoaded.extend(dark);
export const DarkPageNotReadable = PageNotReadable.extend(dark);
export const DarkJournalNotLoaded = JournalNotLoaded.extend(dark);
export const DarkOlderEntriesNotLoaded = OlderEntriesNotLoaded.extend(dark);
export const DarkEntryNotReadable = EntryNotReadable.extend(dark);
export const DarkEntryNotReadableWhileSaving =
  EntryNotReadableWhileSaving.extend(dark);
export const DarkEntryNotReadableAfterSaving =
  EntryNotReadableAfterSaving.extend(dark);
export const DarkDayNeedsConnection = DayNeedsConnection.extend(dark);
export const PhoneEntryNotReadableAfterSaving =
  EntryNotReadableAfterSaving.extend(phone);
export const PhoneEntryNotReadable = EntryNotReadable.extend(phone);
