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

- Journl's form helpers, document overlay and expanding textarea remain in
  `apps/web/src/components/ui`. FormControl retains React Hook Form field IDs,
  descriptions, validation and focus through native `render` composition.
- Sidebar is shadcn's, with our colors and sizes. See [Sidebar](#sidebar) for
  what else differs, and why its edge is a part of our own.
- Drawer is shadcn's, with a smaller swipe handle in our color. It also goes on
  further below the screen, so that nothing shows when someone pulls it up.
- Calendar, carousel, command palette and notifications retain React Day Picker,
  Embla, cmdk and Sonner. These are also normal upstream dependencies.
- The shared Button retains Journl's `background` variant. Popup wrappers retain
  explicit portal containers, positioning options and intentional theme tokens.

Do not reinstall the app's form helpers from the registry.
Chat uses the [Base UI AI Elements patterns](https://ui.shadcn.com/docs/ai-elements)
through `message-scroller`, `message`, `bubble`, `trace`, `code-block`, and
`input-group` leaf exports. The app owns its AI SDK connection and chat composition.
Message Scroller owns streaming follow and turn anchoring. Code grammars load on
demand. Registry copies retain native Base UI composition and existing app themes.

`Surface` from `@acme/ui/surface` supplies opt-in `paper`, `solid` and `glass`
materials. Import `@acme/ui/materials.css` once in the consumer stylesheet. The
component supplies no layout, scrolling, interactive role or application behavior. `opaque-mode` on `<body>`
makes all glass on the page solid; system transparency and contrast preferences do the same. On another
element the class does nothing.

The values of glass are tokens in `theme.css`, and these classes use them:

| Class | For |
| --- | --- |
| `bg-glass` | A panel that stands beside the text, such as the sidebar |
| `bg-glass-header` | A bar that text scrolls under |
| `bg-glass-popup` | A menu, a small panel or a drawer that opens over text |
| `bg-glass-popup-bar` | A row that stays while the list of such a menu scrolls under it |

Menus, popovers, lists and drawers are glass already. To make one solid, give it
another background, such as `bg-sidebar`. Don't write a `backdrop-filter` of your
own: the solid fallback wouldn't reach it. Dialogs, tooltips and toasts stay solid.

## Sidebar

`sidebar.tsx` is shadcn's file. A plain `shadcn add sidebar` also overwrites our
button, input, separator, sheet, skeleton, tooltip and `use-mobile`, so take over
this one file by hand. Apart from colors and sizes, keep these differences:

1. No shortcut. shadcn uses Cmd+B and Ctrl+B, which make text bold in a note.
2. No cookie. The app remembers whether a sidebar is open, and there are two.
3. The phone layout starts below 701 pixels, as in the rest of the app, and not
   below 768.
4. No animation while someone drags the edge (`group-has-data-resizing`).
5. The `floating` variant has no ring, shadow or radius of its own. The edge and the
   shadow come from the glass, and the app sets the radius.

`SidebarResizeHandle` is our own. It goes inside a `Sidebar`, where shadcn puts
`SidebarRail`. It changes a width that the app keeps and gives to
`SidebarProvider` as `--sidebar-width`:

```tsx
<SidebarProvider style={{ "--sidebar-width": `${width}rem` }}>
  <Sidebar collapsible="icon">
    …
    <SidebarResizeHandle
      aria-label="Resize navigation"
      width={width}
      min={12.5}
      max={20}
      onWidthChange={setWidth}
      onWidthCommit={remember}
    />
  </Sidebar>
</SidebarProvider>
```

shadcn's `resizable` can't do this, checked with `react-resizable-panels` 4.28.2:

- Its panels share the space side by side. The assistant lies on top of the note
  in a narrow window.
- Escape doesn't cancel a drag, and leaving the window keeps the new width.
- A click on the edge doesn't close or open a panel.
- It wants to own the size and the closed state. shadcn's sidebar has a fixed
  place on the screen and its own `open`, so both would have to be kept equal.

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

## Swipe actions

`swipe-action.tsx` is our own. shadcn has no row that is swiped to show an action,
and the swipe inside Base UI's Drawer and Toast isn't exported. That one also only
closes something: it can't stop halfway, with the action in view.

```tsx
<SwipeAction onFullSwipe={ask}>
  <SwipeActionReveal>
    <Button onClick={ask}>Delete</Button>
  </SwipeActionReveal>
  <SwipeActionContent>Water plan</SwipeActionContent>
</SwipeAction>
```

A swipe can't be the only way to an action, so offer it in a menu too. Inside a
`Drawer` that is pulled down, the row keeps the swipes that go sideways.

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
