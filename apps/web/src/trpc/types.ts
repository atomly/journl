import type { inferProcedureInput, inferProcedureOutput } from "@trpc/server";
import type { ApiRouter } from "./procedures";

export type { BlockTransaction } from "./shared/block-transaction";

/** A day in the journal. Without writing, it is only a date. */
export type JournalListEntry =
  | { date: string }
  | inferProcedureOutput<ApiRouter["journal"]["getFeed"]>["entries"][number];

export type Subscription = inferProcedureOutput<
  ApiRouter["subscription"]["getSubscription"]
>;

export type ProPlan = inferProcedureOutput<
  ApiRouter["subscription"]["getProPlan"]
>;

export type UpgradedSubscription = inferProcedureOutput<
  ApiRouter["subscription"]["upgradeSubscription"]
>;

export type BillingPortal = inferProcedureOutput<
  ApiRouter["subscription"]["createBillingPortal"]
>;

export type PaginatedPagesInput = inferProcedureInput<
  ApiRouter["pages"]["getPaginated"]
>;

export type PageListInput = inferProcedureInput<ApiRouter["pages"]["getAll"]>;

export type PageListItem = inferProcedureOutput<
  ApiRouter["pages"]["getAll"]
>["items"][number];

export type PaginatedTreeChildrenInput = inferProcedureInput<
  ApiRouter["tree"]["getChildrenPaginated"]
>;

export type PaginatedNestedFolderPagesInput = inferProcedureInput<
  ApiRouter["tree"]["getNestedPagesPaginated"]
>;
