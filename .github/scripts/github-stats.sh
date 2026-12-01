#!/usr/bin/env bash
# Writes the data for the GitHub card on the front page (assets/js/gh-card.js):
# projects, stars, followers, issues and PRs opened in the past year, and the
# past year's contribution calendar (the tile plot on your GitHub profile).
#
# Usage: GH_USER=dipterix bash .github/scripts/github-stats.sh assets/data/github.json
# Needs the GitHub CLI (gh), logged in or given GH_TOKEN. The Pages workflow
# runs this before every build with the workflow's own token.
set -euo pipefail

user="${GH_USER:?set GH_USER to a GitHub user name}"
out="${1:?usage: github-stats.sh <output.json>}"
mkdir -p "$(dirname "$out")"

projects=$(gh api "users/$user" --jq .public_repos)
# Stars on the user's own repos (not forks); read every page of 100
stars=$(gh api --paginate "users/$user/repos?per_page=100" \
  --jq '.[] | select(.fork | not) | .stargazers_count' | awk '{s += $1} END {print s + 0}')

# contributionsCollection defaults to the past year, like the GitHub profile
gh api graphql -f login="$user" -f query='
  query($login: String!) {
    user(login: $login) {
      followers { totalCount }
      contributionsCollection {
        totalIssueContributions
        totalPullRequestContributions
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }' |
  jq --argjson projects "$projects" --argjson stars "$stars" '
    .data.user as $u
    | if $u == null then error("GitHub user not found") else . end
    | $u.contributionsCollection as $c
    | {
        updated: (now | todate),
        projects: $projects,
        stars: $stars,
        followers: $u.followers.totalCount,
        issues: $c.totalIssueContributions,
        prs: $c.totalPullRequestContributions,
        contributions: $c.contributionCalendar.totalContributions,
        # one array per week (Sunday first); each day is [date, count, level 0-4]
        weeks: [$c.contributionCalendar.weeks[] | [.contributionDays[] | [
          .date, .contributionCount,
          {NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4}[.contributionLevel]
        ]]]
      }' > "$out.tmp"
mv "$out.tmp" "$out"
echo "Wrote $out"
