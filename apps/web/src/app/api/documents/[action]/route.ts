import { auth } from "~/auth/server";
import { documents } from "~/documents/server";

/** The event stream closes itself before this. */
export const maxDuration = 60;

/** Reads, saves and follows the notes that are open in a browser tab. */
export const { GET, POST } = documents.handlers({
  async authorize({ headers, method }) {
    const session = await auth.api.getSession({
      headers,
      // GET is the event stream. A revoked session must stop it before its
      // cookie cache expires.
      query: { disableCookieCache: method === "GET" },
    });
    return session?.user.id;
  },
});
