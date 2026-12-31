"""List every failure of the ten runs as Markdown.

Usage: failures.py <folder with the reports> <commit>
"""

import json
import sys
from collections import defaultdict
from pathlib import Path

RUNS = range(1, 11)
SHARDS = [f"{browser}-{shard}" for browser in ("chromium", "webkit") for shard in (1, 2, 3)]
PARTS = {
    **{shard: ["browser"] for shard in SHARDS},
    "components": ["stories-ui", "stories-web", "keys"],
}


def playwright(suite, path=()):
    """Each test as (name, passed or skipped or failed, message)."""
    for spec in suite.get("specs", []):
        for test in spec["tests"]:
            results = test["results"]
            errors = [result["error"].get("message", "") for result in results if result.get("error")]
            status = {"expected": "passed", "skipped": "skipped"}.get(test["status"], "failed")
            name = " › ".join([f"{spec['file']}:{spec['line']}", *path, spec["title"]])
            yield name, status, errors[0] if errors else ""
    for child in suite.get("suites", []):
        # The outermost suite is the file.
        title = () if child["title"] == child.get("file") else (child["title"],)
        yield from playwright(child, (*path, *title))


def vitest(report):
    for file in report["testResults"]:
        name = file["name"].split("/journl/")[-1]
        tests = file["assertionResults"]
        for test in tests:
            status = {"passed": "passed", "failed": "failed"}.get(test["status"], "skipped")
            yield f"{name} › {test['fullName']}", status, "\n".join(test.get("failureMessages") or [])
        if file["status"] == "failed" and not any(test["status"] == "failed" for test in tests):
            yield f"{name} (the whole file)", "failed", file.get("message", "")


folder, commit = Path(sys.argv[1]), sys.argv[2]
failures = defaultdict(list)
counts = defaultdict(lambda: defaultdict(int))
broken = []
for run in RUNS:
    for part, reports in PARTS.items():
        place = folder / f"report-{run}-{part}"
        failed = 0
        for report in reports:
            try:
                data = json.loads((place / f"{report}.json").read_text())
            except (OSError, ValueError) as error:
                broken.append(f"Run {run}, {part}, {report}: no report ({type(error).__name__})")
                continue
            for error in data.get("errors", []):
                broken.append(f"Run {run}, {part}: {error.get('message', error)}")
            tests = playwright(data) if report == "browser" else vitest(data)
            for name, status, message in tests:
                counts[run][status] += 1
                if status == "failed":
                    failed += 1
                    failures[f"{part.split('-')[0]}: {name}"].append((run, message))
        outcome = place / "outcome"
        result = outcome.read_text().strip() if outcome.exists() else "missing"
        if result != "success" and not failed:
            broken.append(f"Run {run}, {part}: ended with '{result}', and no test failed")


def first_line(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return lines[0].replace("|", "\\|")[:200] if lines else ""


print(f"# Ten full runs of {commit}\n")
print("| Run | Passed | Failed | Skipped |\n| --- | --- | --- | --- |")
for run in RUNS:
    count = counts[run]
    print(f"| {run} | {count['passed']} | {count['failed']} | {count['skipped']} |")
print("\n## Failures\n")
if failures:
    print("| Test | Failed | Runs | First error |\n| --- | --- | --- | --- |")
    for name, found in sorted(failures.items(), key=lambda item: -len(item[1])):
        runs = ", ".join(str(run) for run, _ in found)
        print(f"| {name.replace('|', '/')} | {len(found)} of 10 | {runs} | {first_line(found[0][1])} |")
else:
    print("No test failed.")
if broken:
    print("\n## Runs that are not complete\n")
    print("\n".join(f"- {line.splitlines()[0]}" for line in broken))
totals = {sum(counts[run].values()) for run in RUNS}
if len(totals) > 1:
    print(f"\nThe runs do not have the same number of tests: {sorted(totals)}.")
