import { getUsageQuota } from "@acme/db/usage";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { authenticatedProcedure } from "../trpc";

export const usageRouter = {
  // Query-only contract: this endpoint must not create UsagePeriod/UsageAggregate rows.
  getUsageQuota: authenticatedProcedure.query(async ({ ctx }) => {
    try {
      return await getUsageQuota(ctx.db, ctx.session.user.id);
    } catch (error) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to check usage",
      });
    }
  }),
} satisfies TRPCRouterRecord;
