# dipterix.org

Built and deployed by the GitHub Actions workflow `.github/workflows/pages.yml`, which uses GitHub Pages' own Jekyll (no theme, no plugins). It runs on every push to `master`, every Saturday night (US Eastern), and on demand (Actions tab > "Build and deploy site" > "Run workflow"). This needs Settings > Pages > Build and deployment > Source set to "GitHub Actions".

- Edit the front page in `index.md`. The head, styles, Google Analytics tag and script tags live in `_layouts/default.html`.
- Scripts live in `assets/js/`: `particle.js` (brain animation) and `gh-card.js` (GitHub activity card in `<div id="gh-card">`).
- The card reads `assets/data/github.json`, which the workflow writes with `.github/scripts/github-stats.sh` before each build. To preview the card locally, run `GH_USER=dipterix bash .github/scripts/github-stats.sh assets/data/github.json` (needs the `gh` CLI; the file is git-ignored).
- GitHub pauses the Saturday run after 60 days without a push to this repo; turn it back on from the Actions tab.
- Push to `master` to publish.
- `assets/yael/` is the self-contained YAEL demo linked from the Beauchamp Lab wiki.
