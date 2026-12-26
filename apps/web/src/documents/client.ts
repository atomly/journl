"use client";

import { createDocumentClient } from "@acme/better-editor/collaboration";
import { createDocumentHooks } from "@acme/better-editor/react";
import { journlDocument } from "@acme/document/definition";
import { recheckSession } from "~/auth/recheck-session";

/** The notes of Journl in this tab. */
export const documentClient = createDocumentClient({
  definition: journlDocument,
  async fetch(input, init) {
    const response = await fetch(input, init);
    // The session ended, or someone else signed in.
    if (response.status === 401) recheckSession();
    return response;
  },
  url: "/api/documents",
});

export const {
  DocumentProvider,
  useDocument,
  useDocumentEvent,
  useDocuments,
  usePausedTyping,
  useSaveState,
} = createDocumentHooks(documentClient);
