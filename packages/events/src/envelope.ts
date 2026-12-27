/** An event on its way between the processes of a server. */
export type Envelope = {
  id: string;
  name: string;
  /** Who may hear it. */
  to: readonly string[];
  data: unknown;
};

/** @returns Undefined if the message is something else. */
export function readEnvelope(message: string): Envelope | undefined {
  try {
    const value: unknown = JSON.parse(message);
    if (
      typeof value === "object" &&
      value !== null &&
      "id" in value &&
      typeof value.id === "string" &&
      "name" in value &&
      typeof value.name === "string" &&
      "to" in value &&
      Array.isArray(value.to) &&
      "data" in value
    )
      return { data: value.data, id: value.id, name: value.name, to: value.to };
  } catch {}
}
