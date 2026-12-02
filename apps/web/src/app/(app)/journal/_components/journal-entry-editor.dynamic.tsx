"use client";

import dynamic from "next/dynamic";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";

export const DynamicJournalEntryEditor = dynamic(
  () => import("./journal-entry-editor").then((mod) => mod.JournalEntryEditor),
  {
    loading: () => <JournalEntrySkeleton />,
    ssr: false,
  },
);
