# Approved Journl design handoff

The approved **Shifted right** Gather design comes from
[PR #449](https://github.com/atomly/journl/pull/449). The screenshots and
access gaps describe the handoff at that point. The
[workspace redesign](https://github.com/atomly/journl/pull/499) and
[icon update](https://github.com/atomly/journl/pull/527) followed.

The local behavior and implementation guides include later changes to saving
and code organization. In the [review manifest](review-assets.json), `sha256`
checks the local file. Where the guide differs from its archived source,
`sourceSha256` preserves the original checksum. Use the archive for the
exact handoff and the [decision records](../decisions/README.md) for the
reasons behind later changes.

## Complete source of truth

The exact package contains **438 states, 1,830 canonical PNGs**, both themes, mobile/desktop layouts, selected tablet layouts, secondary surfaces, feature-parity mappings, editable rendering sources, and verification records. Every original baseline state has a mapping.

The archive is attached to the **unpublished draft release** tagged `journl-design-handoff-v2` in `atomly/journl` ([artifact storage](https://github.com/atomly/journl/releases/tag/untagged-0ba611aeba6e3d7fc3a9)). Maintainer authentication is required. Historical captures remain in the authenticated archive; they are not copied into this repository. Do not publish the release as part of implementation.

From the repository root, retrieve and verify it with:

```bash
mkdir -p /tmp/journl-approved-design
gh release download journl-design-handoff-v2 --repo atomly/journl --pattern journl-approved-handoff-v2.zip --dir /tmp/journl-approved-design
handoff_checksum="$PWD/docs/design-handoff/archive.sha256"
(cd /tmp/journl-approved-design && sha256sum --check "$handoff_checksum")
unzip /tmp/journl-approved-design/journl-approved-handoff-v2.zip -d /tmp/journl-approved-design
```

If the draft release is inaccessible, ask a maintainer to provide the same checksum-verified archive. Do not substitute a new interpretation or incomplete screenshot subset.

Start with `approved-handoff-v2/README.md` and `approval.json`. Open `application/index.html` through a static HTTP server to browse all views. `application/screen-state-index.json` and `.csv` map exact images to routes, surfaces, states, viewports, actions and hashes. `application/feature-parity.md` and `.csv` map existing capabilities. `manifest.json` lists packaged file hashes. The reviewed PNGs and approved logo files are the visual source of truth.

## Design references

- [Foundations](foundations.md): typography, spacing, colors, materials and component sizing.
- [Behavior and menus](behavior-and-menus.md): interactions, available actions, validation, loading and errors.
- [Responsive and implementation guide](responsive-and-implementation.md).
- [Brand placement](approved-brand.md) and [exact approved assets](brand/).
- [Application coverage gaps at handoff](current-access-gaps.md).
- [Light Library](screenshots/library-light.png), [dark Library](screenshots/library-dark.png), [desktop marketing](screenshots/marketing-light.png), and [mobile marketing](screenshots/marketing-mobile.png): exact canonical files copied from the complete archive, not recreations.

## Using the reference

Compare the same state, content, theme and viewport. The screenshots here
are a subset. Use the full archive for other states and the approved logo
files for brand work. Product ideas in the handoff describe possible future
work. Check the scope of the current change before implementing them.

The archive records checks of the design package. Those checks cannot establish
browser, device or accessibility support in the running app. Follow the
[current validation guidance](../../CONTRIBUTING.md#validation) for changes.
