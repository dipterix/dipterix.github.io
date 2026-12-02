#!/usr/bin/env bash
# Writes the number of RAVE modules for the "modules" badge in the package
# table of index.md: the entries of the InteractiveModules field in RAVE-CONFIG
# of rave-ieeg/rave-pipelines (default branch). Jekyll reads the output as
# site.data.<file name>, so it goes into _data/.
#
# Usage: bash .github/scripts/rave-modules.sh _data/rave_pipelines.json
# Needs the GitHub CLI (gh), logged in or given GH_TOKEN. The Pages workflow
# runs this before every build with the workflow's own token.
set -euo pipefail

repo="rave-ieeg/rave-pipelines"
out="${1:?usage: rave-modules.sh <output.json>}"
mkdir -p "$(dirname "$out")"

# RAVE-CONFIG has the format of an R DESCRIPTION file: a field starts at the
# beginning of a line ("Name: value") and indented lines continue it.
# InteractiveModules is a comma-separated list of module folders.
modules=$(gh api "repos/$repo/contents/RAVE-CONFIG" -H "Accept: application/vnd.github.raw" |
  awk '
    /^[^ \t\r]/ { infield = sub(/^InteractiveModules:/, "") }
    infield {
      gsub(/[ \t\r]/, "")
      n = split($0, items, ",")
      for (i = 1; i <= n; i++) if (items[i] != "" && !seen[items[i]]++) count++
    }
    END { print count + 0 }')

if [ "$modules" -eq 0 ]; then
  echo "No InteractiveModules found in RAVE-CONFIG of $repo" >&2
  exit 1
fi

jq -n --arg repo "$repo" --argjson modules "$modules" \
  '{updated: (now | todate), repo: $repo, modules: $modules}' > "$out.tmp"
mv "$out.tmp" "$out"
echo "Wrote $out: $modules modules"
