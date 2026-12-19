import { isRecord } from "~/lib/is-record";

const CREDENTIAL_ERROR =
  "We couldn’t sign you in. Check your email and password and try again.";

const CREDENTIAL_CODES: unknown[] = [
  401,
  "401",
  "UNAUTHORIZED",
  "Unauthorized",
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_PASSWORD",
];
const RATE_LIMIT_CODES: unknown[] = [
  429,
  "429",
  "TOO_MANY_REQUESTS",
  "Too Many Requests",
];

export function getSignInErrorMessage(error: unknown): string {
  const details: Record<string, unknown>[] = [];
  if (isRecord(error)) {
    details.push(error, ...[error.error, error.body].filter(isRecord));
  }

  const values = details.flatMap(({ code, status, statusText, message }) => [
    code,
    status,
    statusText,
    message,
  ]);
  if (typeof error === "string") values.push(error);

  if (values.some((value) => CREDENTIAL_CODES.includes(value))) {
    return CREDENTIAL_ERROR;
  }
  if (values.includes("EMAIL_NOT_VERIFIED")) {
    return "Verify your email address before signing in.";
  }
  if (values.some((value) => RATE_LIMIT_CODES.includes(value))) {
    return "Too many sign-in attempts. Wait a few minutes and try again.";
  }
  return "We couldn’t sign you in right now. Please try again in a moment.";
}
