/* =====================================================================
   core/frame-help.js – "?" button next to the frame label ("Scenariusz ROI · …")
   The build puts <button data-roi-help data-help-title data-help="[…]"> inside .roi-frame__label.
   A click opens one shared modal (ROI.Popup) with the conditions the widget needs to be shown.
   The text comes from build entry "conditions" in placements/<name>/config.json (see build.js).
   Presentation only – not part of the widget. Requires core/popup.js (the build inserts it earlier).
   The script sits at the end of <body>, so the DOM is already ready.
   ===================================================================== */
(() => {
  'use strict';

  const buttons = document.querySelectorAll('[data-roi-help]');
  if (!buttons.length || !window.ROI || !window.ROI.Popup) return;

  let root = null;
  let popup = null;
  let titleEl = null;
  let bodyEl = null;

  // Built on the first click; one dialog serves every button on the page
  const create = () => {
    root = document.createElement('div');
    root.className = 'roi-help';
    root.hidden = true;
    root.innerHTML = `
      <div class="roi-help__dialog" data-popup-dialog aria-labelledby="roi-help-title">
        <header class="roi-help__head">
          <h2 class="roi-help__title" id="roi-help-title"></h2>
          <button class="roi-help__close" type="button" data-popup-close aria-label="Zamknij">&times;</button>
        </header>
        <div class="roi-help__body"></div>
      </div>`;
    document.body.append(root); // outside the frame: the label clips its content
    titleEl = root.querySelector('.roi-help__title');
    bodyEl = root.querySelector('.roi-help__body');
    popup = window.ROI.Popup(root, { initialFocus: '[data-popup-close]' });
  };

  const parse = (raw) => {
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list : [String(list)];
    } catch (e) {
      return [raw || ''];
    }
  };

  const fill = (btn) => {
    const lines = parse(btn.dataset.help);
    titleEl.textContent = btn.dataset.helpTitle || '';
    bodyEl.replaceChildren();
    // textContent only: the text is plain, so it cannot inject markup
    if (lines.length === 1) {
      const p = document.createElement('p');
      p.textContent = lines[0];
      bodyEl.append(p);
      return;
    }
    const ul = document.createElement('ul');
    for (const line of lines) {
      const li = document.createElement('li');
      li.textContent = line;
      ul.append(li);
    }
    bodyEl.append(ul);
  };

  buttons.forEach((btn) => btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (!root) create();
    fill(btn);
    popup.open('opener');
  }));
})();
