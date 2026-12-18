# Editor content inventory

Use this checklist when changing the [document contract](../../packages/document/README.md)
or editor adapter. Preserve stored type names, identities, nesting, reference
targets and recovery behavior. The [accepted content snapshot](../../packages/document/src/accepted-content.json)
records the historical block, inline, style, and property definitions.

[Shared synthetic fixtures](../../packages/document/src/fixtures.ts) cover all
historical block, inline and style definitions, nested writing, both table
cell encodings, stable IDs, references, Unicode, media metadata, and historical
row shapes. These examples contain no production content.

[Document checks](../../packages/document/src/historical-content.spec.ts) retain
coverage, storage round trips, readable lossy exports, and raw recovery evidence.
[BetterEditor adapter checks](../../packages/better-editor/src/serialization/adapter.spec.ts)
exercise the current Tiptap schema and serialized storage with the same fixtures.

See the [test commands](../../README.md#contributing) for unit and browser checks.

Unknown blocks, malformed payloads, missing parents, and invalid ordering must
retain complete independent raw copies for recovery. Do not coerce them into
empty paragraphs or save a partial document. JSON is lossless; Markdown/HTML
exports deliberately retain readable reference labels and URLs, not live embeds.

[Read-only inventory SQL](production-shapes.sql) and its disposable-database
[integration test](../../apps/web/src/testing/editor-inventory/production-shapes.integration.spec.ts)
report counts and shapes without authored content or identifiers.
Synthetic tests do not establish which shapes exist in production.

Browser acceptance must use the actual app, authentication, routes, editor, and
storage. Record failures and skips accurately. Physical-device keyboard, IME,
selection, and live-provider AI acceptance remain separate from codec checks.
