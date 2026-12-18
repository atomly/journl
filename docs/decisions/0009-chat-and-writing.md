# 0009 · Separate chat streams from validated document edits

Accepted · 2026-11-11 · Retrospective

## Context

A model can return well-formed output that leaves a requested table incomplete.
A user can also switch documents during generation. Receiving a chat message
alone says little about which edits can safely be saved.

Before #436 the chat route mixed transport, usage, request context and agent
configuration. It cast a legacy stream to the newer SDK shape. Moving to
validated native messages gave the UI and server a shared protocol while
leaving application decisions about memory and document access on the server.

## Decision

Use native AI SDK message state in Journl and reusable AI Elements for
presentation. The authenticated server runs Mastra, checks thread ownership and
attributes usage to the session user. The document writer compiles structured
operations and checks their effect against the request. Bind edits to their
intended document and scope.

## Two ways an edit reaches a note

```mermaid
sequenceDiagram
    participant UI as Journl
    participant API as Writer route
    participant AI as Writer agent
    participant Doc as Document session
    UI->>API: Request a scoped edit
    API->>API: Authenticate, check quota and parse request
    opt Direct save
        API->>Doc: Check access and open server draft
        Doc-->>API: Saved blocks and base revision
    end
    API->>AI: Generate structured operations
    AI-->>API: Proposed changes
    API->>API: Compile operations and check result
    alt Selection preview
        API-->>UI: Generated operations
        UI->>Doc: Apply only if accepted and still valid
    else Direct save
        API->>Doc: Commit with run ID and original base
        Doc-->>API: Commit result
        API-->>UI: Report outcome
    end
```

The diagram follows the writer endpoint. Chat supplies the intent. The writer route decides which document
can change. With a save target, it checks the protocol and opens a server
draft under the authenticated session. It replaces the request’s blocks
with the saved blocks before generation. Without that target, a selection
can be previewed against local content, including unsaved writing. Previewing
an empty journal date does not create an entry.

### Why validating the shape is insufficient

Suppose the request asks for a new column in an existing table. A valid list
of cell operations can still leave half the rows unchanged. The compiler
maps model output onto stored identities, and the writer checks the proposed
result before reporting completion. A partial stream can show progress without
granting permission to persist each fragment.

### Thread ownership

A chat thread is also an access boundary. The server validates UI messages,
derives user context from the session and checks ownership for a non-default
thread. Client-supplied model execution settings cannot establish identity.

## Consequences

The UI can preview generated changes before a commit. It must distinguish a
preview from a saved revision and handle incomplete output and cancellation.
Server edits and undo now use the [shared writer](0014-document-sessions.md). A
selection preview stays local until accepted.

When a selection moves, verify that its mapped target still exists. A canceled
or malformed response must not silently apply to the newly focused note.
After a direct write, use the [commit receipt](0014-document-sessions.md)
to distinguish a completed operation from a stream that ended early.
Cancellation before commit and cancellation after commit have different
outcomes. A closed connection alone cannot prove a rollback.

## Evidence

- [Writer route](../../apps/web/src/app/api/ai/document-writer/route.ts) separates direct commits from previews.
- [Chat request validation](../../apps/web/src/ai/server/chat-request.ts) and [edit session tests](../../apps/web/src/ai/client/document-edit-session.spec.ts) cover the two boundaries.
- [#436](https://github.com/atomly/journl/pull/436) established the authenticated chat server.
- [#437](https://github.com/atomly/journl/pull/437) adopted AI Elements and validated streamed operations.
- [#539](https://github.com/atomly/journl/pull/539) routed agent commits through the shared writer.
- See [chat](../../apps/web/src/ai/server/chat.ts), [writer checks](../../apps/web/src/ai/server/document-writer-check.ts) and [edit targeting](../../apps/web/src/ai/client/document-edit-target.ts).
