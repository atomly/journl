import { expect, test } from "vitest";
import { getSignInErrorMessage } from "./sign-in-error";

test.each([
  { message: "UNAUTHORIZED" },
  { status: 401 },
  { error: { code: "INVALID_EMAIL_OR_PASSWORD" }, message: "Unauthorized" },
  { body: { code: "INVALID_PASSWORD" } },
  "UNAUTHORIZED",
])(
  "explains rejected credentials without identifying whether the account exists: %j",
  (error) => {
    expect(getSignInErrorMessage(error)).toBe(
      "We couldn’t sign you in. Check your email and password and try again.",
    );
  },
);

test.each([{ status: 429 }, { error: { code: "TOO_MANY_REQUESTS" } }])(
  "asks the user to wait when sign-in is rate limited: %j",
  (error) => {
    expect(getSignInErrorMessage(error)).toBe(
      "Too many sign-in attempts. Wait a few minutes and try again.",
    );
  },
);

test("explains email verification", () => {
  expect(getSignInErrorMessage({ error: { code: "EMAIL_NOT_VERIFIED" } })).toBe(
    "Verify your email address before signing in.",
  );
});

test.each([
  new Error("Failed to fetch"),
  { message: "INTERNAL_SERVER_ERROR", status: 500 },
  null,
])("provides a safe retry message for unexpected failures: %j", (error) => {
  expect(getSignInErrorMessage(error)).toBe(
    "We couldn’t sign you in right now. Please try again in a moment.",
  );
});
