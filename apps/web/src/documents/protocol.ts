/**
 * Version of the editor schema, and of how edits and titles are sent.
 *
 * Increase it when an already open tab could no longer read or safely write
 * documents. The server then asks that tab to reload instead of letting its
 * older editor drop content that it does not understand.
 */
export const documentProtocol = 7;

/**
 * The most that one save can send, in base64 characters. A save that merges
 * with a move holds the whole note, which this fits up to about 2 million
 * letters.
 *
 * Vercel refuses requests over 4.5 MB before they reach the app.
 */
export const maxWriteSize = 4_000_000;

/** The most characters that the title of a page can have, as in its column. */
export const maxTitleLength = 500;
