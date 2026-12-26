/** The address of a block, for a link to it. */
export function blockAddress(address: string, blockId: string): string {
  return `${address}#${new URLSearchParams({ block: blockId })}`;
}

/** The block that such an address leads to. */
export function blockInAddress(address: string): string | undefined {
  const [, hash] = address.split("#");
  return new URLSearchParams(hash).get("block") ?? undefined;
}
