import type { UsageQuota } from "@acme/db/usage";
import { isRecord } from "~/lib/is-record";
import { type ErrorEnvelope, parseErrorEnvelope } from "./parsers";
import {
  USAGE_QUOTA_EXCEEDED_CODE,
  USAGE_QUOTA_EXCEEDED_ERROR,
  USAGE_QUOTA_EXCEEDED_MESSAGE,
  type UsageQuotaExceededPayload,
} from "./quota-payload";

export function parseUsageQuotaExceededPayload(
  input: unknown,
): UsageQuotaExceededPayload | null {
  return parseUsageQuotaExceededPayloadFromEnvelope(parseErrorEnvelope(input));
}

export function parseUsageQuotaExceededPayloadFromEnvelope(
  envelope: ErrorEnvelope,
): UsageQuotaExceededPayload | null {
  if (!isQuotaExceededCode(envelope.code) || !envelope.payload) {
    return null;
  }

  const usage = parseUsageQuota(envelope.payload.usage);
  if (!usage) {
    return null;
  }

  const payload = envelope.payload;

  return {
    code: USAGE_QUOTA_EXCEEDED_CODE,
    error: getString(payload.error) ?? USAGE_QUOTA_EXCEEDED_ERROR,
    message: getString(payload.message) ?? USAGE_QUOTA_EXCEEDED_MESSAGE,
    usage,
  };
}

function parseUsageQuota(value: unknown): UsageQuota | null {
  if (!isRecord(value)) {
    return null;
  }

  const canUse = getBoolean(value.canUse);
  const currentUsageUsd = getNumber(value.currentUsageUsd);
  const quotaUsd = getNumber(value.quotaUsd);
  const remainingQuotaUsd = getNumber(value.remainingQuotaUsd);
  const subscriptionType = getString(value.subscriptionType);
  const usagePeriodId = value.usagePeriodId;
  const periodEnd = value.periodEnd;

  if (
    canUse === null ||
    currentUsageUsd === null ||
    quotaUsd === null ||
    remainingQuotaUsd === null ||
    (subscriptionType !== "free" && subscriptionType !== "pro") ||
    (typeof usagePeriodId !== "string" && usagePeriodId !== null) ||
    (typeof periodEnd !== "string" &&
      periodEnd !== null &&
      typeof periodEnd !== "undefined")
  ) {
    return null;
  }

  return {
    canUse,
    currentUsageUsd,
    periodEnd: periodEnd ?? null,
    quotaUsd,
    remainingQuotaUsd,
    subscriptionType,
    usagePeriodId,
  };
}

function isQuotaExceededCode(code: string | null): boolean {
  return (
    code === USAGE_QUOTA_EXCEEDED_CODE || code === USAGE_QUOTA_EXCEEDED_ERROR
  );
}

function getString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function getNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function getBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}
