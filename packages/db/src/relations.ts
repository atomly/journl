import { defineRelations } from "drizzle-orm";
import * as schema from "./schema.ts";

export const relations = defineRelations(schema, (r) => ({
  BlockEdge: {
    document: r.one.Document({
      from: r.BlockEdge.document_id,
      to: r.Document.id,
    }),
    from_node: r.one.BlockNode({
      from: r.BlockEdge.from_id,
      to: r.BlockNode.id,
    }),
    journal_entry: r.one.JournalEntry({
      from: r.BlockEdge.document_id,
      to: r.JournalEntry.document_id,
    }),
    page: r.one.Page({
      from: r.BlockEdge.document_id,
      to: r.Page.document_id,
    }),
    to_node: r.one.BlockNode({ from: r.BlockEdge.to_id, to: r.BlockNode.id }),
  },
  BlockNode: {
    document: r.one.Document({
      from: r.BlockNode.document_id,
      to: r.Document.id,
    }),
    journal_entry: r.one.JournalEntry({
      from: r.BlockNode.document_id,
      to: r.JournalEntry.document_id,
    }),
    page: r.one.Page({
      from: r.BlockNode.document_id,
      to: r.Page.document_id,
    }),
  },
  Document: {
    block_edges: r.many.BlockEdge({
      from: r.Document.id,
      to: r.BlockEdge.document_id,
    }),
    block_nodes: r.many.BlockNode({
      from: r.Document.id,
      to: r.BlockNode.document_id,
    }),
  },
  DocumentReference: {
    source_block: r.one.BlockNode({
      from: r.DocumentReference.source_block_id,
      to: r.BlockNode.id,
    }),
    source_document: r.one.Document({
      from: r.DocumentReference.source_document_id,
      to: r.Document.id,
    }),
  },
  JournalEntry: {
    block_edges: r.many.BlockEdge({
      from: r.JournalEntry.document_id,
      to: r.BlockEdge.document_id,
    }),
    block_nodes: r.many.BlockNode({
      from: r.JournalEntry.document_id,
      to: r.BlockNode.document_id,
    }),
  },
  Page: {
    block_edges: r.many.BlockEdge({
      from: r.Page.document_id,
      to: r.BlockEdge.document_id,
    }),
    block_nodes: r.many.BlockNode({
      from: r.Page.document_id,
      to: r.BlockNode.document_id,
    }),
  },
  Plan: {
    // Typed as present, but a new plan has no price until Stripe sends it.
    price: r.one.Price({
      from: r.Plan.id,
      optional: false,
      to: r.Price.planId,
    }),
  },
  Price: {
    plan: r.one.Plan({
      from: r.Price.planId,
      optional: false,
      to: r.Plan.id,
    }),
  },
  Subscription: {
    plan: r.one.Plan({ from: r.Subscription.planName, to: r.Plan.name }),
    user: r.one.user({ from: r.Subscription.referenceId, to: r.user.id }),
  },
  TreeEdge: {
    next_edge: r.one.TreeEdge({
      from: r.TreeEdge.next_edge_id,
      to: r.TreeEdge.id,
    }),
    node: r.one.TreeNode({ from: r.TreeEdge.node_id, to: r.TreeNode.id }),
    parent_node: r.one.TreeNode({
      from: r.TreeEdge.parent_node_id,
      to: r.TreeNode.id,
    }),
    prev_edge: r.one.TreeEdge({
      from: r.TreeEdge.prev_edge_id,
      to: r.TreeEdge.id,
    }),
  },
  TreeNode: {
    folder: r.one.Folder({ from: r.TreeNode.folder_id, to: r.Folder.id }),
    page: r.one.Page({ from: r.TreeNode.page_id, to: r.Page.id }),
  },
  UsagePeriod: {
    plan: r.one.Plan({ from: r.UsagePeriod.plan_id, to: r.Plan.id }),
    subscription: r.one.Subscription({
      from: r.UsagePeriod.subscription_id,
      to: r.Subscription.id,
    }),
    usageAggregate: r.one.UsageAggregate({
      from: [r.UsagePeriod.id, r.UsagePeriod.user_id],
      to: [r.UsageAggregate.usage_period_id, r.UsageAggregate.user_id],
    }),
    user: r.one.user({ from: r.UsagePeriod.user_id, to: r.user.id }),
  },
}));
