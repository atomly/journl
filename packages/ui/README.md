# Shared UI

Reusable shadcn/Base UI primitives live in `src`, with explicit leaf exports such
as `@acme/ui/button`. There are no competing primitive copies in the web app.
Consumers use Base UI's `render` prop. Set `nativeButton={false}` explicitly when
a button primitive renders a non-button control. Navigation uses a real Link or
anchor styled with `buttonVariants`.

Both workspace `components.json` files select `base-nova`. From the repository
root, inspect `mise exec -- pnpm dlx shadcn@latest info --cwd apps/web` and use
`mise exec -- pnpm dlx shadcn@latest add <name> --cwd apps/web --dry-run` before installing.
Registry UI files resolve to `packages/ui/src`; application compositions resolve
to `apps/web/src/components`. Add a leaf export when installing a new primitive.
Review diffs before overwriting intentional theme classes, sizes or animations.

The wrappers follow the [official Base UI sources](https://github.com/shadcn-ui/ui/tree/main/apps/v4/registry/bases/base/ui).
Intentional exceptions:

- Journl's sidebar, form helpers, document overlay, expanding textarea and swipe
  actions remain in `apps/web/src/components/ui`. The sidebar retains resizing,
  persistence and swipe behavior. FormControl retains React Hook Form field IDs,
  descriptions, validation and focus through native `render` composition.
- Drawer is shadcn's, with a smaller swipe handle in our color. It also goes on
  further below the screen, so that nothing shows when someone pulls it up.
- Calendar, carousel, command palette and notifications retain React Day Picker,
  Embla, cmdk and Sonner. These are also normal upstream dependencies.
- The shared Button retains Journl's `background` variant. Popup wrappers retain
  explicit portal containers, positioning options and intentional theme tokens.

Do not reinstall the app's custom sidebar or form helpers from the registry.
Chat uses the [Base UI AI Elements patterns](https://ui.shadcn.com/docs/ai-elements)
through `message-scroller`, `message`, `bubble`, `trace`, `code-block`, and
`input-group` leaf exports. The app owns its AI SDK connection and chat composition.
Message Scroller owns streaming follow and turn anchoring. Code grammars load on
demand. Registry copies retain native Base UI composition and existing app themes.

`Surface` from `@acme/ui/surface` supplies opt-in `paper`, `solid` and `glass`
materials. Import `@acme/ui/materials.css` once in the consumer stylesheet. The
component supplies no layout, scrolling, interactive role or application behavior. `opaque-mode` on an ancestor
uses the solid fallback; system transparency and contrast preferences do the same.

## Theme

`@acme/ui/theme.css` holds Journl's color, radius and font tokens for light and
dark mode. Import it after Tailwind and `materials.css`:

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "@acme/ui/materials.css";
@import "@acme/ui/theme.css";
```

The consumer sets `--font-inter`; the theme uses it for `--font-sans`.

Components and app styles take their colors, shadows and corners from these
tokens, so that a theme change reaches all of them. Each token has a light and a
dark value, so a rule needs no `.dark` copy:

| For | Use |
| --- | --- |
| The open page or another current choice | `--selected`, `--selected-foreground`, `--selected-hover` |
| The main action of a view, such as Send | `--strong`, `--strong-foreground`, `--strong-hover`, `--strong-disabled` |
| A row under the pointer | `--row-hover` |
| A popup | `bg-popover`, `border-popover-edge` and `shadow-md` |
| A small raised control's shadow | `shadow-xs` or `shadow-sm` |
| A neutral background or line | `--secondary`, `--muted`, `--border` |
| Corners | `rounded-sm`, `rounded-md`, `rounded-lg` and `rounded-xl` |
| Text between Tailwind's sizes | `text-2xs` (11 px) and `text-2sm` (13 px) |

Neutral backgrounds and lines are see-through, so they stay visible on a page, a
card or a popup. Don't use them to cover what is behind; use a surface such as
`--card` or `--popover` for that.

In dark mode a black shadow barely shows, so a popup also gets a lighter surface
and a brighter edge. The `Contrast` stories check controls on every surface.

Add a token when none fits.

## Grouped strip

`grouped-strip.tsx` is our own: a row of small things, a group at a time, with
dots below it. Workspaces use it. It doesn't use `Carousel`, for two reasons:

1. `Carousel` ignores a swipe with two fingers on a trackpad. It needs one more
   package for that. Our row scrolls like a page, so every kind of scroll works.
2. `Carousel` moves its items with CSS and doesn't scroll. dnd-kit then looks for
   them at their old places, so an icon can't be carried to another group.

The row knows nothing about dragging. That is part of the app.

The dots are our `Slider` with `variant="dots"`. A finger can press them and slide
over them, and a screen reader hears one slider, such as "2 of 3".

## Stories

Each primitive's stories sit next to it, such as `src/button.stories.tsx`.
Journl's own components have a separate Storybook in `apps/web` that uses the
same commands. Read the project-level Storybook skills before writing stories.
From this directory:

```sh
mise exec -- pnpm storybook --host 0.0.0.0 --port <available-port> --ci
mise exec -- pnpm test:stories
```

`test:stories` runs every story in Chromium, with blocking accessibility checks.
Before that check, both Storybooks wait until no popup, drawer, menu or message is
still opening or closing (`popupsSettled`), so a story does not have to.
Stories tagged `forced-colors` run only with Windows high-contrast colors.
Install Chromium with `mise exec -- pnpm exec playwright install --with-deps chromium`
when needed.

`build:storybook` writes a static Storybook to `storybook-static`. The Storybook
workflows publish both Storybooks of `main` and of each open pull request to
GitHub Pages.
