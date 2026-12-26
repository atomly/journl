/**
 * The ID of the empty paragraph that a new document starts with.
 *
 * Block IDs are unique across all documents, so the paragraph cannot reuse a
 * fixed ID. Each hex digit of the document ID is inverted, and the UUID
 * version and variant digits are restored. Different documents get different
 * IDs, and the result never equals the document ID.
 */
export function firstBlockId(documentId: string) {
  const digits = documentId.replace(/[0-9a-f]/gi, (digit) =>
    (15 - Number.parseInt(digit, 16)).toString(16),
  );
  // Keep it a version 4 UUID with the RFC 4122 variant.
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      digits,
    )
  )
    return digits;
  const variant = (8 | (Number.parseInt(digits[19] ?? "0", 16) & 3)).toString(
    16,
  );
  return `${digits.slice(0, 14)}4${digits.slice(15, 19)}${variant}${digits.slice(20)}`;
}
