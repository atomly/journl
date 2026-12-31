#!/bin/bash
# late.sh merge <branch commit> <main commit>: the branch with that main, and the late pages on top.
# late.sh rounds <project> <late> <files…>: runs the files three times, each on its own database.
set -euo pipefail
case $1 in
merge)
  git config user.name late; git config user.email late@example.invalid
  git checkout -q --detach "$2"
  git merge -q --no-edit "$3"
  git checkout "$GITHUB_SHA" -- apps/web/src/testing/browser/late.ts apps/web/late-answers.cjs apps/web/playwright.config.ts .github/late.sh
  find apps/web/src -name '*.browser.spec.ts' -o -path '*/testing/browser/*.ts' ! -name late.ts | xargs perl -0pi -e \
    's#(import (?!type)[^;]*? from )"\@playwright/test"#$1"~/testing/browser/late"#g'
  grep -rn 'browser/late"' apps/web/src
  ;;
rounds)
  project=$2; export LATE=$3; shift 3; failed=0
  for round in $(seq ${ROUNDS:-3}); do
    LATE_SEED=$round pnpm --filter @acme/web test:browser --project="$project" "$@" || failed=1
    mkdir -p "rounds/$round"; cp -r apps/web/test-results/. "rounds/$round"
  done
  exit $failed
  ;;
esac
