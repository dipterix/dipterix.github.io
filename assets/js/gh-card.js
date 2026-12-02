// GitHub activity card: fills <div id="gh-card"> on the front page.
// The numbers and the past year's contribution calendar come from
// /assets/data/github.json, which .github/scripts/github-stats.sh writes on
// every site build (each push to master and every Saturday night), so
// visitors never call the GitHub API.
(() => {
  const card = document.getElementById("gh-card");
  if (!card) return;

  // Tiles get class l0-l4 for GitHub's activity levels; the layout's CSS colours
  // them from --gh-tiles, so they follow the light/dark theme
  const CELL = 10, STEP = 13;   // tile size and tile-to-tile distance, in SVG units
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const fmt = n => Number(n).toLocaleString("en-US");
  // Calendar days are plain dates ("2026-11-30"); read and print them in UTC so
  // the visitor's time zone can't shift them by a day
  const utcDate = s => new Date(s + "T00:00:00Z");
  const dayName = d => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  function render(d) {
    const width = d.weeks.length * STEP - (STEP - CELL);
    const height = 7 * STEP - (STEP - CELL);

    // One column per week, one row per weekday (Sunday on top), like GitHub's chart
    let tiles = "";
    d.weeks.forEach((week, w) => week.forEach(([date, count, level]) => {
      const day = utcDate(date);
      const what = count === 0 ? "No contributions" : count === 1 ? "1 contribution" : `${fmt(count)} contributions`;
      tiles += `<rect x="${w * STEP}" y="${day.getUTCDay() * STEP}" width="${CELL}" height="${CELL}" rx="2"` +
               ` class="l${level >= 0 && level <= 4 ? level : 0}"><title>${what} on ${dayName(day)}</title></rect>`;
    }));

    // Month names above the week where each month starts; skip a month with
    // fewer than 3 weeks shown (at either end), where its name would not fit
    const starts = [];
    d.weeks.forEach((week, w) => {
      const m = utcDate(week[0][0]).getUTCMonth();
      if (!starts.length || starts[starts.length - 1].m !== m) starts.push({ w, m });
    });
    const months = starts
      .filter((s, i) => (i + 1 < starts.length ? starts[i + 1].w : d.weeks.length) - s.w >= 3)
      .map(s => `<span style="left:${(100 * s.w * STEP / width).toFixed(2)}%">${MONTHS[s.m]}</span>`)
      .join("");

    const updated = new Date(d.updated).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

    card.innerHTML = `
      <div class="gh-stats">
        <div><b>${fmt(d.projects)}</b>Projects</div>
        <div><b>${fmt(d.stars)}</b>Stars</div>
        <div><b>${fmt(d.followers)}</b>Followers</div>
        <div><b>${fmt(d.issues)}</b>Issues<small>past year</small></div>
        <div><b>${fmt(d.prs)}</b>PRs<small>past year</small></div>
      </div>
      <div>${fmt(d.contributions)} contributions in the past year</div>
      <div class="gh-months">${months}</div>
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily GitHub contributions in the past year">${tiles}</svg>
      <div class="gh-note">Data from GitHub, updated ${updated}.</div>`;
  }

  fetch("/assets/data/github.json")
    .then(res => { if (!res.ok) throw new Error(res.statusText); return res.json(); })
    .then(render)
    .catch(() => { card.textContent = "GitHub activity is not available right now."; });
})();
