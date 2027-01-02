import { z } from "zod/v4";
import type { DocumentDefinition } from "./types";

/**
 * A short text that changes when a definition starts to store something else: a
 * node, its content, or the shape of its properties. Two programs with the same
 * fingerprint can read each other's documents.
 *
 * Rules that JSON Schema cannot express, such as a Zod `refine`, do not count.
 * A type that it cannot express, such as a date, a transform or a custom type,
 * counts as "anything". A change inside of such a type is not seen.
 */
export function definitionFingerprint(definition: DocumentDefinition): string {
  const stored = definition
    .map((node) =>
      node.kind === "mark"
        ? [node.name, node.value]
        : [
            node.name,
            node.kind,
            node.content,
            Boolean(node.optionalProps),
            node.props instanceof z.ZodType
              ? z.toJSONSchema(node.props, {
                  io: "input",
                  unrepresentable: "any",
                })
              : null,
          ],
    )
    .map((part) => JSON.stringify(part))
    // The order of the definition decides the order of menus, not what is stored.
    .sort()
    .join();
  let hash = 0x811c9dc5;
  for (let index = 0; index < stored.length; index += 1)
    hash = Math.imul(hash ^ stored.charCodeAt(index), 0x01000193);
  return (hash >>> 0).toString(36);
}
