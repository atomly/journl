import { and, eq, inArray, sql } from "drizzle-orm";
import type { DbTransaction } from "../client.ts";
import { Subscription } from "../schema.ts";

type DbInstance = typeof import("../client.ts").db | DbTransaction;

const DAY = 24 * 60 * 60 * 1000;
const FREE_PERIOD = 30 * DAY;

/**
 * Someone keeps their paid plan while Stripe retries a failed payment
 * (`past_due`). When Stripe gives up, the status becomes `unpaid` or `canceled`.
 */
export const PAID_STATUSES = ["active", "trialing", "past_due"];

/** Statuses of a subscription that its owner can still fix or cancel. */
export const CURRENT_STATUSES = [...PAID_STATUSES, "unpaid", "paused"];

export function hasPaidAccess({ status }: Pick<Subscription, "status">) {
  return PAID_STATUSES.includes(status ?? "");
}

/**
 * The time that one allowance covers: from `start` up to, but not including,
 * `end`. The next period can start exactly at `end`, so no moment belongs to
 * two periods or to none.
 *
 * - Paid periods use Stripe's dates.
 * - Free periods last 30 days and end early when a paid one starts.
 */
export type PeriodDates = { end: Date; start: Date };

function covers({ end, start }: PeriodDates, date: Date) {
  return start <= date && date < end;
}

/**
 * Work out the free period for someone's first usage after their last period.
 *
 * Usage can be recorded at the same time or out of order. Starting with the day
 * instead of the exact moment gives all of it the same period.
 *
 * @param date - When the usage happened.
 * @param previousEnd - When the last period before `date` ended.
 */
export function getFreePeriodDates(
  date: Date,
  previousEnd?: Date | null,
): PeriodDates {
  const startOfDay = Math.floor(date.getTime() / DAY) * DAY;
  const start = Math.max(startOfDay, previousEnd?.getTime() ?? 0);
  return { end: new Date(start + FREE_PERIOD), start: new Date(start) };
}

/**
 * Find the paid period of a subscription that covers a date.
 *
 * Stripe reports a renewal shortly after it happens. Until then, assume one
 * more period of the same length, unless the subscription is set to end. The
 * webhook corrects its end.
 *
 * @returns `null` when the subscription does not cover the date.
 */
export function getPaidPeriodDates(
  subscription: Pick<
    Subscription,
    "cancelAt" | "cancelAtPeriodEnd" | "periodEnd" | "periodStart"
  >,
  date: Date,
): PeriodDates | null {
  const { cancelAt, cancelAtPeriodEnd, periodEnd, periodStart } = subscription;
  if (!periodStart || !periodEnd) return null;

  const current = { end: periodEnd, start: periodStart };
  if (covers(current, date)) return current;

  if (cancelAtPeriodEnd || (cancelAt && cancelAt <= periodEnd)) return null;
  const length = periodEnd.getTime() - periodStart.getTime();
  const next = {
    end: new Date(periodEnd.getTime() + length),
    start: periodEnd,
  };
  return covers(next, date) ? next : null;
}

/** Find the subscription that gives someone their paid plan, if any. */
export function findActiveSubscription(
  db: DbInstance,
  userId: string,
  date = new Date(),
) {
  return findSubscription(db, userId, PAID_STATUSES, date);
}

/** Find someone's subscription, with its plan and price, preferring one that covers the date. */
export function findSubscription(
  db: DbInstance,
  userId: string,
  statuses: string[],
  date = new Date(),
) {
  const at = date.toISOString();
  return db.query.Subscription.findFirst({
    orderBy: (fields, { asc, desc }) => [
      asc(
        sql`case when ${fields.periodStart} <= ${at} and ${fields.periodEnd} > ${at} then 0 else 1 end`,
      ),
      asc(sql`case when ${fields.status} = 'active' then 0 else 1 end`),
      asc(sql`case when ${fields.periodEnd} is null then 1 else 0 end`),
      desc(fields.periodEnd),
      desc(fields.updatedAt),
    ],
    where: and(
      eq(Subscription.referenceId, userId),
      inArray(Subscription.status, statuses),
    ),
    with: { plan: { with: { price: true } } },
  });
}
