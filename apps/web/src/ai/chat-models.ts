import { z } from "zod";

/**
 * Models people can choose in the composer, named as AI Gateway names them.
 * The browser may only ask for one of these. Add a model's prices to
 * `model_pricing` before listing it here.
 */
export const zChatModel = z.enum(["openai/gpt-5-mini", "openai/gpt-6-luna"]);

export type ChatModel = z.infer<typeof zChatModel>;

export const CHAT_MODEL_LABELS = {
  "openai/gpt-5-mini": "GPT-5 mini",
  "openai/gpt-6-luna": "GPT-6 Luna",
} satisfies Record<ChatModel, string>;

export const DEFAULT_CHAT_MODEL: ChatModel = "openai/gpt-5-mini";
