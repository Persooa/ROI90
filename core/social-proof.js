/* =====================================================================
   core/social-proof.js – "Social Proof" of a product card: stars + "4,5 (18)".
   ROI.socialProof.render(product, opts) → element, or null when the product has no usable data
   (the feed may not carry rating/reviewCount for every product – then the card simply has no element).
   Data: product.rating (0–5) and product.reviewCount, validated by build.js (both valid or both null);
   the page's threshold ROI_CONFIG.minReviews hides ratings based on too few reviews.
   Texts are Polish by default; a widget can override them with opts.texts (widget.json `texts`):
     proofAria   "Ocena {rating} na 5, {count} {noun}"
     proofNouns  ["opinia", "opinie", "opinii"]   (1 / 2–4 / 5+ and teens)
   Styles: core/social-proof.css (token --color-star).
   ===================================================================== */
(() => {
  'use strict';

  const ROI = (window.ROI ??= {});

  // Polish plural: 1 opinia, 2–4 opinie, 5+ / 12–14 opinii
  const pluralIndex = (n) => {
    if (n === 1) return 0;
    const last = n % 10;
    const lastTwo = n % 100;
    return last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? 1 : 2;
  };

  const DEFAULTS = {
    proofAria: 'Ocena {rating} na 5, {count} {noun}',
    proofNouns: ['opinia', 'opinie', 'opinii']
  };

  /**
   * @param {{rating?: number|null, reviewCount?: number|null}} p  normalized product
   * @param {{texts?: object, minReviews?: number}} [opts]
   * @returns {HTMLElement|null}
   */
  const render = (p, opts = {}) => {
    const rating = Number(p && p.rating);
    const count = Number(p && p.reviewCount);
    const min = Math.max(1, Number(opts.minReviews ?? window.ROI_CONFIG?.minReviews) || 1);
    // Re-checked here as well: the data may come from somewhere other than build.js
    if (!(rating > 0 && rating <= 5) || !Number.isInteger(count) || count < min) return null;

    const texts = { ...DEFAULTS, ...(opts.texts || {}) };
    const nouns = Array.isArray(texts.proofNouns) && texts.proofNouns.length === 3 ? texts.proofNouns : DEFAULTS.proofNouns;
    const ratingText = (Math.round(rating * 10) / 10).toFixed(1).replace('.', ','); // 4,5

    const el = document.createElement('span');
    el.className = 'roi-proof';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', texts.proofAria
      .replace('{rating}', ratingText)
      .replace('{count}', String(count))
      .replace('{noun}', nouns[pluralIndex(count)]));

    const stars = document.createElement('span');
    stars.className = 'roi-stars';
    stars.setAttribute('aria-hidden', 'true');
    stars.style.setProperty('--roi-stars-pct', `${Math.round((rating / 5) * 1000) / 10}%`);

    const label = document.createElement('span');
    label.className = 'roi-proof__text';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = `${ratingText} (${count})`;

    el.append(stars, label);
    return el;
  };

  ROI.socialProof = { render, pluralIndex };
})();
