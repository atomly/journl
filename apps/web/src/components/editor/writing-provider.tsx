"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { DocumentProvider } from "~/documents/client";
import { type PageTitles, pageTitles } from "./page-titles";
import {
  type UnreadableEntries,
  unreadableEntries,
} from "./unreadable-entries";

type Writing = { titles: PageTitles; unreadable: UnreadableEntries };

const WritingContext = createContext<Writing | null>(null);

/**
 * Holds what one signed-in person writes in this tab: notes, and the titles of
 * pages. Render it above the routes, so that navigation does not interrupt a
 * save.
 */
export function WritingProvider({
  account,
  children,
}: {
  account: string;
  children: ReactNode;
}) {
  const titles = useMemo(() => pageTitles(account), [account]);
  const [unreadable] = useState(unreadableEntries);
  const writing = useMemo(() => ({ titles, unreadable }), [titles, unreadable]);
  useEffect(() => titles.start(), [titles]);
  return (
    <DocumentProvider account={account}>
      <WritingContext value={writing}>{children}</WritingContext>
    </DocumentProvider>
  );
}

export function useWriting() {
  const writing = useContext(WritingContext);
  if (!writing) throw new Error("Render a WritingProvider around this");
  return writing;
}

/** The titles of all pages that the signed-in account sees in this tab. */
export const usePageTitles = () => useWriting().titles;
