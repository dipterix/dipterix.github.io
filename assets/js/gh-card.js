// GitHub activity card: fills <div id="gh-card"> on the front page.
// Uses GitHub's public API without a token (60 requests per hour per visitor
// IP). One uncached load makes about 4 requests; results are saved in
// localStorage for SAVE_MINUTES.
(() => {
  const card = document.getElementById("gh-card");
  if (!card) return;

  const USERNAME = "dipterix";
  const SAVE_MINUTES = 60;   // reuse data for this long
  // GitHub's public events API only returns about the last 30 days, so a longer
  // window shows empty weeks even when there was activity.
  const DAYS = 30;
  const COLORS = ["#1a3323", "#14532d", "#1e7a3c", "#2fb35a", "#4ade80"];

  async function getJSON(path) {
    const res = await fetch("https://api.github.com" + path);
    if (res.status === 403 || res.status === 429) throw new Error("GitHub's hourly limit was reached. Try again later.");
    if (!res.ok) throw new Error("Could not load data from GitHub.");
    return res.json();
  }

  // Read a list endpoint page by page (100 per page), up to maxPages pages
  async function getPages(path, maxPages) {
    let items = [];
    for (let page = 1; page <= maxPages; page++) {
      const batch = await getJSON(`${path}?per_page=100&page=${page}`);
      items = items.concat(batch);
      if (batch.length < 100) break;
    }
    return items;
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function dayKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  async function loadData() {
    // Use saved data if it's recent, so visitors don't hit GitHub's limit
    try {
      const saved = JSON.parse(localStorage.getItem("gh-" + USERNAME));
      if (saved && Date.now() - saved.time < SAVE_MINUTES * 60000) return saved.data;
    } catch (e) {}

    const user = await getJSON(`/users/${USERNAME}`);
    // Read every page of repos: the first 100 alone miss many of the stars
    const repos = (await getPages(`/users/${USERNAME}/repos`, 10)).filter(r => !r.fork);
    const events = await getPages(`/users/${USERNAME}/events/public`, 3);

    // Count each project's main language
    const languages = {};
    repos.forEach(r => { if (r.language) languages[r.language] = (languages[r.language] || 0) + 1; });

    // Count activities per day (skip "starred a project" so it shows your own work)
    const days = {};
    events.filter(e => e.type !== "WatchEvent").forEach(e => {
      const k = dayKey(new Date(e.created_at));
      days[k] = (days[k] || 0) + 1;
    });

    const data = {
      name: user.name || user.login,
      url: user.html_url,
      avatar: user.avatar_url,
      projects: user.public_repos,
      followers: user.followers,
      stars: repos.reduce((sum, r) => sum + r.stargazers_count, 0),
      languages: Object.entries(languages).sort((a, b) => b[1] - a[1]).slice(0, 5),
      days
    };
    try { localStorage.setItem("gh-" + USERNAME, JSON.stringify({ time: Date.now(), data })); } catch (e) {}
    return data;
  }

  function level(n) {
    if (n === 0) return 0;
    if (n === 1) return 1;
    if (n <= 3) return 2;
    if (n <= 6) return 3;
    return 4;
  }

  function render(d) {
    // Count the last DAYS days. The grid starts on the Sunday before, like
    // GitHub's chart, and leaves the days before the window blank.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - (DAYS - 1));
    const first = new Date(start);
    first.setDate(first.getDate() - first.getDay());

    let squares = "", total = 0;
    for (let day = new Date(first); day <= today; day.setDate(day.getDate() + 1)) {
      if (day < start) { squares += "<span></span>"; continue; }
      const n = d.days[dayKey(day)] || 0;
      total += n;
      squares += `<span style="background:${COLORS[level(n)]}" title="${n} on ${day.toDateString()}"></span>`;
    }

    const max = d.languages.length ? d.languages[0][1] : 1;
    const langs = d.languages.map(([name, count]) =>
      `<div class="gh-lang"><span style="width:90px">${escapeHTML(name)}</span>
       <div class="gh-bar" style="width:${(count / max) * 150}px"></div><span>${count}</span></div>`
    ).join("");

    card.innerHTML = `
      <div class="gh-head"><img src="${escapeHTML(d.avatar)}" alt=""><a href="${escapeHTML(d.url)}" target="_blank">${escapeHTML(d.name)}</a></div>
      <div class="gh-stats">
        <div><b>${d.projects}</b>Projects</div>
        <div><b>${d.stars}</b>Stars</div>
        <div><b>${d.followers}</b>Followers</div>
      </div>
      <div>${total} activities in the last ${DAYS} days</div>
      <div class="gh-grid">${squares}</div>
      <div>Top languages</div>
      ${langs}
      <div class="gh-note">Data from GitHub. New activity can take a few hours to appear.</div>`;
  }

  loadData().then(render).catch(err => {
    card.textContent = err.message;
  });
})();
