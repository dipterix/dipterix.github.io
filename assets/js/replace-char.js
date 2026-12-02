// Text kept from scrapers (the email address) is written one element per character:
//   <code class="replace-char" data-char="email"><i class="replace-char" data-char="ascii-n"></i>...</code>
// data-char says what each element stands for:
//   ascii-X   the character X: this script puts it in place of the element when the page loads
//   at, dot   "@" and ".": drawn by CSS (_layouts/default.html), never written as text
// So the HTML holds no readable address, and the page text never holds a whole one. Copying would
// lose the drawn characters; this puts the real text on the clipboard instead whenever a copied
// selection touches an outermost replace-char element (such as the "email" one).
(() => {
  const ASCII = 'ascii-';
  const DRAWN = new Map([['at', '@'], ['dot', '.']]);

  // ascii-X -> X. Then merge each run of characters into one text node, so that selection and
  // screen readers meet whole words, as if the text had been written out.
  const parents = new Set();
  for (const el of document.querySelectorAll(`.replace-char[data-char^="${ASCII}"]`)) {
    parents.add(el.parentNode);
    el.replaceWith(el.dataset.char.slice(ASCII.length));
  }
  for (const parent of parents) parent.normalize();

  // Screen readers: name each drawn character (set here rather than in the HTML, so that no
  // label in the page source spells the address out)
  for (const el of document.querySelectorAll('.replace-char[data-char]')) {
    if (DRAWN.has(el.dataset.char)) {
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', el.dataset.char);
    }
  }

  // The real text of a node: its text, with each drawn character as itself
  const decode = node => (node.nodeType === Node.TEXT_NODE ? node.data
    : DRAWN.get(node.dataset?.char) ?? [...node.childNodes].map(decode).join(''));

  // Outermost replace-char elements with text in them (the email address); a drawn character
  // on its own has no text to be found by in the copied selection, so it is left out
  const groups = [...document.querySelectorAll('.replace-char')]
    .filter(el => !el.parentElement?.closest('.replace-char') && el.textContent);
  if (!groups.length) return;

  document.addEventListener('copy', e => {
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed) return;
    const touched = groups.filter(el => selection.containsNode(el, true));
    if (!touched.length) return;
    let text = selection.toString();
    for (const el of touched) {
      const shown = el.textContent;   // what the browser would copy: the text without its drawn characters
      // Whole element selected (maybe with text around it): fix it in place.
      // Only part of it: copy the whole element's text.
      text = text.includes(shown) ? text.replace(shown, decode(el)) : decode(el);
    }
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
  });
})();
