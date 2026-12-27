import type { StandardSchemaV1 } from "@standard-schema/spec";

/** Something that can happen. Make one with `defineEvent`. */
export type EventDefinition<Data = unknown> = {
  readonly name: string;
  readonly schema: StandardSchemaV1<unknown, Data>;
};

/**
 * Describe an event once, for everyone who publishes it or listens to it.
 *
 * Say what happened, not what a listener should do. Send IDs and let the
 * listener read the rest, so that nobody gets data that they may not see.
 *
 * @example
 * export const pageRenamed = defineEvent(
 *   "page.renamed",
 *   z.object({ documentId: z.uuid() }),
 * );
 *
 * @param name - Unique in the application.
 * @param schema - Any Standard Schema that can check a value without waiting.
 */
export const defineEvent = <Data>(
  name: string,
  schema: StandardSchemaV1<unknown, Data>,
): EventDefinition<Data> => ({ name, schema });

/** Check the data of an event. */
export function validate<Data>(
  { name, schema }: EventDefinition<Data>,
  data: unknown,
): StandardSchemaV1.Result<Data> {
  const result = schema["~standard"].validate(data);
  if (result instanceof Promise)
    throw new TypeError(`The schema of "${name}" can't be asynchronous.`);
  return result;
}

/** What a stream brings to a browser. */
export type StreamMessage =
  /** Everything published from now on arrives. */
  | { type: "ready" }
  | { type: "event"; id: string; name: string; data: unknown }
  /** The stream ends soon. Open the next one now, so that nothing is missed. */
  | { type: "rotate" };
