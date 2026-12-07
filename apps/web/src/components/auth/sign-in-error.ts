const CREDENTIAL_ERROR =
  "We couldn’t sign you in. Check your email and password and try again.";

export function getSignInErrorMessage(error: unknown): string {
  const details: Record<string, unknown>[] = [];
  if (error && typeof error === "object") {
    details.push(error as Record<string, unknown>);
    for (const key of ["error", "body"]) {
      const nested = (error as Record<string, unknown>)[key];
      if (nested && typeof nested === "object") {
        details.push(nested as Record<string, unknown>);
      }
    }
  }

  const values = details.flatMap(({ code, status, statusText, message }) => [
    code,
    status,
    statusText,
    message,
  ]);
  if (typeof error === "string") values.push(error);

  if (
    values.some((value) =>
      [
        401,
        "401",
        "UNAUTHORIZED",
        "Unauthorized",
        "INVALID_EMAIL_OR_PASSWORD",
        "INVALID_PASSWORD",
      ].includes(value as string | number),
    )
  ) {
    return CREDENTIAL_ERROR;
  }
  if (values.includes("EMAIL_NOT_VERIFIED")) {
    return "Verify your email address before signing in.";
  }
  if (
    values.some((value) =>
      [429, "429", "TOO_MANY_REQUESTS", "Too Many Requests"].includes(
        value as string | number,
      ),
    )
  ) {
    return "Too many sign-in attempts. Wait a few minutes and try again.";
  }
  return "We couldn’t sign you in right now. Please try again in a moment.";
}
