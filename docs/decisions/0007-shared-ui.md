# 0007 · Share Base UI primitives and compose screens in Journl

Accepted · 2026-11-05 · Retrospective

## Context

The first Base UI migration kept the old `asChild` interface on some wrappers.
That left callers with two ways to attach behavior to an element. Copying a
registry component over a custom sidebar could also remove resizing or swipe
behavior.

## Decision

Put reusable primitives in `@acme/ui` with explicit exports. Compose owned
controls through Base UI’s `render` prop. Identify non-native button targets
explicitly and use styled links for navigation. Keep product behavior, such as
sidebar persistence and form integration, in the app. Keep third-party APIs such
as Vaul’s drawer trigger where those libraries still own the control.

## Consequences

Callers have to choose the correct element and keyboard semantics. Shared
primitives and app components can be reviewed separately. Each workspace runs
its own Storybook with stories beside the components it owns.

## Evidence

- [#299](https://github.com/atomly/journl/pull/299) migrated the Radix wrappers.
- [#409](https://github.com/atomly/journl/pull/409) extracted shared primitives.
- [#431](https://github.com/atomly/journl/pull/431) removed compatibility adapters.
- [#560](https://github.com/atomly/journl/pull/560) moved stories beside their components.
- [#561](https://github.com/atomly/journl/pull/561) published both Storybooks.
- See the [UI package guide](../../packages/ui/README.md) and [app controls](../../apps/web/src/components/ui).
