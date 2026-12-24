/**
 * The route of a note in this app.
 *
 * References keep the full address of a note, so they still work when their
 * text is copied elsewhere. The router needs the part after the host.
 */
export function noteRoute(href: string) {
  const { hash, pathname, search } = new URL(href, "https://journl.invalid");
  return `${pathname}${search}${hash}`;
}
