// Light/dark toggle: the button in the top-right corner (_layouts/default.html).
// The page is dark unless a visitor picks light. The pick is saved in
// localStorage and applied as <html data-theme="light|dark"> by the small
// script in <head>, before the page is drawn.
(() => {
  const button = document.querySelector('.theme-toggle');
  if (!button) return;
  const root = document.documentElement;
  const isDark = () => root.dataset.theme !== 'light';

  // The button shows a moon in light mode and a sun in dark mode (CSS reads aria-pressed)
  function update() {
    const dark = isDark();
    button.setAttribute('aria-pressed', dark);
    button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  }

  button.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch (e) {
      // storage blocked (private mode, site data off): the pick lasts until the page is closed
    }
    update();
  });
  update();
  button.hidden = false;
})();
