import type { GatewayModelId } from "ai";
import { z } from "zod";

/** `GatewayModelId` also accepts any string. Keep only the names it lists. */
type KnownModelId<Id = GatewayModelId> = Id extends string
  ? Record<never, never> extends Record<Id, unknown>
    ? never
    : Id
  : never;

/**
 * Models people can choose in the composer. The browser may only ask for one
 * of these. Add a model's prices to `model_pricing` before listing it here.
 */
export const zChatModel = z.enum([
  "openai/gpt-5-mini",
  "openai/gpt-6-luna",
] satisfies KnownModelId[]);

export type ChatModel = z.infer<typeof zChatModel>;

export const DEFAULT_CHAT_MODEL: ChatModel = "openai/gpt-5-mini";
