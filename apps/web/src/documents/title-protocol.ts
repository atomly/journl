/**
 * Version of how the title of a page is sent. Increase it when an open tab
 * could no longer save one. The server then asks that tab to reload.
 */
export const titleProtocol = 7;

/** The most characters that the title of a page can have, as in its column. */
export const maxTitleLength = 500;
