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
- When a layer is big, give a reading order in its description.

## Validation

- Run the checks that cover what you changed before you ask for review. CI
  runs formatting, linting, type checks, builds, and unit, integration and
  browser tests.
- Add tests for new or changed behavior. A test should check what the user or
  caller sees, not repeat how the code works.
- For a bug fix, first write a test that fails, then fix the bug.
- Check UI changes in a running app, and include screenshots or a recording.
- Don't weaken tests, assertions, timeouts or CI to get a change through.
  Fix the cause instead.
- Never make up results. Say which checks you ran, which failed, and which you
  skipped and why. Unit tests and static checks don't show that a browser flow
  works.

## Pull requests

- Fill in the [pull request template](.github/pull_request_template.md). Leave
  out sections that don't apply instead of writing filler.
- Describe the net change against the target branch, not the history of how
  you got there.
- Explain why, the decisions you made and the evidence that it works. Don't
  list files or restate the diff.
- Use plain sentences for titles, such as "Show messages that were silently
  lost".
- Open a draft until the change is ready for review.
- Keep the description up to date when the change moves on.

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
  an API or decision, such as compatibility fixtures or an approved design.
  Link it from the index. Preserve versioned handoff files and checksums together.
- Link to files or directories without line numbers. Check links and examples
  against the checkout. Remove obsolete instructions and their incoming links.

### Architecture decision records

Write an ADR when a choice changes a lasting constraint, such as who owns
stored data, how packages interact, or what happens when a write fails.
Routine fixes and dependency bumps usually need only the PR explanation.

Discuss proposals in an issue or PR. Include the record with the change that
adopts the decision. Use the next unused four-digit number and a short name
under `docs/decisions/`. Follow the [document contract example](docs/decisions/0005-document-contract.md)
and add a row to the [decision index](docs/decisions/README.md).

Start with the number and a title that states the choice. Give the status
(`Accepted`) and adoption date (`YYYY-MM-DD`). For a retrospective, label it
`Retrospective` and use the merge date that established the choice. Use these
sections in order.

1. **Context** describes the problem, constraints and relevant prior approach.
2. **Decision** says what changed and why. Include alternatives when the
   discussion supports them. Flag uncertainty about historical intent.
3. **Consequences** explains the benefit, cost and remaining failure modes.
4. **Evidence** links to the PR or commit and relevant code or tests.

Correct factual errors and broken links in place. When the choice changes,
write a new ADR, link back to the old one and mark the old record and its
index row `Superseded by` with a link to the replacement. Keep the original
reasoning and number. See [the former save queue](docs/decisions/0006-save-queue.md).

## Agent contributions

- Follow the AGENTS.md files that apply to the code you change.
- Stay within the task you were given. Don't change unrelated files or someone
  else's uncommitted work.
- Don't bypass branch protection, required checks or review.
- Never commit credentials, tokens or personal data.
- Don't claim a review, approval or test run that didn't happen.
- Ask when a decision belongs to a maintainer, or when you aren't sure.
