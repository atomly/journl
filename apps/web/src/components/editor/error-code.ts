import { isRecord } from "~/lib/is-record";

/** The tRPC code of a failed request, such as `"CONFLICT"`. */
export function errorCode(error: unknown) {
  return isRecord(error) && isRecord(error.data) ? error.data.code : undefined;
}
