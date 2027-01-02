"use client";

import {
  createDocumentSync,
  type DocumentSync,
} from "@acme/better-editor/collaboration/document-sync";
import { journlDocument } from "@acme/document/definition";
import { recheckSession } from "~/auth/recheck-session";
import { accountHeader } from "./protocol";

const byAccount = new Map<string, DocumentSync>();

/**
 * How the notes of one account are saved. Edits are still sent while another
 * layout is open, so this belongs to the tab and not to a component.
 */
export function documentSync(account: string): DocumentSync {
  // A server renders for many people. It must not remember any of them.
  const known = typeof window !== "undefined" && byAccount.get(account);
  if (known) return known;
  const sync = createDocumentSync({
    definition: journlDocument,
    async fetch(input, init) {
      const headers = new Headers(init?.headers);
      headers.set(accountHeader, account);
      const response = await fetch(input, { ...init, headers });
      // The session ended, or someone else signed in.
      if (response.status === 401) recheckSession();
      return response;
    },
    storageKey: account,
    url: "/api/editor",
  });
  if (typeof window !== "undefined") byAccount.set(account, sync);
  return sync;
}
