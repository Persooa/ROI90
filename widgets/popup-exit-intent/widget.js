/* =====================================================================
   widgets/popup-exit-intent/widget.js – "Okazja dnia" exit-intent popup in the basket
   Data: window.ROI_PRODUCTS (2 offers), window.ROI_CONFIG (params.extraDiscount, params.heading).
   The deal price is the regular price minus params.extraDiscount %.
   Requires core/tracker.js, core/popup.js and core/cart.js (inserted earlier by the build).
   The popup opens when the customer tries to leave the basket without extra products:
   - mouse: the cursor leaves the page through the top edge (desktop)
   - links: a click on an element with [data-mk-exit] in the mock ("Przejdź do dostawy", "Kontynuuj zakupy")
   - scroll: a fast scroll up after scrolling down (mobile / tablet)
   Once per page view; the "repeat" option (demo) shows it every time. "Pokaż popup" always opens it.
   Basket changes go through ROI.cart, which sends product.addToCart / cart.status itself.
   ===================================================================== */
(() => {
  'use strict';

  const { track, tracker, cart, options, Popup } = window.ROI;
  const cfg = window.ROI_CONFIG;
  const products = window.ROI_PRODUCTS;
  const texts = cfg.texts;
  const params = cfg.params || {};

  // --- Helpers ---
  const t = (key, vars = {}) => (texts[key] ?? '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

  // "1 299,00 zł" (non-breaking spaces), same format as the other widgets
  const formatPrice = (value, currency = 'PLN') => {
    if (!Number.isFinite(value)) return '';
    const [int, dec] = value.toFixed(2).split('.');
    return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${dec} ${currency === 'PLN' ? 'zł' : currency}`;
  };

  const toastEl = document.getElementById('roi-toast');
  toastEl.style.zIndex = '1200'; // above the popup overlay
  let toastTimer;
  const toast = (message) => {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2600);
  };

  // Stands in for the correlationId a recommendation response would return – one per page view
  const correlationId =
    window.crypto?.randomUUID?.() ??
    `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;

  const root = document.querySelector('[data-widget="popup-exit-intent"]');
  const popupEl = document.querySelector('[data-exit-popup]');
  if (!root || !popupEl) return;
  document.body.append(popupEl); // out of the frame, so position: fixed covers the whole page

  // Static texts from widget.json
  document.querySelectorAll('[data-t]').forEach((el) => {
    el.textContent = t(el.dataset.t);
  });
  document
    .querySelectorAll('[data-t-label]')
    .forEach((el) => el.setAttribute('aria-label', t(el.dataset.tLabel)));

  tracker.setContext({
    vertical: cfg.vertical,
    placement: cfg.placement,
    widget_type: cfg.widgetType,
  });
  track('page_open', { page_url: window.location.href.split('#')[0] });

  // --- State (demo options change it) ---
  const state = {
    triggers: { mouse: true, links: true, scroll: true },
    repeat: false,
    discount: Number(params.extraDiscount) || 35,
    wishlist: true,
  };
  let shown = false; // shown in this page view
  let armed = false; // triggers react only after a short delay, not on load
  let trigger = 'button'; // what opened the popup, for popup.view
  let triggerLink = null; // which [data-mk-exit] link (checkout / continue), for popup.view
  let closeSource = null; // set before an api close (e.g. after adding)
  setTimeout(() => {
    armed = true;
  }, 1500);

  // --- Deal price ---
  const dealOf = (p) => {
    const regular = p.oldPrice ?? p.price;
    const price = Math.round(regular * (1 - state.discount / 100) * 100) / 100;
    return { ...p, price, oldPrice: regular, discountPct: state.discount };
  };

  // --- Show conditions ---
  // Extra products = anything in the basket that wasn't there when the page opened
  const initialIds = new Set((window.ROI_CART?.items || []).map((x) => x.id));
  const hasExtras = () => cart.items().some((x) => !initialIds.has(x.productId));
  const blockReason = () => {
    if (shown && !state.repeat) return 'shown';
    if (!cart.totals().count) return 'empty';
    if (hasExtras()) return 'extras';
    return null;
  };

  const statusEl = root.querySelector('[data-exit-status]');
  const STATUS = { shown: 'hintShown', empty: 'hintBlockedEmpty', extras: 'hintBlockedExtras' };
  const renderStatus = () => {
    const reason = blockReason();
    statusEl.textContent = reason ? t(STATUS[reason]) : '';
  };

  // --- Cards ---
  const list = popupEl.querySelector('[data-exit-list]');
  const template = document.getElementById('rk-exit-card');
  const wishlist = new Set();
  const flashing = new Set(); // "Dodano ✓" before the popup closes

  const fillCart = (card, p) => {
    const btn = card.querySelector('[data-slot="cartAdd"]');
    const added = cart.qty(p.id) > 0 || flashing.has(p.id);
    btn.textContent = t(added ? 'cartAdded' : 'cartAdd');
    btn.setAttribute('aria-label', t(added ? 'cartAddedLabel' : 'cartAddLabel', { name: p.name }));
    if (added) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
  };

  const fillWish = (btn, p) => {
    const on = wishlist.has(p.id);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', t(on ? 'wishRemove' : 'wishAdd', { name: p.name }));
  };

  const fillCard = (card, p) => {
    const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
    const d = dealOf(p);
    slot('badge').textContent = t('discount', { pct: d.discountPct });
    slot('badge').setAttribute('aria-label', t('discountLabel', { pct: d.discountPct }));
    slot('oldPrice').textContent = formatPrice(d.oldPrice, p.currency);
    slot('oldPrice').setAttribute(
      'aria-label',
      `${t('oldPricePrefix')} ${formatPrice(d.oldPrice, p.currency)}`,
    );
    slot('price').textContent = formatPrice(d.price, p.currency);
    slot('price').setAttribute(
      'aria-label',
      `${t('pricePrefix')} ${formatPrice(d.price, p.currency)}`,
    );
  };

  const renderCard = (p, index) => {
    const card = template.content.firstElementChild.cloneNode(true);
    const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
    card.dataset.productId = p.id;
    card.dataset.position = index + 1;
    slot('link').href = p.url || '#';
    slot('link').textContent = p.name;
    slot('imageLink').href = p.url || '#';
    const img = slot('image');
    img.alt = p.name;
    if (p.image) img.src = p.image;
    fillCard(card, p);
    fillWish(slot('wish'), p);
    fillCart(card, p);
    return card;
  };

  const byId = new Map(products.map((p) => [p.id, p]));
  const cards = () => list.querySelectorAll('.rk-exit-card');
  list.append(...products.map(renderCard));

  const heading = popupEl.querySelector('[data-exit-heading]');
  heading.textContent = params.heading || cfg.title || '';

  // --- Popup ---
  const popup = Popup(popupEl, {
    initialFocus: '[data-slot="cartAdd"]:not([aria-disabled])',
    onOpen: () => {
      shown = true;
      renderStatus();
      track('popup.view', {
        trigger,
        ...(triggerLink ? { link: triggerLink } : {}),
        items: products.length,
        discount_pct: state.discount,
        campaignId: cfg.campaignId,
      });
    },
    onClose: (source) => {
      track('popup.close', { source: closeSource || source });
      closeSource = null;
      renderStatus();
    },
  });

  const openBy = (name, link = null) => {
    trigger = name;
    triggerLink = link;
    cards().forEach((card) => fillCart(card, byId.get(card.dataset.productId)));
    popup.open();
  };

  // Automatic triggers: only when armed, allowed and the conditions are met
  const tryOpen = (name, link) => {
    if (!armed || popup.isOpen || blockReason()) return false;
    if (document.querySelector('.is-open[aria-modal], .is-open > [aria-modal]')) return false; // another popup
    openBy(name, link);
    return true;
  };

  // "Pokaż popup" in the frame: always opens (sales demo)
  root.querySelector('[data-exit-show]').addEventListener('click', () => openBy('button'));

  // 1) Mouse leaves through the top edge (desktop). In the preview iframe: towards the toolbar.
  document.addEventListener('mouseout', (e) => {
    if (state.triggers.mouse && !e.relatedTarget && e.clientY <= 0) tryOpen('exit_mouse');
  });

  // 2) "Exit" links of the mock. Capture phase: runs before the mock's own handler (toast "W realnym wdrożeniu…")
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target.closest('[data-mk-exit]');
      if (!link || !state.triggers.links) return;
      if (tryOpen('exit_link', link.dataset.mkExit)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );

  // 3) Fast scroll up after scrolling down (mobile / tablet: touch or narrow screens)
  const SCROLL_MIN_DEPTH = 200; // px scrolled down before
  const SCROLL_UP_DIST = 120; // px up …
  const SCROLL_UP_MS = 350; // … within this time
  const narrowOrTouch = window.matchMedia('(max-width: 1023px), (pointer: coarse)');
  let lastY = window.scrollY;
  let peakY = lastY;
  let peakAt = performance.now();
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      const now = performance.now();
      if (y >= lastY) {
        peakY = y;
        peakAt = now;
      } else if (
        state.triggers.scroll &&
        narrowOrTouch.matches &&
        peakY >= SCROLL_MIN_DEPTH &&
        peakY - y >= SCROLL_UP_DIST &&
        now - peakAt <= SCROLL_UP_MS
      ) {
        if (tryOpen('exit_scroll')) peakY = y;
      }
      lastY = y;
    },
    { passive: true },
  );

  // --- Card actions (delegation) ---
  list.addEventListener('click', (e) => {
    const card = e.target.closest('.rk-exit-card');
    if (!card) return;
    const p = byId.get(card.dataset.productId);
    const position = Number(card.dataset.position);

    const wish = e.target.closest('[data-slot="wish"]');
    if (wish) {
      const on = !wishlist.has(p.id);
      if (on) wishlist.add(p.id);
      else wishlist.delete(p.id);
      fillWish(wish, p);
      toast(t(on ? 'wishAdded' : 'wishRemoved'));
      track('wishlist_click', { product_id: p.id, position, state: on ? 'added' : 'removed' });
      return;
    }

    if (e.target.closest('[data-slot="cartAdd"]')) {
      if (cart.qty(p.id) || flashing.has(p.id)) return;
      const d = dealOf(p);
      flashing.add(p.id);
      const ok = cart.add(d, {
        source: 'recommendation',
        track: {
          source: 'exit_intent',
          campaignId: cfg.campaignId,
          correlationId,
          position,
          offer: 'deal_of_day',
          discountPct: d.discountPct,
        },
      });
      fillCart(card, p);
      if (!ok) {
        flashing.delete(p.id);
        fillCart(card, p);
        return;
      }
      toast(t('cartToast', { name: p.name }));
      setTimeout(() => {
        flashing.delete(p.id);
        if (popup.isOpen) {
          closeSource = 'added';
          popup.close();
        }
      }, 1200);
      return;
    }

    if (e.target.closest('[data-slot="link"], [data-slot="imageLink"]')) {
      e.preventDefault(); // demo: no navigation
      toast(t('productToast'));
      track('product_click', { product_id: p.id, position, product_url: p.url });
    }
  });

  // Basket changes (here or in the basket rows) update the buttons and the status in the frame
  cart.subscribe(({ change }) => {
    const card = list.querySelector(
      `.rk-exit-card[data-product-id="${CSS.escape(change.productId)}"]`,
    );
    if (card) fillCart(card, byId.get(change.productId));
    renderStatus();
  });

  // --- Demo options (the "Opcje" window of preview.html) ---
  popupEl.classList.add('has-wish');
  const triggerRow = (name) => root.querySelector(`[data-trigger="${name}"]`);
  if (options) {
    options.register({
      id: 'popup-exit-intent',
      title: 'Okazja dnia (exit-intent)',
      base: { label: 'Popup', rbh: 0 }, // placeholder values: set the real RBH per option
      fields: [
        {
          key: 'triggerMouse',
          type: 'switch',
          label: 'Kursor w górę (desktop)',
          rbh: 0,
          value: true,
        },
        {
          key: 'triggerLinks',
          type: 'switch',
          label: 'Klik w wyjście z koszyka',
          rbh: 0,
          value: true,
        },
        {
          key: 'triggerScroll',
          type: 'switch',
          label: 'Szybki scroll w górę (mobile)',
          rbh: 0,
          value: true,
        },
        {
          key: 'repeat',
          type: 'switch',
          label: 'Tryb demo: pokazuj za każdym razem',
          rbh: 0,
          value: false,
        },
        { key: 'wishlist', type: 'switch', label: 'Dodaj do ulubionych', rbh: 0, value: true },
        {
          key: 'discount',
          type: 'number',
          label: 'Rabat okazji (%)',
          value: state.discount,
          min: 5,
          max: 90,
        },
        {
          key: 'heading',
          type: 'text',
          label: 'Nagłówek',
          maxlength: 24,
          value: heading.textContent,
        },
      ],
      onChange: (key, value) => {
        const TRIGGERS = { triggerMouse: 'mouse', triggerLinks: 'links', triggerScroll: 'scroll' };
        if (key in TRIGGERS) {
          state.triggers[TRIGGERS[key]] = !!value;
          triggerRow(TRIGGERS[key]).classList.toggle('is-off', !value);
        }
        if (key === 'repeat') state.repeat = !!value;
        if (key === 'wishlist') popupEl.classList.toggle('has-wish', !!value);
        if (key === 'discount') {
          const n = Math.round(Number(value));
          if (!Number.isFinite(n)) return;
          state.discount = Math.min(90, Math.max(5, n));
          cards().forEach((card) => fillCard(card, byId.get(card.dataset.productId)));
        }
        if (key === 'heading')
          heading.textContent = String(value ?? '').trim() || params.heading || '';
        renderStatus();
      },
    });
  } else {
    console.warn(
      '[popup-exit-intent] ROI.options is missing: the "Opcje" window needs core/preview-bridge.js in the build',
    );
  }

  renderStatus();
})();
