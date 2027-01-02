import { toNextJsHandler } from "@acme/better-editor/next-js";
import { after } from "next/server";
import { auth } from "~/auth/server";
import { editorServer } from "~/documents/editor-server";

/** The live connection of a tab closes itself before this. */
export const maxDuration = 60;

/** Reads, saves and follows the notes that are open in a browser tab. */
export const { GET, POST } = toNextJsHandler(editorServer, {
  async createContext({ headers, method }) {
    const session = await auth.api.getSession({
      headers,
      // GET is the live connection. A revoked session must stop it before its
      // cookie cache expires.
      query: { disableCookieCache: method === "GET" },
    });
    return session
      ? { afterResponse: after, userId: session.user.id }
      : new Response(null, { status: 401 });
  },
});
