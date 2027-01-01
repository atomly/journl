# Contributing

People and coding agents are both welcome to contribute. Every contribution is
held to the same standard, whoever or whatever wrote it.

Writing code is cheap now. Reviewing it, trusting it and maintaining it are
not. These guidelines exist to keep that cost low.

[README.md](README.md) explains setup and commands. [AGENTS.md](AGENTS.md)
lists the project's technical conventions, and they apply to people too.

## Before you start

- Look for an existing issue or pull request first.
- Discuss large or architectural changes in an issue before you build them. A
  correct change can still be the wrong change for the project.
- Report bugs with an issue. Suggest features in
  [Discussions](https://github.com/atomly/journl/discussions/categories/ideas).

## Scope

- Solve one problem per pull request.
- Make the smallest change that solves it properly.
- Don't refactor code nearby just because it could be better. Open an issue or
  a separate pull request for that.
- Don't add abstractions, options or dependencies for needs that don't exist
  yet. When you do add a dependency, say why.
- Keep compatibility unless you mean to break it, and say so when you do.

## Large changes

Split large changes into stacked pull requests that each make sense on their
own.

- Group by topic, such as schema, server, library, app wiring, UI and tests.
  A cohesive layer is better than an evenly sized one.
- Put groundwork at the bottom of the stack and features on top.
- If code is cleaned up later in the stack, fold the cleanup into the layer
  that adds the code instead.

## Validation

- Run the checks that cover what you changed before you ask for review. CI
  runs formatting, linting, type checks, builds, stories, and unit, integration
  and editor key tests.
- If you change the app, also run the browser tests of that part on your machine
  before you ask for review: `pnpm --filter @acme/web test:browser <file>`. A
  pull request runs only the browser tests that it changes. The merge queue runs
  all of them, so a failure there comes late and holds up everybody.
- Add tests for new or changed behavior. A test should check what the user or
  caller sees, not repeat how the code works.
- For a bug fix, first write a test that fails, then fix the bug.
- Check UI changes in a running app.
- Don't weaken tests, assertions, timeouts or CI to get a change through.
  Fix the cause instead.
- A test that fails sometimes is a bug, in the app or in the test. Find the
  cause instead of starting the test again, and show it by making the test fail
  on demand. Don't hide it with retries, fixed waits or longer timeouts.
- CI runs every browser test file that a pull request changes five times in each
  browser. Each test needs data of its own for that, such as a new page, because
  all five use the same database. To try it, add `--repeat-each=5` to
  `pnpm --filter @acme/web test:browser <file>`.
- Never make up results. Say which checks you ran, which failed, and which you
  skipped and why. Unit tests and static checks don't show that a browser flow
  works.

## Pull requests

- Fill in the [pull request template](.github/pull_request_template.md). Delete
  sections that don't apply instead of writing filler.
- Describe the net change against the target branch, not the history of how
  you got there. Don't list files or restate the diff.
- Use plain sentences for titles, such as "Show messages that were silently
  lost".
- Open a draft until the change is ready for review.
- Keep the description up to date when the change moves on.
- Start the branch name with `docs/`, `ci/` or `test/` only if the app stays the
  same. Vercel makes no preview for those branches, because we can only have 100
  deployments a day.

### Show how it looks

A reviewer should see a UI change without running it. Show before and after for
a change, and light and dark for something new. Add a phone when it looks
different there. Use real screenshots of the app or a story, or a recording for
motion.

Drag images into the description on GitHub. From a terminal, write the
description to a file that shows them as `![What it shows](before.png)`, and let
the GitHub CLI upload them and fill in the links:

```sh
mise exec -- gh pr edit <number> --body-file body.md --attach before.png --attach after.png
```

Don't show private data. Only images of a [released design](#design-references)
belong in the repository.

### Link the stories

A pull request that touches the app or a package gets its own Storybook, unless
it comes from a fork. A comment has the address. Open the stories that show the
change there, and copy their links into the description. The links stop working
when the pull request closes, so they don't replace images.

### Walk through the code

Say where to start reading and why. A few short snippets of what matters are
better than a tour of every file. When other code calls what you changed, show
the calling code before and after.

## Review

- Check that a review finding is real before you act on it.
- Fix the underlying problem, not just the example the reviewer gave.
- When you resolve a comment, link the commit that fixes it. If you disagree,
  explain why with evidence.
- Don't resolve a comment you haven't addressed.

## Documentation

Update the relevant docs in the same pull request as the change. Use the
[documentation index](docs/README.md) to find the existing home for a topic.
Link to that page when another guide needs it.

- Keep setup, commands and navigation in the root README. Put package APIs and
  examples in the package README and durable project rules in [AGENTS.md](AGENTS.md).
- Keep local rationale and temporary workarounds beside the code. Leave review
  notes, validation results and one-off plans in issues or pull requests.
- Keep a reference guide under `docs/<topic>/` when readers need material beyond
  an API or decision, such as compatibility fixtures. Link it from the index.
- Link to files or directories without line numbers. Check links and examples
  against the checkout. Remove obsolete instructions and their incoming links.

### Design references

Keep each released design in `docs/design/YYYY-MM-<design-choice>/`. Use
the first release month and name the change a reader would recognize, as in
[the notebook with independent panels](docs/design/2026-12-notebook-with-independent-panels/README.md).
Record approval separately if it happened earlier. Keep the date and name
stable when correcting a guide.

For a later redesign, add a directory and link it from the documentation
index and the relevant ADR. Preserve the earlier reference, artwork and
checksums so readers can compare releases.

### Architecture decision records

Write an ADR when a choice changes a lasting constraint, such as who owns
stored data, how packages interact, or what happens when a write fails.
Routine fixes and dependency bumps usually need only the PR explanation.

Discuss proposals in an issue or PR. Include the record with the change that
adopts the decision. Use the next unused four-digit number and a short
kebab-case name in `docs/decisions/`. Add a row to the
[decision index](docs/decisions/README.md). Start the record with the number,
a title that states the choice, the status (`Accepted`) and adoption date
(`YYYY-MM-DD`).

#### Write a high-level design

A reader should be able to predict how the system will behave in a new case
without reconstructing the PR stack. Start with [the workspace redesign](docs/decisions/0016-independent-workspace-panels.md)
for a product change or [document sessions](docs/decisions/0014-document-sessions.md)
for a change to a data flow. Use headings that suit the problem.

- **Context.** Walk through a user task or failure the old design struggled
  with. Name the constraints and what must keep working.
- **Decision.** State the choice and its scope early. Explain what the prior
  approach or a credible alternative would cost under the same constraints.
  Distinguish decisions made together from prerequisites and later changes.
- **Design.** Trace one example across the relevant components. Explain who
  owns state, what crosses each boundary and when a change becomes visible
  or durable. Include the important failure or recovery path. For a UI change,
  consider navigation, focus, accessibility and what survives a layout change.
- **Consequences.** Give the benefit, the new costs and the limits of the
  guarantee. Explain how to test the claim and what would warrant revisiting it.
- **Evidence.** Link the original discussion or implementation and the code
  or tests that support the account. Keep commands and API examples in their
  existing guides.

Use a Mermaid diagram when it helps the reader follow the design. A sequence
diagram can explain a retry. A flowchart can show state ownership or a branch
in a decision. Label the arrows, explain the important takeaway in prose and
check that the diagram renders. A table can work better for independent
choices, as in [workspace dependencies](docs/decisions/0013-workspace-dependencies.md).

#### Preserve the history

Label reconstructed records `Retrospective`. Use the date on the merge commit
that established the choice (`git show -s --format=%cs <commit>`). Check the discussion against the code
at the time and the current implementation. Make clear when a trade-off is
your analysis. Only attribute a motive or rejected alternative to the team
when the evidence supports it.

Correct factual errors and broken links in place. When the choice changes,
write a new ADR, link back to the old one and mark the old record and its
index row `Superseded by` with a link to the replacement. Keep the original
reasoning and number. See [the former save queue](docs/decisions/0006-save-queue.md).

### Post Incident Reviews

Write one when a problem shows that a check, a rule or a habit was missing, such as
a red main or a fault that comes back. The [reviews](docs/incidents/README.md) say
when, how and from which template. An ADR records what we chose. A review records
what went wrong and what prevents it.

## Agent contributions

- Follow the AGENTS.md files that apply to the code you change.
- Stay within the task you were given. Don't change unrelated files or someone
  else's uncommitted work.
- Don't bypass branch protection, required checks or review.
- Never commit credentials, tokens or personal data.
- Don't claim a review, approval or test run that didn't happen.
- Ask when a decision belongs to a maintainer, or when you aren't sure.
