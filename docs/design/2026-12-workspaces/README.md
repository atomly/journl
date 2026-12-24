# Workspaces in the sidebar and header

In December 2026 Journl gained workspaces. Each one has its own journal, pages
and Explore. The sidebar and header changed so that the workspace reads as the
root of everything below it. The design was approved on December 24, 2026.

[ADR 0020](../../decisions/0020-personal-workspaces.md) explains what belongs to
a workspace and why. These captures show the app with example content. Match the
theme and the viewport when you compare them.

| Screen | Light | Dark |
| --- | --- | --- |
| Desktop, 1440 × 900 | ![Desktop in light mode](screenshots/desktop-light.png) | ![Desktop in dark mode](screenshots/desktop-dark.png) |
| Phone sidebar, 390 × 844 | ![Phone sidebar in light mode](screenshots/phone-light.png) | ![Phone sidebar in dark mode](screenshots/phone-dark.png) |
| Dots, from the fifth workspace | ![Workspace icons with page dots in light mode](screenshots/dots-light.png) | ![Workspace icons with page dots in dark mode](screenshots/dots-dark.png) |
| Menu on the workspace's name | ![The menu lists the workspaces in light mode](screenshots/menu-light.png) | ![The menu lists the workspaces in dark mode](screenshots/menu-dark.png) |
| Ask Journl | ![The source menu in light mode](screenshots/assistant-light.png) | ![The source menu in dark mode](screenshots/assistant-dark.png) |

## What to keep

- The workspace name is the heading of the sidebar. A line separates it from
  Search above. An inset line separates Pages from Journal and Explore.
- The menu on that name can edit the workspace, switch by name, and create or
  delete one. With one workspace it only offers to edit it or create another.
- "New page" is a quiet row at the top of the tree, not a prominent button.
- Folders and pages keep their icons. A version without them was rejected.
- At most four workspace icons show at a time. Dots appear with the fifth.
- The header is one line, such as `Reading / Journal`. The workspace is plain
  text while the sidebar is open. It becomes a menu when the sidebar is closed.
- Search is in the sidebar on a wide screen and in the header on a phone.
- The collapsed sidebar shows only the main destinations and the account.
- With reduced motion, content appears without the slide between workspaces.
