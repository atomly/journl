# One journal with a calendar

In December 2026 the Entries and Timeline views became one list. A calendar
beside it goes to any day. The design was approved on December 24, 2026.

These captures show the app with example content. Match the theme and the
viewport when you compare them.

| Screen | Light | Dark |
| --- | --- | --- |
| Today, 1440 × 900 | ![The journal on today in light mode](screenshots/today-light.png) | ![The journal on today in dark mode](screenshots/today-dark.png) |
| A day picked in the calendar | ![An earlier day in light mode](screenshots/past-light.png) | ![An earlier day in dark mode](screenshots/past-dark.png) |
| Days without writing, unfolded | ![Buttons for empty days in light mode](screenshots/gap-light.png) | ![Buttons for empty days in dark mode](screenshots/gap-dark.png) |
| Phone, 390 × 664 | ![The journal on a phone in light mode](screenshots/phone-light.png) | ![The journal on a phone in dark mode](screenshots/phone-dark.png) |
| Calendar on a phone | ![The calendar sheet in light mode](screenshots/phone-calendar-light.png) | ![The calendar sheet in dark mode](screenshots/phone-calendar-dark.png) |

## What to keep

- The journal opens on today, ready for writing. Entries for later days wait
  behind "Upcoming" above it.
- Days without writing fold into one line. Up to 14 unfold into a button for
  each day. A longer time opens the calendar where it ends.
- Any day can be picked, also an empty or a later one. It opens in the same
  list, between its neighbors. An empty day is saved only once someone writes.
- The header and the calendar follow the day being read. A dot marks a day with
  writing, the filled day is the one being read and the outline is today.
- "Today" leads back from anywhere, with an arrow to the side today is on.
- Back, Forward and a reload return to the line someone was reading.
- The calendar stays beside the writing while there is room for both. Next to
  Ask Journl or in a narrow window it opens from the header. On a phone the date
  in the header opens it as a sheet.
- A day shows only its writing. Its own buttons appear under the pointer or
  while writing on it. On a phone the toolbar does the same.
