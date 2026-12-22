import type { StandardSchemaV1 } from "@standard-schema/spec";

/** A validator broke the synchronous Standard Schema contract. */
export class ValidatorError extends TypeError {}

/** Preserve the unmodified input and validation issues for recovery. */
export class ContentError extends Error {
  constructor(
    readonly location: string,
    readonly original: unknown,
    readonly issues: readonly StandardSchemaV1.Issue[],
  ) {
    super(`${location}: ${issues.map((issue) => issue.message).join(", ")}`);
    this.name = "ContentError";
  }
}

/**
 * Reject values JSON would change or silently omit when saving or copying.
 * Track only the current path so shared objects are allowed but cycles fail.
 *
 * @example
 * checkJson({ labels: ["one", "two"] });
 * checkJson({ labels: new Map([["one", 1]]) }); // Throws because a Map becomes {}.
 */
function checkJson(value: unknown, ancestors = new Set<object>()): void {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string" ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      !Object.is(value, -0))
  )
    return;
  if (typeof value !== "object" || ancestors.has(value))
    throw new TypeError("Expected lossless JSON");
  const array = Array.isArray(value);
  if (
    !array &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw new TypeError("Expected a plain JSON object");
  ancestors.add(value);
  const keys = Reflect.ownKeys(value);
  if (array && keys.length !== value.length + 1)
    throw new TypeError("Expected a dense JSON array");
  for (const key of keys) {
    if (array && key === "length") continue;
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (
      typeof key !== "string" ||
      !property?.enumerable ||
      !("value" in property) ||
      (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length))
    )
      throw new TypeError("Expected a JSON property");
    checkJson(property.value, ancestors);
  }
  ancestors.delete(value);
}

/**
 * Validate a copy before editing. Defaults and transforms must finish within
 * the transaction and produce values that survive a JSON round trip.
 *
 * @throws {ContentError} If the schema rejects input or its output loses data.
 * @throws {ValidatorError} If the validator throws or returns a promise.
 * @example
 * const props = z.strictObject({ tone: z.string().default("note") });
 * validateProps(props, {}, "callout"); // { tone: "note" }
 */
export function validateProps<T>(
  schema: StandardSchemaV1<unknown, T>,
  input: unknown,
  location = "props",
): T {
  const value = structuredClone(input);
  let result: ReturnType<(typeof schema)["~standard"]["validate"]>;
  try {
    result = schema["~standard"].validate(value);
  } catch (cause) {
    throw new ValidatorError(`Validator failed at ${location}`, { cause });
  }
  if ("then" in result) {
    void result.catch(() => undefined);
    throw new ValidatorError("Editor validation must be synchronous");
  }
  if (result.issues)
    throw new ContentError(location, structuredClone(input), result.issues);
  try {
    checkJson(result.value);
  } catch (error) {
    throw new ContentError(location, structuredClone(input), [
      { message: error instanceof Error ? error.message : "Invalid JSON" },
    ]);
  }
  return result.value;
}
