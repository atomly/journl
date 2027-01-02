/**
 * Version of what the app and its server say to each other about notes, apart
 * from their text. That is the title of a page, and what the assistant writes.
 *
 * Increase it when an already open tab could no longer do that. The server then
 * asks that tab to reload. BetterEditor does the same for the text.
 */
export const documentProtocol = 8;

/** The most characters that the title of a page can have, as in its column. */
export const maxTitleLength = 500;

/**
 * The account that typed the text in a request. Someone else can have signed in
 * since, in another tab, and the text must not be saved as theirs.
 */
export const accountHeader = "x-journl-account";
