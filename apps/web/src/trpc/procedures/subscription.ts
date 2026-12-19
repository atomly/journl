import { prepareCheckout } from "@acme/auth";
import { CURRENT_STATUSES, findSubscription } from "@acme/db/usage";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure } from "../trpc";

/**
 * Create headers with only the cookie header needed for authentication
 */
function getAuthHeaders(headers: Headers): Headers {
  const authHeaders = new Headers();
  const cookieHeader = headers.get("cookie");

  if (cookieHeader) {
    authHeaders.set("cookie", cookieHeader);
  }

  return authHeaders;
}

const zProPlan = z.object({
  description: z.string().nullable(),
  displayName: z.string(),
  id: z.string(),
  interval: z.string(),
  name: z.string(),
  price: z.number(),
  quota: z.number(),
});

export const subscriptionRouter = {
  createBillingPortal: protectedProcedure
    .input(
      z.object({
        returnUrl: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.authApi.createBillingPortal({
        body: {
          locale: "en",
          referenceId: ctx.session.user.id,
          returnUrl: input.returnUrl,
        },
        headers: getAuthHeaders(ctx.headers),
      });
    }),
  /** The most recent subscription that ended, for people without a current one. */
  getEndedSubscription: protectedProcedure.query(async ({ ctx }) => {
    const subscription = await findSubscription(ctx.db, ctx.session.user.id, [
      "canceled",
    ]);
    return subscription ?? null;
  }),
  getProPlan: protectedProcedure.query(async ({ ctx }) => {
    const plan = await ctx.db.query.Plan.findFirst({
      where: (products, { and, ilike, eq }) =>
        and(eq(products.active, true), ilike(products.name, "%pro%")),
      with: {
        price: true,
      },
    });

    if (!plan?.price) {
      return null;
    }

    return zProPlan.parse({
      description: plan.description,
      displayName: plan.displayName,
      id: plan.id,
      interval: plan.price.recurring.interval,
      name: plan.name,
      price: plan.price.unitAmount,
      quota: plan.quota,
    });
  }),
  getSubscription: protectedProcedure.query(async ({ ctx }) => {
    const subscription = await findSubscription(
      ctx.db,
      ctx.session.user.id,
      CURRENT_STATUSES,
    ).catch((error) => {
      console.error("[getSubscription] Error:", error);
      return null;
    });

    if (!subscription?.plan) {
      return null;
    }

    return {
      ...subscription,
      plan: subscription.plan,
    };
  }),
  upgradeSubscription: protectedProcedure
    .input(
      z.object({
        annual: z.boolean().optional(),
        cancelUrl: z.string(),
        disableRedirect: z.boolean().optional(),
        metadata: z.record(z.string(), z.any()).optional(),
        plan: z.string(),
        referenceId: z.string().optional(),
        returnUrl: z.string(),
        seats: z.number().optional(),
        subscriptionId: z.string().optional(),
        successUrl: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await prepareCheckout(ctx.session.user.id);
      return ctx.authApi.upgradeSubscription({
        body: {
          annual: input.annual,
          cancelUrl: input.cancelUrl,
          disableRedirect: input.disableRedirect,
          metadata: input.metadata,
          plan: input.plan,
          referenceId: input.referenceId ?? ctx.session.user.id,
          returnUrl: input.returnUrl,
          seats: input.seats,
          subscriptionId: input.subscriptionId,
          successUrl: input.successUrl,
        },
        headers: getAuthHeaders(ctx.headers),
      });
    }),
} satisfies TRPCRouterRecord;
