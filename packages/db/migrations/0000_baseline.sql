CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TYPE "public"."block_edge_type" AS ENUM('sibling');--> statement-breakpoint
CREATE TYPE "public"."tree_node_type" AS ENUM('folder', 'page');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" varchar(1024),
	"password" text,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL
);--> statement-breakpoint
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invite_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(4096) NOT NULL,
	"max_uses" integer DEFAULT 1 NOT NULL,
	"used_count" integer DEFAULT 0 NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp,
	"consumed_at" timestamp,
	"last_used_at" timestamp,
	"last_used_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "invite_code_code_unique" UNIQUE("code")
);--> statement-breakpoint
ALTER TABLE "invite_code" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"email" varchar(255) NOT NULL,
	"role" varchar(50),
	"status" varchar(50) DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp NOT NULL,
	"inviter_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "invitation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "member" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" varchar(50) DEFAULT 'member' NOT NULL,
	"created_at" timestamp NOT NULL
);--> statement-breakpoint
ALTER TABLE "member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organization" (
	"id" text PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"slug" varchar(50),
	"logo" varchar(1024),
	"created_at" timestamp NOT NULL,
	"metadata" varchar(1024),
	CONSTRAINT "organization_slug_unique" UNIQUE("slug")
);--> statement-breakpoint
ALTER TABLE "organization" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" varchar(45),
	"user_agent" varchar(1024),
	"user_id" text NOT NULL,
	"active_organization_id" varchar(255),
	CONSTRAINT "session_token_unique" UNIQUE("token")
);--> statement-breakpoint
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"email" varchar(255) NOT NULL,
	"email_verified" boolean NOT NULL,
	"stripe_customer_id" varchar(255),
	"image" varchar(4096),
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);--> statement-breakpoint
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" varchar(255) NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp,
	"updated_at" timestamp
);--> statement-breakpoint
ALTER TABLE "verification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan" (
	"id" text PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"display_name" varchar(100) NOT NULL,
	"description" varchar(1000),
	"active" boolean DEFAULT true NOT NULL,
	"quota" integer NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "plan_name_unique" UNIQUE("name")
);--> statement-breakpoint
ALTER TABLE "plan" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "price" (
	"id" text PRIMARY KEY NOT NULL,
	"plan_id" text NOT NULL,
	"nickname" varchar(100),
	"currency" varchar(10) NOT NULL,
	"unit_amount" integer NOT NULL,
	"recurring" jsonb NOT NULL,
	"type" varchar(20) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"lookup_key" varchar(255),
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "price_plan_id_unique" UNIQUE("plan_id"),
	CONSTRAINT "price_plan_id_active" UNIQUE("plan_id","active")
);--> statement-breakpoint
ALTER TABLE "price" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"reference_id" text,
	"plan_name" text,
	"stripe_customer_id" varchar(255),
	"stripe_subscription_id" varchar(255),
	"seats" integer,
	"status" varchar(50) DEFAULT 'incomplete',
	"period_start" timestamp,
	"period_end" timestamp,
	"trial_start" timestamp,
	"trial_end" timestamp,
	"cancel_at_period_end" boolean,
	"cancel_at" timestamp,
	"canceled_at" timestamp,
	"ended_at" timestamp,
	"billing_interval" varchar(50),
	"stripe_schedule_id" varchar(255),
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL
);--> statement-breakpoint
ALTER TABLE "subscription" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "block_edge" (
	"type" "block_edge_type",
	"user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "block_edge_from_id_to_id_pk" PRIMARY KEY("from_id","to_id")
);--> statement-breakpoint
ALTER TABLE "block_edge" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "block_node" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"parent_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "block_data_size" CHECK (length("block_node"."data"::text) <= 10485760)
);--> statement-breakpoint
ALTER TABLE "block_node" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_collaboration" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"state" text NOT NULL,
	"structure_revision" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
