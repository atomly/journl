# A notebook with independent navigation and assistant panels

The December 2026 release let writers open navigation or Ask Journl without
losing their place in a note. On a wide screen the panels sit beside the
note. On a phone they open over it. The editor and assistant draft need to
survive both layouts.

The team approved the design in November 2026 and shipped it in December.
The reference also covers the Library, public site, sign-in, account settings,
billing and the Gather identity.

Read [ADR 0016](../../decisions/0016-independent-workspace-panels.md) for the layout,
the route changes and the differences between design approval and release.
[ADR 0007](../../decisions/0007-shared-ui.md) explains the earlier migration from
Radix wrappers to shared Base UI controls.

## Why keep these references?

The [design approval package](https://github.com/atomly/journl/pull/449)
gave contributors a shared way to review changes across screens. It maps
each original state to an intended design, including menus, errors and states
that reviewers could not reproduce in the running app. The
[release](https://github.com/atomly/journl/pull/499) changed some of those
choices. A screenshot is evidence of the approved design, not proof that a
route or interaction shipped.

| Review question | Reference |
| --- | --- |
| How should text, spacing, controls and surfaces relate? | [Visual foundations](foundations.md) |
| What happens when a menu opens, an edit fails or a row disappears? | [Behavior and menus](behavior-and-menus.md) |
| How does the layout change with available space? | [Responsive layout](responsive-and-implementation.md) |
| Which Gather artwork belongs on this surface? | [Brand placement](approved-brand.md) and [approved assets](brand/) |
| Which states still needed independent verification at review time? | [Historical coverage gaps](current-access-gaps.md) |

Compare [Library in light mode](screenshots/library-light.png) with
[dark mode](screenshots/library-dark.png), or compare the marketing page
on [desktop](screenshots/marketing-light.png) and [mobile](screenshots/marketing-mobile.png).
Match the content, viewport and theme. Use the full archive for other states.
Check behavior against the [running app](../../../CONTRIBUTING.md#validation).

## Verify the source material

The [review manifest](review-assets.json) records each local file’s `sha256`.
When a guide has been updated, `sourceSha256` retains its original digest.
Keep the approved artwork and archive intact. Describe later implementation
changes in the guides and link to the relevant decision.

## Retrieve the approved archive

The exact package contains **438 states, 1,830 canonical PNGs**, both themes, mobile/desktop layouts, selected tablet layouts, secondary surfaces, feature-parity mappings, editable rendering sources, and verification records. Every original baseline state has a mapping.

The archive is attached to the **unpublished draft release** tagged `journl-design-handoff-v2` in `atomly/journl` ([artifact storage](https://github.com/atomly/journl/releases/tag/untagged-0ba611aeba6e3d7fc3a9)). Maintainer authentication is required. Historical captures remain in the authenticated archive; they are not copied into this repository. Do not publish the release as part of implementation.

From the repository root, retrieve and verify it with:

```bash
mkdir -p /tmp/journl-approved-design
gh release download journl-design-handoff-v2 --repo atomly/journl --pattern journl-approved-handoff-v2.zip --dir /tmp/journl-approved-design
handoff_checksum="$PWD/docs/design/2026-12-notebook-with-independent-panels/archive.sha256"
(cd /tmp/journl-approved-design && sha256sum --check "$handoff_checksum")
unzip /tmp/journl-approved-design/journl-approved-handoff-v2.zip -d /tmp/journl-approved-design
```

If the draft release is inaccessible, ask a maintainer to provide the same checksum-verified archive. Do not substitute a new interpretation or incomplete screenshot subset.

Start with `approved-handoff-v2/README.md` and `approval.json`. Open `application/index.html` through a static HTTP server to browse all views. `application/screen-state-index.json` and `.csv` map exact images to routes, surfaces, states, viewports, actions and hashes. `application/feature-parity.md` and `.csv` map existing capabilities. `manifest.json` lists packaged file hashes. The reviewed PNGs and approved logo files are the visual source of truth.
