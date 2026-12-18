# Responsive and implementation guide

## Breakpoints and capture sizes

| Range | Layout |
|---|---|
| Up to 700px | 12px floating inset. Navigation is a modal sheet. Assistant occupies the available panel as a sheet. 44px touch controls. Single-column forms and menus. |
| 701–1100px | 16px inset. Navigation becomes a 64px rail. Assistant uses the full content stage when open. Main content gets 32px padding. Marketing reorganizes into a single-column hero. |
| 1101px and wider | 216px navigation, 16px gaps, independent 480px/704px assistant. Reading column caps at 680px. |
| Marketing width below 1360px | Preserve 32px outer material margins and 64px narrative margins until the mobile stack. |

Canonical requested viewports are 1440×1000 and 390×844 in both themes. Tablet captures at 834×1112 cover layout-changing Library, Journal, editor, graph, account and assistant views. Secondary full-page captures can be taller than the viewport. The manifest records viewport and raster dimensions separately. No raster is stretched to pretend it came from another viewport.

Keyboard-aware mobile implementation must follow the current app's `interactive-widget: resizes-content` contract. Respect visual viewport changes and safe-area insets. Keep save/recovery controls reachable with the software keyboard open. The design scenes use touch emulation; real iOS keyboard, IME, selection handles and orientation remain device acceptance work.

## Mapping and source ownership

The archive’s `screen-state-index.json` and CSV map states to images.
`coverage-matrix.json` and `evidence/current-source-index.json` describe
the app at handoff. Source inspection alone does not establish browser coverage.

For the current implementation, start with the [app routes](../../../apps/web/src/app),
[components](../../../apps/web/src/components) and [shared UI guide](../../../packages/ui/README.md).
See [editor composition](../../decisions/0008-editor-composition.md),
[chat and writing](../../decisions/0009-chat-and-writing.md) and
[document sessions](../../decisions/0014-document-sessions.md) for ownership.

## Component contracts

Build semantic tokens before application components. Keep navigation selection, keyboard focus, hover and menu-open as separate states. Use one source for action availability. Reuse menu actions between Library and sidebar rather than deleting actions from one presentation. Keep overlay placement outside virtualized rows when a mutation can unmount the trigger.

Changing the panel layout must preserve the editing session, selection,
context and scroll position. Verify this in the app. The design scenes
simulate only a subset of those interactions.

Keep read-only rendering loss separate from stored-data truth. Unsupported blocks and malformed historical structures need recovery, not coercion to empty paragraphs. Preserve IDs, parent/child order, table spans, reference props and original recovery rows. Do not invent a migration based on screenshot frequency.

## Marketing hero contract

The hero image is the exact canonical v5 `all-pages` PNG for the corresponding theme and device. Desktop is 1440×1000, ratio 1.44. Mobile is 390×844, ratio approximately .462085. The complete shell, route header and normal UI scale remain inside the image. CSS uses width:100% and height:auto, with no cropping or fixed alternate aspect ratio. The hero map records PNG paths, dimensions and hashes.

Only the hero and the spacing needed for its natural ratio change. The approved organization-first narrative, use cases, illustrative assistant response, invitation wording, sign-in/invitation actions and footer links remain. The old particle/composition state maps to the corrected static product image rather than reintroducing a rejected wide mock. Fixture folders and notes are synthetic user content, not new application feature categories.

## Checking the implementation

Use the [handoff coverage gaps](current-access-gaps.md) to distinguish what
the design review inspected from what it exercised. Check authenticated
routes, save and undo behavior, agent edits and external provider returns
in the running app. Report physical touch, keyboard, IME and screen-reader
coverage separately. Follow the [project conventions](../../../AGENTS.md).

## Contextual surface correction

Menus and popovers are now bounded overlays anchored to actual rows, references, toolbar controls, the route disclosure, avatar or composer. Mobile menus use a bottom sheet capped at 65% of the viewport. Modal forms use a centered dialog with backdrop, internal scroll and a reachable close control; action footers remain outside that scroller. Normal account/auth/billing routes remain routes. Inline folder naming remains inline. The source-classification record on each render identifies route, popover, modal, navigation sheet or supplemental component reference.

Long overlays have overlapping internal-scroll captures. `initial`, intermediate `scroll-N`, and `scroll-end` variants share the same state ID. This preserves the 438-state ledger while showing all controls without expanding the document. Exact PNG regions and variants are recorded in the indexes.

Supplemental component-only plates do not replace contextual UI designs. Toolbar inventory is paired with selection states; button/field plates with auth/account forms; resize diagrams with actual panel states; conditional account/billing plates with their individual source-conditioned states. Native and hosted external boundaries remain separately recorded in the evidence folder.
