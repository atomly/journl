#!/usr/bin/env bash
# Install the system libraries a Playwright browser needs on a hosted runner.
#
# Ubuntu's mirror for hosted runners sometimes slows to about 60 kB/s. Packages
# are therefore downloaded in a separate step, which can be stopped and resumed
# from another mirror without leaving a half-installed package behind.
#
# Usage: install-libraries.sh <workspace package> <browser> <download cache>
set -euo pipefail

package=$1
browser=$2
cache=$3
mirrors=/etc/apt/apt-mirrors.txt

playwright() { pnpm --filter "$package" exec playwright "$@"; }

mkdir -p "$cache"
config=$(sudo mktemp /etc/apt/apt.conf.d/99playwright-XXXXXXXX)
trap 'sudo rm -f "$config"; sudo chown -R "$(id -u):$(id -g)" "$cache"' EXIT
{
  # Third-party package feeds on the runner must not block the test suite.
  echo 'Dir::Etc::sourceparts "-";'
  if [[ -f /etc/apt/sources.list.d/ubuntu.sources ]]; then
    echo 'Dir::Etc::sourcelist "/etc/apt/sources.list.d/ubuntu.sources";'
  fi
  echo "Dir::Cache::archives \"$cache\";"
  echo 'APT::Keep-Downloaded-Packages "true";'
  echo 'APT::Sandbox::User "root";'
  echo 'Acquire::Retries "3";'
  echo 'Acquire::http::Timeout "20";'
  echo 'Acquire::https::Timeout "20";'
} | sudo tee "$config" >/dev/null
# apt only uses files from this configuration if it can read it.
sudo chmod 644 "$config"

# Run a download for a short while, then continue it from the main archive.
download() {
  sudo timeout "${FIRST_TRY:-2m}" "$@" && return
  echo "::notice::The default Ubuntu mirror is slow. Switching to archive.ubuntu.com."
  if [[ -f "$mirrors" ]]; then
    echo 'https://archive.ubuntu.com/ubuntu/' | sudo tee "$mirrors" >/dev/null
  fi
  sudo timeout 10m "$@"
}

download apt-get update
# Playwright lists missing packages with two leading spaces.
mapfile -t missing < <(playwright install-deps --dry-run "$browser" | sed -n 's/^  \([a-z0-9][a-z0-9.+-]*\)$/\1/p')
if ((${#missing[@]})); then
  download apt-get install --download-only --yes --no-install-recommends "${missing[@]}"
fi

# Playwright has the final say. Everything it needs is already downloaded.
timeout 5m pnpm --filter "$package" exec playwright install-deps "$browser"

# Drop packages that newer versions replaced, so the cache stays small.
sudo apt-get autoclean --yes >/dev/null
sudo rm -rf "$cache/partial" "$cache/lock"
