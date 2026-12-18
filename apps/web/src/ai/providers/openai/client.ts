import { createOpenAI } from "@ai-sdk/openai";
import { env } from "~/env";

/** OpenAI client for the whole app. Follows `OPENAI_API_URL`. */
export const openai = createOpenAI({
  apiKey: env.OPENAI_API_KEY,
  baseURL: env.OPENAI_API_URL,
});
