import { and, eq, gt, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import type { DbTransaction } from "../client.ts";
import { Plan, Subscription, UsagePeriod, user } from "../schema.ts";
import {
  findActiveSubscription,
  getFreePeriodDates,
  getPaidPeriodDates,
  PAID_STATUSES,
  type PeriodDates,
} from "./usage-period.ts";
import { getPeriodUsageQuota, type UsageQuota } from "./usage-policy.ts";

type DbInstance = typeof import("../client.ts").db | DbTransaction;

const PERIOD_WITH_RELATIONS = {
  plan: true,
  subscription: {
    with: {
      plan: true,
    },
  },
  usageAggregate: true,
} as const;

export class UsageLimitError extends Error {
  readonly quotaStatus: UsageQuota;
  readonly status: UsageQuota;

  constructor(status: UsageQuota) {
    super("Usage quota exceeded");
    this.name = "UsageLimitError";
    this.quotaStatus = status;
    this.status = status;
  }
}

/** Find the recorded period that covers a date. Paid periods win over free ones. */
function findPeriodAtDate(db: DbInstance, userId: string, date: Date) {
  const at = date.toISOString();
  // Cancelling right away, or never paying, ends a paid period before its
  // recorded end.
  const endedSubscriptions = db
    .select({ id: Subscription.id })
    .from(Subscription)
    .where(
      and(
        eq(Subscription.referenceId, userId),
        or(
          lte(Subscription.endedAt, date),
          and(
            isNull(Subscription.endedAt),
            notInArray(Subscription.status, PAID_STATUSES),
          ),
        ),
      ),
    );
  return db.query.UsagePeriod.findFirst({
    orderBy: (fields, { asc, desc }) => [
      asc(sql`${fields.subscription_id} is null`),
      desc(fields.period_start),
      desc(fields.created_at),
    ],
    where: and(
      eq(UsagePeriod.user_id, userId),
      lte(UsagePeriod.period_start, at),
      gt(UsagePeriod.period_end, at),
      or(
        isNull(UsagePeriod.subscription_id),
        notInArray(UsagePeriod.subscription_id, endedSubscriptions),
      ),
    ),
    with: PERIOD_WITH_RELATIONS,
  });
}

/** Find the recorded period of a subscription that starts at a date. */
function findPaidPeriod(
  db: DbInstance,
  subscriptionId: string,
  { end, start }: PeriodDates,
) {
  return db.query.UsagePeriod.findFirst({
    orderBy: (fields, { desc }) => [
      desc(eq(fields.period_end, end.toISOString())),
      desc(fields.created_at),
    ],
    where: and(
      eq(UsagePeriod.subscription_id, subscriptionId),
      eq(UsagePeriod.period_start, start.toISOString()),
    ),
    with: PERIOD_WITH_RELATIONS,
  });
}

/** Webhooks and usage can create periods at the same time. Let one finish first. */
async function lockUsagePeriods(tx: DbTransaction, userId: string) {
  await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("no key update");
}

async function createFreePeriod(tx: DbTransaction, userId: string, date: Date) {
  const freePlan = await getPlanByName(tx, "free");
  const previous = await tx.query.UsagePeriod.findFirst({
    columns: { period_end: true },
    orderBy: (fields, { desc }) => desc(fields.period_end),
    where: and(
      eq(UsagePeriod.user_id, userId),
      lte(UsagePeriod.period_end, date.toISOString()),
    ),
  });
  const { end, start } = getFreePeriodDates(
    date,
    previous && new Date(previous.period_end),
  );
  await tx.insert(UsagePeriod).values({
    period_end: end.toISOString(),
    period_start: start.toISOString(),
    plan_id: freePlan.id,
    subscription_id: null,
    user_id: userId,
  });
}

async function savePaidPeriod(
  tx: DbTransaction,
  subscription: Subscription,
  dates: PeriodDates,
) {
  const { id, planName, referenceId } = subscription;
  if (!referenceId || !planName) throw new Error("Invalid subscription data");

  const plan = await getPlanByName(tx, planName);
  const period_end = dates.end.toISOString();
  const period_start = dates.start.toISOString();

  await tx
    .update(UsagePeriod)
    .set({ period_end: period_start })
    .where(
      and(
        eq(UsagePeriod.user_id, referenceId),
        isNull(UsagePeriod.subscription_id),
        lt(UsagePeriod.period_start, period_start),
        gt(UsagePeriod.period_end, period_start),
      ),
    );

  // The start identifies a paid period. Its end can move, for example when a
  // trial is extended, and its usage must stay with it.
  const existing = await findPaidPeriod(tx, id, dates);
  if (existing) {
    await tx
      .update(UsagePeriod)
      .set({ period_end, plan_id: plan.id })
      .where(eq(UsagePeriod.id, existing.id));
    return;
  }

  await tx
    .insert(UsagePeriod)
    .values({
      period_end,
      period_start,
      plan_id: plan.id,
      subscription_id: id,
      user_id: referenceId,
    })
    .onConflictDoUpdate({
      set: { plan_id: plan.id, subscription_id: id },
      target: [
        UsagePeriod.user_id,
        UsagePeriod.period_start,
        UsagePeriod.period_end,
      ],
    });
}

/** Record the dates that Stripe reported for a subscription's current period. */
export async function recordSubscriptionPeriod(
  db: DbInstance,
  subscription: Subscription,
) {
  const { periodEnd, periodStart, referenceId } = subscription;
  if (!referenceId || !periodStart || !periodEnd)
    throw new Error("Invalid subscription data");

  await db.transaction(async (tx) => {
    await lockUsagePeriods(tx, referenceId);
    await savePaidPeriod(tx, subscription, {
      end: periodEnd,
      start: periodStart,
    });
  });
}

export async function getUsagePeriod(db: DbInstance, userId: string) {
  return await findPeriodAtDate(db, userId, new Date());
}

/** Find the period that usage at a date belongs to, and create it when needed. */
export async function ensureUsagePeriodAtDate(
  db: DbInstance,
  userId: string,
  date: string,
) {
  const at = new Date(date);
  return await db.transaction(async (tx) => {
    await lockUsagePeriods(tx, userId);

    const subscription = await findActiveSubscription(tx, userId, at);
    const paidDates = subscription && getPaidPeriodDates(subscription, at);
    if (paidDates) await savePaidPeriod(tx, subscription, paidDates);
    else if (!(await findPeriodAtDate(tx, userId, at)))
      await createFreePeriod(tx, userId, at);

    const period = paidDates
      ? await findPaidPeriod(tx, subscription.id, paidDates)
      : await findPeriodAtDate(tx, userId, at);
    if (!period)
      throw new Error(`Failed to create usage period for user ${userId}`);
    return period;
  });
}

export async function ensureUsagePeriod(db: DbInstance, userId: string) {
  return await ensureUsagePeriodAtDate(db, userId, new Date().toISOString());
}

async function getPlanByName(db: DbInstance, planName: string) {
  const plan = await db.query.Plan.findFirst({
    where: eq(Plan.name, planName),
  });
  if (!plan) throw new Error(`Plan ${planName} not found`);
  return plan;
}

export async function getUsageQuota(
  db: DbInstance,
  userId: string,
): Promise<UsageQuota> {
  // Read-only path by design: quota checks must not create usage records.
  const now = new Date();
  const subscription = await findActiveSubscription(db, userId, now);
  const paidDates = subscription && getPaidPeriodDates(subscription, now);
  const period = paidDates
    ? await findPaidPeriod(db, subscription.id, paidDates)
    : await findPeriodAtDate(db, userId, now);
  if (period) return getPeriodUsageQuota(period);

  return getPeriodUsageQuota({
    id: null,
    period_end: paidDates?.end.toISOString(),
    plan: paidDates ? subscription.plan : await getPlanByName(db, "free"),
    subscription: paidDates ? { id: subscription.id } : null,
    usageAggregate: null,
  });
}

export async function assertUsageQuota(db: DbInstance, userId: string) {
  // Assertion is also read-only; this is used by query guards.
  const status = await getUsageQuota(db, userId);

  if (!status.canUse) {
    throw new UsageLimitError(status);
  }

  return status;
}