ALTER TABLE "document_collaboration" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_commit" (
	"document_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"previous_state" text,
	"revision" integer NOT NULL,
	CONSTRAINT "document_commit_document_id_id_pk" PRIMARY KEY("document_id","id")
);--> statement-breakpoint
ALTER TABLE "document_commit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_embedding_outbox" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"document_updated_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"dispatched_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "document_embedding_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_embedding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"vector" vector(1536) NOT NULL,
	"chunk_id" integer NOT NULL,
	"chunk_markdown_text" text NOT NULL,
	"chunk_raw_text" text NOT NULL,
	"metadata" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chunk_markdown_text_length" CHECK (length("document_embedding"."chunk_markdown_text") <= 1048576),
	CONSTRAINT "chunk_raw_text_length" CHECK (length("document_embedding"."chunk_raw_text") <= 1048576)
);--> statement-breakpoint
ALTER TABLE "document_embedding" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "block_search_text" (
	"user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"block_id" uuid NOT NULL,
	"search_text" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "block_search_text" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_reference" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"source_document_id" uuid NOT NULL,
	"source_block_id" uuid NOT NULL,
	"occurrence_path" varchar(256) NOT NULL,
	"target_identity" text DEFAULT 'explicit' NOT NULL,
	"target_kind" text NOT NULL,
	"target_document_id" uuid,
	"target_block_id" uuid,
	"target_url" varchar(2048),
	"target_key" text NOT NULL,
	"presentation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_reference_target_kind_check" CHECK (("document_reference"."target_kind" = 'document' AND "document_reference"."target_document_id" IS NOT NULL AND "document_reference"."target_url" IS NULL) OR ("document_reference"."target_kind" = 'external' AND "document_reference"."target_document_id" IS NULL AND "document_reference"."target_block_id" IS NULL AND "document_reference"."target_url" IS NOT NULL)),
	CONSTRAINT "document_reference_presentation_check" CHECK ("document_reference"."presentation" IN ('link', 'badge', 'card', 'embed')),
	CONSTRAINT "document_reference_identity_check" CHECK ("document_reference"."target_identity" IN ('route', 'explicit')),
	CONSTRAINT "document_reference_block_target_check" CHECK ("document_reference"."target_block_id" IS NULL OR "document_reference"."target_kind" = 'document')
);--> statement-breakpoint
ALTER TABLE "document_reference" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "document" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_cluster" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"manual_name" text,
	"retired_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "explore_cluster" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_cluster_lineage" (
	"user_id" text NOT NULL,
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"source_revision" integer DEFAULT 0 NOT NULL,
	"kind" text DEFAULT 'replacement' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "explore_cluster_lineage_revision_kind_pk" PRIMARY KEY("from_id","to_id","source_revision","kind"),
	CONSTRAINT "explore_lineage_kind" CHECK ("explore_cluster_lineage"."kind" in ('split', 'merge', 'replacement'))
);--> statement-breakpoint
ALTER TABLE "explore_cluster_lineage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_cluster_member" (
	"user_id" text NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"cluster_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"role" text NOT NULL,
	"evidence_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "explore_cluster_member_snapshot_id_cluster_id_document_id_pk" PRIMARY KEY("snapshot_id","cluster_id","document_id"),
	CONSTRAINT "explore_member_role" CHECK ("explore_cluster_member"."role" in ('primary', 'related'))
);--> statement-breakpoint
ALTER TABLE "explore_cluster_member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_cluster_snapshot" (
	"user_id" text NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"cluster_id" uuid NOT NULL,
	"generated_name" text NOT NULL,
	"representatives" jsonb NOT NULL,
	"primary_count" integer NOT NULL,
	"related_count" integer NOT NULL,
	"source_count" integer NOT NULL,
	"last_activity" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "explore_cluster_snapshot_snapshot_id_cluster_id_pk" PRIMARY KEY("snapshot_id","cluster_id")
);--> statement-breakpoint
ALTER TABLE "explore_cluster_snapshot" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_cluster_source" (
	"user_id" text NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"cluster_id" uuid NOT NULL,
	"target_key" text NOT NULL,
	"url" text NOT NULL,
	"document_count" integer NOT NULL,
	CONSTRAINT "explore_cluster_source_snapshot_id_cluster_id_target_key_pk" PRIMARY KEY("snapshot_id","cluster_id","target_key")
);--> statement-breakpoint
ALTER TABLE "explore_cluster_source" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_refresh_outbox" (
	"user_id" text PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dispatched_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "explore_refresh_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_snapshot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"source_revision" integer NOT NULL,
	"algorithm_version" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "explore_snapshot_ready" CHECK ("explore_snapshot"."status" = 'ready')
);--> statement-breakpoint
ALTER TABLE "explore_snapshot" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "explore_state" (
	"user_id" text PRIMARY KEY NOT NULL,
	"source_revision" integer DEFAULT 0 NOT NULL,
	"published_revision" integer DEFAULT -1 NOT NULL,
	"active_snapshot_id" uuid,
	"dirty_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "explore_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "folder_deletion_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dispatched_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "folder_deletion_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "folder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" varchar(500) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "folder" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "journal_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_entry_unique_user_date" UNIQUE("user_id","date")
);--> statement-breakpoint
ALTER TABLE "journal_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "journal_reservation" (
	"date" date NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "journal_reservation_user_id_date_pk" PRIMARY KEY("user_id","date"),
	CONSTRAINT "journal_reservation_document_id_unique" UNIQUE("document_id")
);--> statement-breakpoint
ALTER TABLE "journal_reservation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"title" varchar(500) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "page" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tree_edge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"node_id" uuid NOT NULL,
	"parent_node_id" uuid,
	"prev_edge_id" uuid,
	"next_edge_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tree_edge_not_self_prev" CHECK ("tree_edge"."id" <> "tree_edge"."prev_edge_id"),
	CONSTRAINT "tree_edge_not_self_next" CHECK ("tree_edge"."id" <> "tree_edge"."next_edge_id")
);--> statement-breakpoint
ALTER TABLE "tree_edge" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tree_node" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"node_type" "tree_node_type" NOT NULL,
	"folder_id" uuid,
	"page_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tree_node_exactly_one_type_target" CHECK ((case when "tree_node"."folder_id" is null then 0 else 1 end) + (case when "tree_node"."page_id" is null then 0 else 1 end) = 1),
	CONSTRAINT "tree_node_folder_target_matches_type" CHECK (("tree_node"."node_type" != 'folder') or ("tree_node"."folder_id" is not null and "tree_node"."page_id" is null)),
	CONSTRAINT "tree_node_page_target_matches_type" CHECK (("tree_node"."node_type" != 'page') or ("tree_node"."page_id" is not null and "tree_node"."folder_id" is null))
);--> statement-breakpoint
ALTER TABLE "tree_node" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_pricing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"model_id" varchar(255) NOT NULL,
	"model_provider" varchar(100) NOT NULL,
	"unit_type" varchar(50) NOT NULL,
	"price_per_unit" numeric(12, 8) NOT NULL,
	"effective_date" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_pricing_unique" UNIQUE("model_id","model_provider","unit_type","effective_date")
);--> statement-breakpoint
ALTER TABLE "model_pricing" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_aggregate" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"usage_period_id" uuid NOT NULL,
	"total_cost" numeric(10, 6) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_aggregate_user_period_unique" UNIQUE("user_id","usage_period_id")
);--> statement-breakpoint
ALTER TABLE "usage_aggregate" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_period" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"plan_id" text,
	"subscription_id" text,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_period_user_period" UNIQUE("user_id","period_start","period_end")
);--> statement-breakpoint
ALTER TABLE "usage_period" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "plan_name_lower" ON "plan" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "subscription_status" ON "subscription" USING btree ("status");--> statement-breakpoint
CREATE INDEX "subscription_stripe_customer_id" ON "subscription" USING btree ("stripe_customer_id");--> statement-breakpoint
CREATE INDEX "subscription_stripe_subscription_id" ON "subscription" USING btree ("stripe_subscription_id");--> statement-breakpoint
CREATE INDEX "document_commit_document_id_revision_index" ON "document_commit" USING btree ("document_id","revision");--> statement-breakpoint
CREATE INDEX "document_embedding_hnsw_index" ON "document_embedding" USING hnsw ("vector" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "block_search_text_owner_document_block_index" ON "block_search_text" USING btree ("user_id","document_id","block_id");--> statement-breakpoint
CREATE UNIQUE INDEX "block_search_text_block_unique" ON "block_search_text" USING btree ("block_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_reference_source_path_unique" ON "document_reference" USING btree ("source_block_id","occurrence_path");--> statement-breakpoint
CREATE INDEX "document_reference_incoming_index" ON "document_reference" USING btree ("user_id","target_document_id","target_identity","target_block_id","source_document_id","source_block_id");--> statement-breakpoint
CREATE INDEX "document_reference_outgoing_index" ON "document_reference" USING btree ("user_id","source_document_id","source_block_id");--> statement-breakpoint
CREATE INDEX "document_reference_external_index" ON "document_reference" USING btree ("user_id","target_key");--> statement-breakpoint
CREATE UNIQUE INDEX "document_owner_id" ON "document" USING btree ("user_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "explore_cluster_owner_id" ON "explore_cluster" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "explore_lineage_owner_from" ON "explore_cluster_lineage" USING btree ("user_id","from_id");--> statement-breakpoint
CREATE UNIQUE INDEX "explore_primary_membership" ON "explore_cluster_member" USING btree ("snapshot_id","document_id") WHERE "explore_cluster_member"."role" = 'primary';--> statement-breakpoint
CREATE INDEX "explore_member_document" ON "explore_cluster_member" USING btree ("user_id","snapshot_id","document_id");--> statement-breakpoint
CREATE INDEX "explore_member_cluster" ON "explore_cluster_member" USING btree ("user_id","snapshot_id","cluster_id","role","document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "explore_summary_owner_key" ON "explore_cluster_snapshot" USING btree ("user_id","snapshot_id","cluster_id");--> statement-breakpoint
CREATE INDEX "explore_summary_activity" ON "explore_cluster_snapshot" USING btree ("user_id","snapshot_id","last_activity" DESC NULLS LAST,"cluster_id");--> statement-breakpoint
CREATE UNIQUE INDEX "explore_snapshot_owner_id" ON "explore_snapshot" USING btree ("user_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "explore_snapshot_revision" ON "explore_snapshot" USING btree ("user_id","source_revision","algorithm_version");--> statement-breakpoint
CREATE INDEX "folder_deletion_outbox_owner_idx" ON "folder_deletion_outbox" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "folder_user_id_updated_at_desc_id_desc_index" ON "folder" USING btree ("user_id","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "journal_entry_user_id_date_desc_index" ON "journal_entry" USING btree ("user_id","date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "page_user_id_updated_at_desc_index" ON "page" USING btree ("user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "tree_edge_user_node_unique_idx" ON "tree_edge" USING btree ("user_id","node_id");--> statement-breakpoint
CREATE INDEX "tree_edge_user_parent_idx" ON "tree_edge" USING btree ("user_id","parent_node_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tree_edge_user_parent_prev_unique_idx" ON "tree_edge" USING btree ("user_id","parent_node_id","prev_edge_id") WHERE "tree_edge"."prev_edge_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "tree_edge_user_parent_next_unique_idx" ON "tree_edge" USING btree ("user_id","parent_node_id","next_edge_id") WHERE "tree_edge"."next_edge_id" is not null;--> statement-breakpoint
CREATE INDEX "tree_node_user_id_id_idx" ON "tree_node" USING btree ("user_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "tree_node_user_folder_unique_idx" ON "tree_node" USING btree ("user_id","folder_id") WHERE "tree_node"."folder_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "tree_node_user_page_unique_idx" ON "tree_node" USING btree ("user_id","page_id") WHERE "tree_node"."page_id" is not null;--> statement-breakpoint
CREATE INDEX "tree_node_user_node_type_idx" ON "tree_node" USING btree ("user_id","node_type");--> statement-breakpoint
CREATE INDEX "model_pricing_model_provider" ON "model_pricing" USING btree ("model_id","model_provider");--> statement-breakpoint
CREATE INDEX "model_pricing_effective_date" ON "model_pricing" USING btree ("effective_date");--> statement-breakpoint
CREATE INDEX "usage_aggregate_user_period" ON "usage_aggregate" USING btree ("user_id","usage_period_id");--> statement-breakpoint
CREATE INDEX "usage_period_user_dates" ON "usage_period" USING btree ("user_id","period_start","period_end");--> statement-breakpoint
CREATE INDEX "usage_period_subscription" ON "usage_period" USING btree ("subscription_id");--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite_code" ADD CONSTRAINT "invite_code_last_used_by_user_id_user_id_fk" FOREIGN KEY ("last_used_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviter_id_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_plan_id_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_reference_id_user_id_fk" FOREIGN KEY ("reference_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_plan_name_plan_name_fk" FOREIGN KEY ("plan_name") REFERENCES "public"."plan"("name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_edge" ADD CONSTRAINT "block_edge_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_edge" ADD CONSTRAINT "block_edge_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_edge" ADD CONSTRAINT "block_edge_from_id_block_node_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."block_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_edge" ADD CONSTRAINT "block_edge_to_id_block_node_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."block_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_node" ADD CONSTRAINT "block_node_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_node" ADD CONSTRAINT "block_node_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_node" ADD CONSTRAINT "block_node_parent_id_block_node_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."block_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_collaboration" ADD CONSTRAINT "document_collaboration_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_commit" ADD CONSTRAINT "document_commit_document_id_document_collaboration_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document_collaboration"("document_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_embedding_outbox" ADD CONSTRAINT "document_embedding_outbox_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_embedding" ADD CONSTRAINT "document_embedding_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_embedding" ADD CONSTRAINT "document_embedding_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_search_text" ADD CONSTRAINT "block_search_text_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_search_text" ADD CONSTRAINT "block_search_text_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_search_text" ADD CONSTRAINT "block_search_text_block_id_block_node_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."block_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_reference" ADD CONSTRAINT "document_reference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_reference" ADD CONSTRAINT "document_reference_source_document_id_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_reference" ADD CONSTRAINT "document_reference_source_block_id_block_node_id_fk" FOREIGN KEY ("source_block_id") REFERENCES "public"."block_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster" ADD CONSTRAINT "explore_cluster_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_lineage" ADD CONSTRAINT "explore_cluster_lineage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_lineage" ADD CONSTRAINT "explore_cluster_lineage_user_id_from_id_explore_cluster_user_id_id_fk" FOREIGN KEY ("user_id","from_id") REFERENCES "public"."explore_cluster"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_lineage" ADD CONSTRAINT "explore_cluster_lineage_user_id_to_id_explore_cluster_user_id_id_fk" FOREIGN KEY ("user_id","to_id") REFERENCES "public"."explore_cluster"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_member" ADD CONSTRAINT "explore_cluster_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_member" ADD CONSTRAINT "explore_cluster_member_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_member" ADD CONSTRAINT "explore_cluster_member_user_id_document_id_document_user_id_id_fk" FOREIGN KEY ("user_id","document_id") REFERENCES "public"."document"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_member" ADD CONSTRAINT "explore_cluster_member_user_id_snapshot_id_cluster_id_explore_cluster_snapshot_user_id_snapshot_id_cluster_id_fk" FOREIGN KEY ("user_id","snapshot_id","cluster_id") REFERENCES "public"."explore_cluster_snapshot"("user_id","snapshot_id","cluster_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_snapshot" ADD CONSTRAINT "explore_cluster_snapshot_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_snapshot" ADD CONSTRAINT "explore_cluster_snapshot_user_id_snapshot_id_explore_snapshot_user_id_id_fk" FOREIGN KEY ("user_id","snapshot_id") REFERENCES "public"."explore_snapshot"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_snapshot" ADD CONSTRAINT "explore_cluster_snapshot_user_id_cluster_id_explore_cluster_user_id_id_fk" FOREIGN KEY ("user_id","cluster_id") REFERENCES "public"."explore_cluster"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_source" ADD CONSTRAINT "explore_cluster_source_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_cluster_source" ADD CONSTRAINT "explore_cluster_source_user_id_snapshot_id_cluster_id_explore_cluster_snapshot_user_id_snapshot_id_cluster_id_fk" FOREIGN KEY ("user_id","snapshot_id","cluster_id") REFERENCES "public"."explore_cluster_snapshot"("user_id","snapshot_id","cluster_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_refresh_outbox" ADD CONSTRAINT "explore_refresh_outbox_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_snapshot" ADD CONSTRAINT "explore_snapshot_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_state" ADD CONSTRAINT "explore_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explore_state" ADD CONSTRAINT "explore_state_snapshot_owner_fk" FOREIGN KEY ("user_id","active_snapshot_id") REFERENCES "public"."explore_snapshot"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folder_deletion_outbox" ADD CONSTRAINT "folder_deletion_outbox_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folder" ADD CONSTRAINT "folder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_reservation" ADD CONSTRAINT "journal_reservation_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_reservation" ADD CONSTRAINT "journal_reservation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page" ADD CONSTRAINT "page_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page" ADD CONSTRAINT "page_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_edge" ADD CONSTRAINT "tree_edge_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_edge" ADD CONSTRAINT "tree_edge_node_id_tree_node_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."tree_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_edge" ADD CONSTRAINT "tree_edge_parent_node_id_tree_node_id_fk" FOREIGN KEY ("parent_node_id") REFERENCES "public"."tree_node"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_edge" ADD CONSTRAINT "tree_edge_prev_edge_id_tree_edge_id_fk" FOREIGN KEY ("prev_edge_id") REFERENCES "public"."tree_edge"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_edge" ADD CONSTRAINT "tree_edge_next_edge_id_tree_edge_id_fk" FOREIGN KEY ("next_edge_id") REFERENCES "public"."tree_edge"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_node" ADD CONSTRAINT "tree_node_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_node" ADD CONSTRAINT "tree_node_folder_id_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folder"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_node" ADD CONSTRAINT "tree_node_page_id_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_aggregate" ADD CONSTRAINT "usage_aggregate_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_aggregate" ADD CONSTRAINT "usage_aggregate_usage_period_id_usage_period_id_fk" FOREIGN KEY ("usage_period_id") REFERENCES "public"."usage_period"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_period" ADD CONSTRAINT "usage_period_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_period" ADD CONSTRAINT "usage_period_plan_id_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_period" ADD CONSTRAINT "usage_period_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscription"("id") ON DELETE no action ON UPDATE no action;
