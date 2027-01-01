# 0001 · Tests and CI got slow, unsteady and hard to read

Date: 2026-12-31 · Status: Open

## Summary

At the end of December, a quarter of our CI runs failed, a run could take 47 minutes,
and nobody could read the browser tests. On December 31, main went red while we
were repairing CI. Each fault had got its own browser test, tests entered main after
one green run, and a known fault didn't stop anybody from merging. A merge queue, five
repeats of each changed test, and fewer and simpler tests prevent it now. At the end, ten full runs of one commit passed.

## Impact

- **Waiting.** Of the last 49 finished runs before 09:04 UTC on December 31, 12 failed.
  Half of them took 23 minutes or longer, and the longest took 47.
- **Work.** On December 31, all four workers and the coordinator worked on tests and CI. The
  redesign of the editor waited.
- **Hidden faults.** Behind the failures were at least 11 real faults in the app. People could
  lose a click, a tap or the letters they typed.
- **Trust.** The maintainer had to say three things that a rule or a review should have said:
  the tests are flaky, they are hard to read, and main must not be red.

## Timeline

| When (UTC) | What happened |
| --- | --- |
| December 1 | The background of the app starts to move (#499). It keeps one processor busy in every desktop test. Nobody measures it until December 31 |
| December 22 to 31 | The browser tests grow from 44 files with 9,994 lines to 100 files with 22,319 lines |
| December 30, from 19:42 | 15 runs fail, 13 of them on one of two new tests. Both had been merged after one green run |
| December 30 | The maintainer: no tolerance for flaky tests. From now on, nobody starts a failed run again |
| December 31, 02:19 to 09:04 | 12 of 49 finished runs fail |
| 09:30 | Two tests at once in each job (#889). It doesn't help and is dropped |
| About 09:35 | The maintainer finds the tests in #888 hard to read. They had been approved. There is no Playwright or Vitest skill in the repository |
| 11:11 | `handle-height:192` fails on #890, which only adds text. It gets a repair, but merging goes on |
| 11:29 to 12:02 | Five merges. At 12:02, main's run after the first of them (#888) fails on that same test. The runs after the others are cancelled, some by newer merges and two by the coordinator |
| 12:15 | The maintainer points out that main is red. Only the two repairs may merge now |
| 12:20 | The merge queue is on. Since 12:43, all 32 runs of main were green |
| 17:23 | Main no longer repeats what the queue has tested (#900) |
| 19:41 | Pull requests run only the browser tests that they change (#891) |
| 20:23 | A full run takes about 10 minutes, and its browser jobs 37 minutes of machine time instead of 71. 83 files with about 13,100 lines are left |
| 22:58 to 23:37 | Ten full runs of the same commit, side by side. All 72 jobs pass, and no test fails once |

## Root causes

### 1. Every fault got a browser test, and nobody looked at the sum

A browser test was the best proof for a repair, so each repair brought one. Nobody
asked which cheaper test could show the same, or which existing test it replaced. A key
in a note could only be tested with a login, a database and a page load, because there
was no other way. No pull request said how many minutes it added.

**Missing:** a rule for which test belongs where, a cheap way to test keys, and a limit
that a slow suite runs into.

### 2. An unsteady test could enter main

One green run was enough. A test that fails now and then is green most of the time. When
it failed later, starting the run again was normal, so nobody had to ask why.

**Missing:** a check that repeats new tests, and the rule against starting again.

### 3. We read "flaky" as "bad test"

A failure that comes and goes looks like a fault of the test. In at least 11 cases, the
app had the fault: #851, #853, #854, #864, #874, #875, #879, #885, #886, #893 and #898. Our tests also hid some: Playwright's click takes 0 ms, and with a click
of 100 ms, like a person's, letters were lost.

**Missing:** the habit to force a failure before calling it anything, and test helpers that
act like a person.

### 4. A known fault didn't stop the merges

Each pull request was tested alone, and not with the newest main. When a test failed for a
reason that was already on main, it became one task among others. Cancelled runs of main hid
the state from everybody.

**Missing:** a gate that tests what main will be, and the rule that a fault on main comes
before everything else.

### 5. We repaired by adding

Against unsteady tests we built recorders in the page, made-up events and our own runs with
slow pages. Each solved the case at hand and made the next test harder to read. Tricks were
copied from tests nearby, because those had been approved. Reviews asked whether a test finds
the fault, and seldom whether anybody can read it.

It happened again during the cleanup. The list of tests to move only named a level, such as
"Vitest". Two replacements had 279 and 199 lines of faked browser (#918, #920).

**Missing:** one good example, the skills for our test tools, and the question "is this
simpler than before?" in each review.

### 6. We guessed where we could have measured

The moving background, testing everything twice, and two tests at once were all questions that
half an hour of measuring answered. The maintainer asked about two of them first.

**Missing:** the habit to measure before giving a number or a reason.

## How we noticed

The maintainer noticed the unsteady tests, the hard-to-read tests and the red main. All three were
visible to us earlier, in run lists, in reviews and in the state of main.

## How it was fixed

- **Fewer and simpler tests.** Tests that another test covers are gone or merged. Single
  components moved to stories, and keys to tests with a real browser but without the app.
- **Less work twice.** The full suite runs once for each change, in the merge queue.
- **The faults in the app** behind the failures are repaired.

## What went well, what went wrong, where we were lucky

- **Well:** nearly every failure got a cause, with a recording and usually a way to force it. The
  simpler tests found new faults on their first day: letters lost below a card (#905, #913), a
  search result that opened twice (#907), and a row that stayed selected (#916). Comparing each deleted test with the
  one that covers it found several that were weaker than their names.
- **Wrong:** the same tests were repaired, and deleted some days later. Several workers changed
  the same files at once. The way to test changed several times in one week.
- **Lucky:** as far as we know, nobody lost text that was saved. Words of a tab that was still
  closing could be missing until #851.

## Actions

| Action | Prevents | Kind | Status |
| --- | --- | --- | --- |
| The merge queue tests each change with the newest main | 4 | Check | Done, 2026-12-31 |
| Each changed browser test runs five times (#891) | 2 | Check | Done |
| The browser jobs end after 15 minutes instead of 40, so a suite that grows fails by itself | 1, 6 | Check | Done, 2027-01-01 (#945) |
| Keys, cursor and pasting are tested in a real browser without the app (#901) | 1, 3 | Remove | Done |
| The test helpers click like a person, for 100 ms (#905) | 3 | Check | Done for key tests |
| The skills for Playwright and Vitest are in the repository (#890) | 5 | Guideline | Done, and replaced by the next two rows. Neither comes from the project itself |
| Only official skills, and Renovate updates them. It can't read `skills-lock.json`, so Microsoft's `apm` takes its place: Renovate supports it and updates the skill files too | 5 | Check | Done, 2027-01-01 (#939). Which tool updates them is still open (#917) |
| A `contributing` skill of our own, with one page each for writing tests, finding the cause of a failure, and debugging | 1, 3, 5, 6 | Guideline | Done, 2027-01-01 (#935) |
| `AGENTS.md`: which test belongs where, with "don't fake the browser" | 1, 5 | Guideline | Done, 2027-01-01 |
| `AGENTS.md`: a fault on main comes first, and nothing else merges | 4 | Guideline | Done, 2027-01-01 |
| Review question in the pull request template: what does this replace, and is it simpler? | 1, 5 | Guideline | Done, 2027-01-01 |
| The editor's remaining browser tests go with the redesign | 1 | Remove | Planned |

## Where the accounts differ

- **Runs with slow pages.** Two workers want them as a fixed part of the checks, because they
  found faults that five normal runs didn't. The coordinator took them out, because they needed
  our own code and held up to 8 of 20 machines. **Proposal:** use them by hand to find a cause,
  and not as a condition for a merge.
- **Splitting the work.** The workers got single failing tests for a long time. Three of them
  think that this led to repairs of symptoms. The coordinator agrees.

## Evidence

The accounts of the four workers and the coordinator, the runs named above, and the checklists
in [#846](https://github.com/atomly/journl/issues/846) and [#917](https://github.com/atomly/journl/issues/917).
