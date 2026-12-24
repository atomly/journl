import {
  ModelPricing,
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
} from "@acme/db/schema";
import { USAGE_UNITS } from "@acme/db/usage";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import { runModelUsage } from "./model-usage";

const OWNER = "owner";

const fixture = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@acme/db/client", () => ({
  get db() {
    return fixture.db;
  },
}));

const { db } = createPostgresFixture({
  ModelPricing,
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
});
fixture.db = db;

beforeEach(async () => {
  await db.insert(user).values({
    email: "owner@example.invalid",
    id: OWNER,
    name: "Owner",
  });
  await db
    .insert(Plan)
    .values({ displayName: "Free", id: "free", name: "free", quota: 50 });
  // Stored before the gateway, with the names OpenAI's own SDK reports.
  const price = (model_provider: string, model_id: string, unit: string) => ({
    effective_date: "2026-01-01T00:00:00Z",
    model_id,
    model_provider,
    price_per_unit: "0.001",
    unit_type: unit,
  });
  await db
    .insert(ModelPricing)
    .values([
      price("openai.responses", "gpt-5-mini", USAGE_UNITS.INPUT_TOKENS),
      price("openai.responses", "gpt-5-mini", USAGE_UNITS.OUTPUT_TOKENS),
      price("openai.responses", "gpt-5-mini", USAGE_UNITS.REASONING_TOKENS),
      price("openai.embedding", "text-embedding-3-small", USAGE_UNITS.TOKENS),
      price("anthropic", "claude-haiku-4.5", USAGE_UNITS.INPUT_TOKENS),
      price("openaix.responses", "gpt-other", USAGE_UNITS.INPUT_TOKENS),
    ]);
});

afterEach(async () => {
  await db.delete(UsagePeriod);
  await db.delete(ModelPricing);
  await db.delete(Plan);
  await db.delete(user);
});

test.each([
  ["gateway", "openai/gpt-5-mini", USAGE_UNITS.INPUT_TOKENS, 2],
  ["gateway", "openai/text-embedding-3-small", USAGE_UNITS.TOKENS, 2],
  ["gateway", "anthropic/claude-haiku-4.5", USAGE_UNITS.INPUT_TOKENS, 2],
  // Work queued before the gateway shipped.
  ["openai.responses", "gpt-5-mini", USAGE_UNITS.INPUT_TOKENS, 2],
  // Another vendor's price never applies.
  ["gateway", "openai/gpt-other", USAGE_UNITS.INPUT_TOKENS, 0],
])(
  "usage from %s %s is charged at its stored price",
  async (modelProvider, modelId, unit, cost) => {
    const result = await runModelUsage({
      metrics: [{ quantity: 2000, unit }],
      modelId,
      modelProvider,
      userId: OWNER,
    });
    expect(result.costAdded).toBeCloseTo(cost);
    const [total] = await db.select().from(UsageAggregate);
    expect(Number(total?.total_cost ?? 0)).toBeCloseTo(cost);
  },
);

test("reasoning is charged once, as part of the output", async () => {
  const result = await runModelUsage({
    metrics: [
      { quantity: 1000, unit: USAGE_UNITS.INPUT_TOKENS },
      { quantity: 2000, unit: USAGE_UNITS.OUTPUT_TOKENS },
      { quantity: 1500, unit: USAGE_UNITS.REASONING_TOKENS },
    ],
    modelId: "openai/gpt-5-mini",
    modelProvider: "gateway",
    userId: OWNER,
  });
  expect(result.costAdded).toBeCloseTo(3);
});
