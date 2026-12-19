import { isRecord } from "~/lib/is-record";

export type ErrorEnvelope = {
  code: string | null;
  message: string | null;
  payload: Record<string, unknown> | null;
};

export function parseErrorEnvelope(input: unknown): ErrorEnvelope {
  const payload = extractPayload(input);
  const payloadCode = payload ? asString(payload.code) : null;
  const payloadError = payload ? asString(payload.error) : null;
  const payloadMessage = payload ? asString(payload.message) : null;

  return {
    code: payloadCode ?? payloadError,
    message: payloadMessage ?? payloadError ?? readInputMessage(input),
    payload,
  };
}

function extractPayload(
  input: unknown,
  depth = 0,
): Record<string, unknown> | null {
  if (!input || depth > 3) {
    return null;
  }

  if (isRecord(input)) {
    return input;
  }

  if (typeof input === "string") {
    return parseJsonRecord(input);
  }

  if (input instanceof Error) {
    return (
      parseJsonRecord(input.message) ?? extractPayload(input.cause, depth + 1)
    );
  }

  return null;
}

function parseJsonRecord(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readInputMessage(input: unknown): string | null {
  if (typeof input === "string") {
    return input;
  }

  if (input instanceof Error) {
    return input.message;
  }

  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
