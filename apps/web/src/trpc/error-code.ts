/** The tRPC code of a failed call, such as `CONFLICT`. Absent if the server never answered. */
export function errorCode(error: unknown) {
  if (typeof error !== "object" || error === null || !("data" in error)) return;
  const { data } = error;
  if (typeof data !== "object" || data === null || !("code" in data)) return;
  return typeof data.code === "string" ? data.code : undefined;
}
