/** Journal entries on the screen whose saved text can't be read. */
export type UnreadableEntries = ReturnType<typeof unreadableEntries>;

export function unreadableEntries() {
  const listeners = new Set<() => void>();
  /** Where each one is, oldest first. */
  let hrefs: readonly string[] = [];
  function change(next: readonly string[]) {
    hrefs = next;
    for (const listener of [...listeners]) listener();
  }
  return {
    first: () => hrefs[0],
    /** @returns Call it when the entry leaves the screen. */
    show(href: string) {
      change([...hrefs, href]);
      return () => change(hrefs.filter((other) => other !== href));
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
