# dipterix.org

Built and deployed by the GitHub Actions workflow `.github/workflows/pages.yml`, which uses GitHub Pages' own Jekyll (no theme, no plugins). It runs on every push to `master`, every Saturday night (US Eastern), and on demand (Actions tab > "Build and deploy site" > "Run workflow"). This needs Settings > Pages > Build and deployment > Source set to "GitHub Actions".

- Edit the front page in `index.md`. The head, styles, Google Analytics tag and script tags live in `_layouts/default.html`.
- Scripts live in `assets/js/`: `background.js` (particle network behind the page, in `<canvas id="background">`), `particle.js` (brain animation), `theme.js` (light/dark toggle in the top-right corner; the page is dark until a visitor picks light, and the pick is remembered), `email.js` (puts the real address on the clipboard when the email is copied; see below) and `gh-card.js` (GitHub activity card in `<div id="gh-card">`).
- `background.js` and `particle.js` are ES modules that share one copy of three.js in `assets/js/lib/three-0.186.1/`: `build/three.core.js` and `build/three.module.js` from the npm package, unmodified. The import map in `_layouts/default.html` points `three` at it. To upgrade, put the new version's two files in a new `assets/js/lib/three-<version>/` folder, change the import map, and delete the old folder. Don't name the folder `vendor`: `.gitignore` ignores that name, so it would never be deployed.
- The email address in `index.md` has no "@" or "." in it, to keep it away from scrapers: write it as `<code class="email">name<i class="at"></i>host<i class="dot"></i>edu</code>`. The layout's CSS draws the separators, and `email.js` turns them back into characters when someone copies the address.
- Colours are CSS variables at the top of the layout's styles: one line for the dark theme (the default) and one for the light theme. The background's colour and strength are `--network` and `--network-opacity`. Its density, link distance, speed and frame rate are in `CONFIG` at the top of `background.js`.
- The card reads `assets/data/github.json`, which the workflow writes with `.github/scripts/github-stats.sh` before each build. To preview the card locally, run `GH_USER=dipterix bash .github/scripts/github-stats.sh assets/data/github.json` (needs the `gh` CLI; the file is git-ignored).
- GitHub pauses the Saturday run after 60 days without a push to this repo; turn it back on from the Actions tab.
- Push to `master` to publish.
- `assets/yael/` is the self-contained YAEL demo linked from the Beauchamp Lab wiki.
