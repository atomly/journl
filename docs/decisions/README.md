# Architecture decision records

Choose a path through the decisions.

- **Layout.** The [control migration](0007-shared-ui.md) made shared
  primitives available to the [workspace redesign](0016-independent-workspace-panels.md).
  See the [design reference](../design/2026-12-notebook-with-independent-panels/README.md) for approved states.
- **Workspaces.** Read [what belongs to a workspace](0020-personal-workspaces.md),
  then compare the [sidebar and header](../design/2026-12-workspaces/README.md).
- **Stored notes.** Follow a [block](0001-block-storage.md) through
  [serialization](0005-document-contract.md) and into
  [backlinks and Explore](0004-reference-projections.md).
- **Editor.** Follow a [custom reference](0018-better-editor-definitions.md)
  from its definition through React, a concurrent move and a saved edit.
- **Concurrent editing.** Start with [document sessions](0014-document-sessions.md),
  then read about [event delivery](0010-document-events.md),
  [overlapping edits](0015-merge-overlapping-edits.md) and
  [opening, saving and restoring edits](0018-better-editor-definitions.md#open-a-saved-copy-and-edit-it).
- **AI.** Connect [chat and writing](0009-chat-and-writing.md) to
  [quota checks](0003-usage-guards.md) and [background work](0002-app-workflows.md).
  See how each task [chooses its model](0021-ai-gateway.md).

The retrospective records reconstruct decisions from merged pull requests and
code. Their dates follow the merge commit’s local calendar date in Git (`%cs`).
[0018](0018-better-editor-definitions.md) records the approved design ahead of
implementation. Its date marks approval. Numbers stay fixed when a decision
is superseded.

| Decision | Adopted | Status |
| --- | --- | --- |
| [0001 · Store pages and journal entries as block documents](0001-block-storage.md) | 2025-08-30 | Accepted |
| [0002 · Run background jobs from the web app](0002-app-workflows.md) | 2026-02-20 | Accepted |
| [0003 · Check AI quota before generation and account for usage afterward](0003-usage-guards.md) | 2026-02-21 | Accepted |
| [0004 · Derive backlinks and Explore from saved references](0004-reference-projections.md) | 2026-10-09 | Accepted |
| [0005 · Keep stored content independent of the editor](0005-document-contract.md) | 2026-10-24 | Table cell rule superseded by [0019](0019-structured-table-cells.md) |
| [0006 · Coalesce edits while a save is in flight](0006-save-queue.md) | 2026-10-24 | Superseded by [0014](0014-document-sessions.md) |
| [0007 · Share Base UI primitives and compose screens in Journl](0007-shared-ui.md) | 2026-11-05 | Accepted |
| [0008 · Let consumers assemble BetterEditor](0008-editor-composition.md) | 2026-11-05 | Superseded by [0018](0018-better-editor-definitions.md) |
| [0009 · Separate chat streams from validated document edits](0009-chat-and-writing.md) | 2026-11-11 | Accepted |
| [0010 · Stream committed changes and recover gaps by revision](0010-document-events.md) | 2026-12-14 | Accepted |
| [0011 · Run CI browser tests against one production build](0011-production-browser-tests.md) | 2026-12-18 | Accepted |
| [0012 · Enable row-level security and enforce ownership in the app](0012-database-access.md) | 2026-12-18 | Accepted |
| [0013 · Keep workspace dependencies explicit and align shared versions](0013-workspace-dependencies.md) | 2026-12-18 | Accepted |
| [0014 · Use one document session for pages, journals and agents](0014-document-sessions.md) | 2026-12-18 | Browser session superseded by [0018](0018-better-editor-definitions.md) |
| [0015 · Merge overlapping edits in the browser and on the server](0015-merge-overlapping-edits.md) | 2026-12-18 | Accepted |
| [0016 · Keep navigation and Ask Journl independent of the open note](0016-independent-workspace-panels.md) | 2026-12-01 | Accepted |
| [0017 · Keep Mastra's tables in their own schema](0017-mastra-schema.md) | 2026-12-18 | Accepted |
| [0018 · Compose document definitions and keep application behavior outside BetterEditor](0018-better-editor-definitions.md) | 2026-12-18 | Table cell rule superseded by [0019](0019-structured-table-cells.md) |
| [0019 · Migrate tables to one cell format](0019-structured-table-cells.md) | 2026-12-21 | Accepted |
| [0020 · Give each document one home workspace and each workspace one ordered page tree](0020-personal-workspaces.md) | 2026-12-24 | Accepted |
| [0021 · Send model calls through AI Gateway and choose a model per task](0021-ai-gateway.md) | 2026-12-24 | Accepted |
| [0022 · Load the journal around a date and move between days in the browser](0022-one-journal-list.md) | 2026-12-24 | Accepted |
| [0024 · Let BetterEditor provide the editor, and let apps choose its parts](0024-editor-and-parts.md) | – | Proposed. It replaces the ownership rules of [0018](0018-better-editor-definitions.md) |

See [how to document a change](../../CONTRIBUTING.md#documentation) before
adding or replacing a record.
