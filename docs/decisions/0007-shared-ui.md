# 0007 · Share Base UI primitives and compose screens in Journl

Accepted · 2026-11-05 · Retrospective

## Context

The first Base UI migration kept the old `asChild` interface on some wrappers.
That left callers with two ways to attach behavior to an element. Copying a
registry component over a custom sidebar could also remove resizing or swipe
behavior.

[Issue #294](https://github.com/atomly/journl/issues/294) identified a mix of
individual Radix packages and umbrella imports across app and chat wrappers.
The upgrade had to preserve controlled state, portals, keyboard behavior and
focus while other dependencies were changing. Some third-party controls still
depended on their original APIs. This is why the migration focused on components
the project owned.

## Decision

Put reusable primitives in `@acme/ui` with explicit exports. Compose owned
controls through Base UI’s `render` prop. Identify non-native button targets
explicitly and use styled links for navigation. Keep product behavior, such as
sidebar persistence and form integration, in the app. Keep third-party APIs such
as Vaul’s drawer trigger where those libraries still own the control.

## From wrapper migration to shared controls

| Stage | What changed | What the change left to consumers |
| --- | --- | --- |
| October dependency upgrade, #299 | Replace compatible app-owned Radix wrappers while keeping styles and existing call sites | Some callers still relied on a compatibility prop |
| October extraction, #409 | Move controls used by both editor and app into the UI package | Decide who owns custom behavior and the element a trigger renders |
| November composition, #431 | Migrate callers to native composition and remove compatibility adapters | Consumers still choose navigation, menu contents and focus destinations |
| December [workspace redesign](0016-independent-workspace-panels.md) | Apply shared theme tokens and materials across product surfaces | Routes still own panel state, data and responsive layout |

The first step reduced the number of callers that had to change during a
dependency upgrade. Keeping the translation layer permanently would make
the wrapper responsible for combining refs, event handlers and keyboard
behavior across two different conventions. Migrating the callers exposed those
choices where the underlying element is known.

### Who owns a trigger?

```mermaid
flowchart TD
    Intent[What should activation do?] --> Link{Navigate?}
    Link -->|Yes| Anchor[Styled link with a real destination]
    Link -->|No| Control{Owner?}
    Control -->|Base UI| Render[Compose through render]
    Render --> Native{Button?}
    Native -->|Yes| Button[Use button semantics]
    Native -->|No| Other[Declare non-native behavior explicitly]
    Control -->|Third party| Library[Use the library trigger contract]
```

A sidebar row can contain a page link and a separate actions button. The link
must keep normal browser navigation, including opening in another tab. The
menu button must open by keyboard and return focus to a surviving trigger on
dismissal. Styling them consistently does not give them the same semantics.

The app owns the sidebar’s persisted width and gestures. It also owns the form
field IDs that connect a label, hint and validation error. A registry update
can replace a shared visual control without replacing either integration.

## Consequences

Callers have to choose the correct element and keyboard semantics. Shared
primitives and app components can be reviewed separately. Each workspace runs
its own Storybook with stories beside the components it owns.

Review changes at two levels. Exercise the primitive in isolation for disabled
state, keyboard activation, forwarded refs and controlled open state. Then
exercise it inside the consuming form, menu or editor. For a portal, verify
where it mounts and where focus goes if the original row disappears. Visual
parity alone cannot catch a trigger that fires twice.

## Evidence

- [Native composition tests](../../apps/web/src/components/ui/native-composition.spec.tsx) cover the app and shared controls together.
- [#299](https://github.com/atomly/journl/pull/299) migrated the Radix wrappers.
- [#409](https://github.com/atomly/journl/pull/409) extracted shared primitives.
- [#431](https://github.com/atomly/journl/pull/431) removed compatibility adapters.
- [#560](https://github.com/atomly/journl/pull/560) moved stories beside their components.
- [#561](https://github.com/atomly/journl/pull/561) published both Storybooks.
- See the [UI package guide](../../packages/ui/README.md) and [app controls](../../apps/web/src/components/ui).
