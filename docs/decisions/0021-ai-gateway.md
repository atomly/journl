# 0021 · Send model calls through AI Gateway and choose a model per task

Accepted · 2026-12-24

## Context

Every model call used OpenAI’s SDK with model names fixed in code. Trying
another model meant editing the agents, and an outage of one model stopped the
assistant. [#565](https://github.com/atomly/journl/issues/565) asks for one
place that names the model for each task.

Three parts of Journl depended on calling OpenAI directly: its hosted web
search, strict JSON output, and the names used to look up prices.

## Decision

[`models.ts`](../../apps/web/src/ai/models.ts) creates every model through
Vercel AI Gateway. It has one entry per task: chat, lookup, checker, research
and embedding. No other module imports a provider.

People choose the model for a conversation in the composer. It answers and
writes the edits they ask for. The browser may only send a model from
[`chat-models.ts`](../../apps/web/src/ai/chat-models.ts), so a request can’t
pick an expensive one. Quick lookups, edit checks and research use a smaller
model, which is an `AI_*_MODEL` setting.

```mermaid
flowchart LR
    Composer[Model chosen in the composer] --> Models[models.ts]
    Tasks[Lookup · checker · research] --> Models
    Embed[Search and embeddings] --> Models
    Models --> Gateway[AI Gateway] --> Provider[OpenAI or another provider]
    Models -->|"gateway, openai/gpt-5-mini"| Usage[Accounting workflow]
    Usage -->|"gpt-5-mini, openai.*"| Prices[(model_pricing)]
```

### Prices

The gateway reports its provider as `gateway` and the model as
`openai/gpt-5-mini`. Prices are stored as `gpt-5-mini` under
`openai.responses`. An exact match would find nothing, record a cost of zero
and stop usage limits from working. The accounting workflow takes the vendor
from the model ID and matches that vendor’s stored prices.

Reasoning tokens are part of the output tokens that providers report, at the
same price. The workflow records no separate cost for them.

### The gateway provider or Mastra’s router

Mastra can also reach the gateway from a model string. It uses the
OpenAI-compatible endpoint, which is a poor fit for provider tools and
Responses options. The AI SDK’s gateway provider passes both through, so
Journl uses that one.

## Consequences

- Changing a background task’s model is a setting. Offering another model for
  chat means adding it to `chat-models.ts`. Add its prices to `model_pricing`
  first. A model without a price still costs nothing and logs a warning.
- Chat and writing have no fallback. If the chosen model fails, the person sees
  an error and can pick another. Lookup falls back to the default chat model,
  and that call is charged at the price of the model that was asked for.
  [#566](https://github.com/atomly/journl/issues/566) covers recording the real
  cost of each call.
- Research needs an OpenAI model, because it uses OpenAI’s web search. The app
  refuses to start with another one.
- Mastra enables strict JSON only for direct OpenAI models. The writer and the
  checker ask for it themselves.
- The embedding model is not a setting. Vectors from two models can’t be
  compared, so changing it means embedding every document again. Each stored
  vector names its model, and search only reads vectors from the current one.
  [#727](https://github.com/atomly/journl/issues/727) describes how to switch
  without losing search in the meantime.
- Vercel deployments sign in to the gateway on their own. Local development
  needs `AI_GATEWAY_API_KEY`. Without it, AI calls fail and the rest works.

## Evidence

- [Gateway agent tests](../../apps/web/src/ai/server/gateway-agents.spec.ts) run the real research and checker agents against a stand-in gateway.
- [Pricing tests](../../apps/web/src/workflows/model-usage.integration.spec.ts) charge gateway usage at the prices stored before it.
- [Search tests](../../apps/web/src/ai/embed-query.integration.spec.ts) leave out vectors from another model.
