import type { inferProcedureInput, inferProcedureOutput } from "@trpc/server";
import type { z } from "zod/v4";
import type { ApiRouter } from "./procedures";
import type { zBlockTransactions } from "./shared/block-transaction";

export type BlockTransaction = z.infer<
  typeof zBlockTransactions
>["transactions"][number];

export type TimelineEntry = inferProcedureOutput<
  ApiRouter["journal"]["getTimeline"]
>["timeline"][number];

export type JournalEntry = inferProcedureOutput<
  ApiRouter["journal"]["getEntries"]
>["timeline"][number];

export type JournalListEntry = TimelineEntry | JournalEntry;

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

export type LibraryPagesInput = inferProcedureInput<
  ApiRouter["pages"]["getAll"]
>;

export type LibraryPage = inferProcedureOutput<
  ApiRouter["pages"]["getAll"]
>["items"][number];

export type PaginatedTreeChildrenInput = inferProcedureInput<
  ApiRouter["tree"]["getChildrenPaginated"]
>;

export type PaginatedNestedFolderPagesInput = inferProcedureInput<
  ApiRouter["tree"]["getNestedPagesPaginated"]
>;

export type InfiniteJournalEntriesInput = inferProcedureInput<
  ApiRouter["journal"]["getTimeline"]
>;

export type InfiniteEntriesInput = inferProcedureInput<
  ApiRouter["journal"]["getEntries"]
>;
