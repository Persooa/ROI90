/* =====================================================================
   core/swatches.js – color dots of the product cards (option "Kolory")
   Shared by last-seen, cart-reco, bestseller and similar. The card template has
   <div data-slot="swatches" role="group" hidden> outside the link; styles are in core/base.css.
   Data: p.variants from build.js (colorVariants(): products of the same groupId, itself
   included, each with swatch { hex, label }). Fewer than 2 variants = no dots.
   The widget handles the click itself (it knows fillProduct and its tracking):
   a dot is [data-slot="swatch"] with data-variant-id.
   ===================================================================== */
(() => {
  'use strict';

  const MAX = 4; // more variants → "+N" after the last dot

  /** Dots for one card, once on render. `t` = the widget's text helper (colorsGroup, colorLabel, colorsMore). */
  const render = (card, p, t) => {
    const box = card.querySelector('[data-slot="swatches"]');
    const variants = p.variants || [];
    if (!box || variants.length < 2) return; // one color = no dots
    box.setAttribute('aria-label', t('colorsGroup'));
    for (const v of variants.slice(0, MAX)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'w-card__swatch';
      btn.dataset.slot = 'swatch';
      btn.dataset.variantId = v.id;
      btn.style.setProperty('--swatch', v.swatch.hex);
      btn.setAttribute('aria-label', t('colorLabel', { color: v.swatch.label }));
      btn.title = v.swatch.label;
      box.append(btn);
    }
    if (variants.length > MAX) {
      const more = document.createElement('span');
      more.className = 'w-card__swatch-more';
      more.textContent = t('colorsMore', { n: variants.length - MAX });
      box.append(more);
    }
    box.hidden = false;
  };

  /** Marks the dot of the product the card shows now (aria-pressed). */
  const select = (card, id) => {
    for (const btn of card.querySelectorAll('[data-slot="swatch"]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.variantId === id));
    }
  };

  window.ROI = window.ROI || {};
  window.ROI.swatches = { MAX, render, select };
})();
