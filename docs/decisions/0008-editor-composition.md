# 0008 · Let consumers assemble BetterEditor

Accepted · 2026-11-05 · Retrospective

## Context

Journl needs different toolbars, menus and navigation on different surfaces.
Recreating the editor when the layout or callbacks change risks losing the
selection, undo history or undelivered edits.

## Decision

Keep the Tiptap and ProseMirror engine, React controls, serialization and
collaboration in one BetterEditor package. Expose individual modules. Consumers
choose extensions and assemble controls directly. They own routing, styling,
persistence and menu choices. Keep the document and reference dependencies
explicit.

## Consequences

Consumers write the assembly code and decide when to reset the editor. Layout
changes can leave the same instance mounted. A consumer that omits a feature
must handle stored content that needs it without dropping that content. Optional
presentation alone gives no guarantee about bundle size.

## Evidence

- [#410](https://github.com/atomly/journl/pull/410) packaged the React editor.
- [#431](https://github.com/atomly/journl/pull/431) established the composition boundary.
- [#532](https://github.com/atomly/journl/pull/532) added a shared editing extension.
- See the [composition examples](../../packages/better-editor/README.md) and [Journl editor](../../apps/web/src/components/editor).
