# 0009 · Separate chat streams from validated document edits

Accepted · 2026-11-11 · Retrospective

## Context

A model can return well-formed output that leaves a requested table incomplete.
A user can also switch documents during generation. Receiving a chat message
alone says little about which edits can safely be saved.

## Decision

Use native AI SDK message state in Journl and reusable AI Elements for
presentation. The authenticated server runs Mastra, checks thread ownership and
attributes usage to the session user. The document writer compiles structured
operations and checks their effect against the request. Bind edits to their
intended document and scope.

## Consequences

The UI can preview generated changes before a commit. It must distinguish a
preview from a saved revision and handle incomplete output and cancellation.
Server edits and undo now use the [shared writer](0014-document-sessions.md). A
selection preview stays local until accepted.

## Evidence

- [#436](https://github.com/atomly/journl/pull/436) established the authenticated chat server.
- [#437](https://github.com/atomly/journl/pull/437) adopted AI Elements and validated streamed operations.
- [#539](https://github.com/atomly/journl/pull/539) routed agent commits through the shared writer.
- See [chat](../../apps/web/src/ai/server/chat.ts), [writer checks](../../apps/web/src/ai/server/document-writer-check.ts) and [edit targeting](../../apps/web/src/ai/client/document-edit-target.ts).
