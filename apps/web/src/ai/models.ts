import { openai } from "@ai-sdk/openai";
import {
  createGateway,
  defaultSettingsMiddleware,
  type GatewayModelId,
  wrapLanguageModel,
} from "ai";
import { env } from "~/env";
import { type ChatModel, DEFAULT_CHAT_MODEL } from "./chat-models";

/**
 * Vercel AI Gateway. Deployments on Vercel sign in by themselves. Everywhere
 * else needs `AI_GATEWAY_API_KEY`, and calls fail with a clear error without it.
 */
const gateway = createGateway({
  apiKey: env.AI_GATEWAY_API_KEY,
  baseURL: env.AI_GATEWAY_URL,
});

/** Answer with another model when the first one is down. */
function withFallback(model: GatewayModelId, fallback: GatewayModelId) {
  return wrapLanguageModel({
    middleware: defaultSettingsMiddleware({
      settings: { providerOptions: { gateway: { models: [fallback] } } },
    }),
    model: gateway(model),
  });
}

/**
 * The model for each task. This is the only module that knows about providers.
 * People choose the model that answers and writes. The rest are settings: use
 * the `AI_*_MODEL` variable, and add the model's prices first, because usage
 * without a price costs nothing and never reaches a limit.
 */
export const models = {
  /**
   * Conversations in Ask Journl and the edits they make. There is no fallback,
   * so an answer never comes from a model the person did not choose.
   */
  chat: (model: ChatModel = DEFAULT_CHAT_MODEL) => gateway(model),
  /** Checks that an edit did what was asked. */
  checker: gateway(env.AI_CHECKER_MODEL),
  /**
   * Not a setting: stored vectors only match vectors from the same model.
   * Search ignores vectors from any other, so changing it means embedding
   * every document again.
   */
  embedding: gateway.embeddingModel("openai/text-embedding-3-small"),
  /** Quick questions about existing notes. */
  lookup: withFallback(env.AI_LOOKUP_MODEL, DEFAULT_CHAT_MODEL),
  /** Searches the public web. Must be an OpenAI model, because of `webSearch`. */
  research: gateway(env.AI_RESEARCH_MODEL),
};

/** OpenAI runs this search itself. The gateway passes it through. */
export const webSearch = openai.tools.webSearch();
