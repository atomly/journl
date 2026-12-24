import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  JournalEntryAgentView,
  JournalEntryHeader,
  JournalEntryProvider,
  JournalEntryWrapper,
} from "~/app/(app)/journal/_components/journal-entry-editor";
import { DynamicJournalEntryEditor } from "~/app/(app)/journal/_components/journal-entry-editor.dynamic";
import { JournalEntrySkeleton } from "~/app/(app)/journal/_components/journal-entry-skeleton";
import { api } from "~/trpc/server";

export default async function Page({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  return (
    <Suspense fallback={<JournalEntryFallback />}>
      <SuspendedJournalEntry date={date} />
    </Suspense>
  );
}

function JournalEntryFallback() {
  return (
    <div data-reading-surface className="pt-8 pb-20">
      <JournalEntrySkeleton hasContent />
    </div>
  );
}

async function SuspendedJournalEntry({ date }: { date: string }) {
  const entry = await api.journal.getByDate({ date });

  if (!entry) {
    notFound();
  }

  return (
    <JournalEntryProvider entry={entry}>
      <JournalEntryWrapper className="pt-8 pb-20">
        <DynamicJournalEntryEditor>
          <JournalEntryHeader data-editor-heading linkDate />
        </DynamicJournalEntryEditor>
      </JournalEntryWrapper>
      <JournalEntryAgentView />
    </JournalEntryProvider>
  );
}
