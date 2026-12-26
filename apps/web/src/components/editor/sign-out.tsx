"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";
import { useDocuments } from "~/documents/client";
import { SignOutNotice } from "./sign-out-notice";
import { usePageTitles } from "./writing-provider";

type SignOut = (path: string, options: { open(): void }) => Promise<void>;

const SignOutContext = createContext<SignOut>(async (_, { open }) => open());

/**
 * Signing out deletes the edits on this device, also those of other tabs.
 *
 * @returns Opens the sign-out page with `open`. If edits would be lost, it asks
 *   first and then loads the page in full.
 */
export const useSignOut = () => useContext(SignOutContext);

/** Render it inside of `WritingProvider`. */
export function SignOutProvider({ children }: { children: ReactNode }) {
  const { forget, hasUnsaved } = useDocuments();
  const titles = usePageTitles();
  /** The sign-out page, while the user decides about unsent edits. */
  const [leavingFor, setLeavingFor] = useState<string>();
  const signOut = useCallback<SignOut>(
    async (path, { open }) => {
      // Titles are looked for on the device, also those of other tabs.
      const hasTitles = titles.getUnsaved().length || titles.storage.count();
      if (hasTitles || (await hasUnsaved())) setLeavingFor(path);
      else open();
    },
    [hasUnsaved, titles],
  );
  return (
    <SignOutContext.Provider value={signOut}>
      {children}
      <SignOutNotice
        open={leavingFor !== undefined}
        onStay={() => setLeavingFor(undefined)}
        onSignOut={() => {
          // The user gave these up, so the browser must not ask again. The
          // device may never answer, and the sign-out page deletes them too.
          titles.storage.clear();
          void forget();
          // A full load, so that no open document keeps sending its edits.
          if (leavingFor) window.location.assign(leavingFor);
        }}
      />
    </SignOutContext.Provider>
  );
}
