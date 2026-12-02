// Light/dark toggle: the button in the top-right corner (_layouts/default.html).
// Until a visitor picks a theme, the page follows the system setting. A pick is
// saved in localStorage and applied as <html data-theme="light|dark"> by the
// small script in <head>, before the page is drawn. Picking the theme the
// system already uses clears the saved pick, so the page follows the system again.
(() => {
  const button = document.querySelector('.theme-toggle');
  if (!button) return;
  const root = document.documentElement;
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (root.dataset.theme || (systemDark.matches ? 'dark' : 'light')) === 'dark';

  // The button shows a moon in light mode and a sun in dark mode (CSS reads aria-pressed)
  function update() {
    const dark = isDark();
    button.setAttribute('aria-pressed', dark);
    button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  }

  button.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    const followSystem = (next === 'dark') === systemDark.matches;
    if (followSystem) delete root.dataset.theme;
    else root.dataset.theme = next;
    try {
      if (followSystem) localStorage.removeItem('theme');
      else localStorage.setItem('theme', next);
    } catch (e) {
      // storage blocked (private mode, site data off): the pick lasts until the page is closed
    }
    update();
  });
  systemDark.addEventListener('change', update);
  update();
  button.hidden = false;
})();
