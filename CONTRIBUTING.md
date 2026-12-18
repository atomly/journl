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

- When behavior or conventions change, update the docs and agent instructions
  that describe them in the same pull request.
- Keep durable guidance in AGENTS.md, API examples in package READMEs, and
  explanations of why in the code or pull request. Don't commit work logs,
  status reports or one-off plans.
- Don't document details that go stale quickly, such as counts, dates, single
  test commands or lists of files.
- Link to files, folders or packages, not to line numbers. Line links break
  as soon as the code moves.
- Keep notes about temporary workarounds, such as "until a dependency
  releases a fix", in a code comment next to the workaround. Don't put them in
  READMEs, where nobody removes them when the workaround goes.

## Agent contributions

- Follow the AGENTS.md files that apply to the code you change.
- Stay within the task you were given. Don't change unrelated files or someone
  else's uncommitted work.
- Don't bypass branch protection, required checks or review.
- Never commit credentials, tokens or personal data.
- Don't claim a review, approval or test run that didn't happen.
- Ask when a decision belongs to a maintainer, or when you aren't sure.
