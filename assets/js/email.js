// Email addresses are written as <code class="email">name<i class="at"></i>host<i class="dot"></i>...</code>:
// the "@" and "." are drawn by CSS (_layouts/default.html), so neither the
// HTML nor the page text holds an address for scrapers to harvest. Copying
// would therefore lose the separators; this puts the real address on the
// clipboard instead whenever a copied selection touches an address.
(() => {
  const emails = [...document.querySelectorAll('.email')];
  if (!emails.length) return;
  const SEPARATORS = { at: '@', dot: '.' };

  // The address as shown: its text, with each drawn separator as a character
  const address = el => [...el.childNodes]
    .map(node => (node.nodeType === Node.TEXT_NODE ? node.data : SEPARATORS[node.className] ?? node.textContent))
    .join('');

  // Screen readers: name each drawn separator (set here rather than in the HTML,
  // so the words "at" and "dot" are not in the page source either)
  for (const el of emails) {
    for (const glyph of el.querySelectorAll('i')) {
      glyph.setAttribute('role', 'img');
      glyph.setAttribute('aria-label', glyph.className);
    }
  }

  document.addEventListener('copy', e => {
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed) return;
    const touched = emails.filter(el => selection.containsNode(el, true));
    if (!touched.length) return;
    let text = selection.toString();
    for (const el of touched) {
      const shown = el.textContent;   // what the browser would copy: the address without its separators
      // Whole address selected (maybe with text around it): fix it in place.
      // Only part of it: copy the whole address.
      text = text.includes(shown) ? text.replace(shown, address(el)) : address(el);
    }
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
  });
})();
