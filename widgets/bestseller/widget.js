/* =====================================================================
   widgets/bestseller/widget.js – "Bestsellery" (Swiper, basket controls)
   Data: window.ROI_PRODUCTS (normalized by build.js – the build entry's `pick`, already in
   bestseller order), window.ROI_CONFIG. The ranking lives here, not in the build:
   badge "bestseller" first, then reviewCount desc, then rating desc, then the incoming order
   (stable sort). normalizeProduct() passes only `badges`, so in practice it is: bestsellers
   first, in `pick` order.
   Same card frame as widgets/cart-reco (a copy – there's no shared card mechanism).
   Requires core/tracker.js and core/cart.js (the build inserts them earlier) and Swiper (bundle loaded by widget.html).
   Basket controls read and change the shared demo basket (ROI.cart); cart tracking
   (product.addToCart, product.removeFromCart, cart.status) is sent by core/cart.js.
   Demo options (ROI.options, the "Opcje" window): Standard (base, products only) plus the
   switches "Dodaj do koszyka", "Dodaj do ulubionych", "Badge/Emblemat" and "Kolory", all off at start.
   Colors: the build gives each product `variants` (same groupId, `colorVariants` in widget.json);
   a dot turns the card into that variant (data-product-id), data-base-id keeps the recommended one.
   The script sits at the end of <body>, so the DOM is already ready.
   ===================================================================== */
(() => {
  'use strict';

  const { track, tracker, cart, options } = window.ROI;
  const cfg = window.ROI_CONFIG;
  const products = window.ROI_PRODUCTS;
  const texts = cfg.texts;

  // --- Helpers ---
  // Text from widget.json with {variables} substituted
  const t = (key, vars = {}) => (texts[key] ?? '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

  /**
   * Price format "1 299,00 zł". Intl for pl-PL doesn't group
   * 4-digit numbers, so the number is formatted by hand.
   */
  const formatPrice = (value, currency = 'PLN') => {
    if (!Number.isFinite(value)) return '';
    const [int, dec] = value.toFixed(2).split('.');
    const amount = `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${dec}`; // non-breaking space
    return `${amount} ${currency === 'PLN' ? 'zł' : currency}`;
  };

  // Toast element comes from core/page-shell.html
  const toastEl = document.getElementById('roi-toast');
  let toastTimer;
  const toast = (message) => {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2600);
  };

  // Badge key from data ("new", "Bestseller"…) → "bestseller"; text key "badgeBestseller".
  // widget.json has no badgeBestseller text: in a bestseller frame that ribbon says nothing new.
  const badgeKey = (raw) => String(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
  const badgeText = (key) => t(`badge${key.charAt(0).toUpperCase()}${key.slice(1)}`);

  // --- Ranking ---
  const isBestseller = (p) => (p.badges || []).some((b) => badgeKey(b) === 'bestseller');
  const score = (p, key) => Number(p[key]) || 0; // fields the data may not pass → 0, order kept
  const items = [...products].sort((a, b) => isBestseller(b) - isBestseller(a)
    || score(b, 'reviewCount') - score(a, 'reviewCount')
    || score(b, 'rating') - score(a, 'rating'));

  // Stands in for the correlationId a recommendation response would return – one per page view
  const correlationId = window.crypto?.randomUUID?.()
    ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;

  const ADDED_MS = 1500; // how long "Dodano ✓" stays before the stepper
  const flashing = new Map(); // productId -> timer of the "Dodano ✓" phase
  const wishlist = new Set(); // product ids

  /**
   * Basket controls of one card, from the basket state:
   * qty 0 → "Dodaj do koszyka"; just added → "Dodano ✓"; otherwise the stepper [ − qty + ].
   */
  const fillCart = (card, p, qty, isFlash) => {
    const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
    const add = slot('cartAdd');
    const stepper = slot('stepper');
    const showAdd = qty === 0 || isFlash;
    const vars = { name: p.name, qty };

    add.hidden = !showAdd;
    add.classList.toggle('is-added', isFlash);
    add.setAttribute('aria-label', t(isFlash ? 'cartAddedLabel' : 'cartAddLabel', vars));
    if (isFlash) add.setAttribute('aria-disabled', 'true');
    else add.removeAttribute('aria-disabled');
    slot('cartAddText').textContent = t(isFlash ? 'cartAdded' : 'cartAdd');

    stepper.hidden = showAdd;
    stepper.classList.toggle('is-single', qty === 1);
    stepper.setAttribute('aria-label', t('cartQty', vars));
    slot('qty').textContent = qty;
    slot('dec').setAttribute('aria-label', t(qty === 1 ? 'cartRemove' : 'cartDec', vars));
    slot('inc').setAttribute('aria-label', t('cartInc', vars));
    slot('inc').disabled = qty >= cart.max;
  };

  const fillWish = (btn, p, on) => {
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', t(on ? 'wishRemove' : 'wishAdd', { name: p.name }));
  };

  // --- Card render ---
  const template = document.getElementById('w-product-card');
  const MAX_SWATCHES = 4; // more variants → "+N" after the last dot

  /**
   * Everything on the card that depends on the shown product. Called on render and again when
   * a color dot switches the card to another variant (its own id, image, price, badges, basket).
   */
  const fillProduct = (card, p) => {
    const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
    const media = slot('media');
    const hasDiscount = p.oldPrice != null; // build sets oldPrice only when there is a discount

    card.dataset.productId = p.id;
    slot('link').href = p.url;

    // Image: missing or failed to load → empty placeholder
    const img = slot('image');
    img.alt = p.name;
    media.classList.remove('is-broken');
    if (p.image) img.src = p.image;
    else { img.removeAttribute('src'); media.classList.add('is-broken'); }

    // Ribbons: one per badge, stacked; badges without a text in widget.json are skipped
    const ribbons = slot('badges');
    ribbons.replaceChildren();
    for (const key of (p.badges || []).map(badgeKey)) {
      const text = badgeText(key);
      if (!text) continue;
      const ribbon = document.createElement('span');
      ribbon.className = `w-card__ribbon w-card__ribbon--${key}`;
      ribbon.textContent = text;
      ribbons.append(ribbon);
    }
    ribbons.hidden = !ribbons.children.length;

    slot('category').textContent = p.category || '';
    slot('category').hidden = !p.category;

    const name = slot('name');
    name.textContent = p.name;
    name.title = p.name;

    const price = formatPrice(p.price, p.currency);
    const priceEl = slot('price');
    priceEl.textContent = price;
    priceEl.setAttribute('aria-label', `${t('pricePrefix')} ${price}`);
    priceEl.classList.toggle('is-sale', hasDiscount);

    // "Cena sugerowana": only on promotion – struck regular price + %
    slot('suggested').replaceChildren();
    slot('suggestedPct').hidden = true;
    slot('rowSuggested').hidden = !hasDiscount;
    if (hasDiscount) {
      slot('labelSuggested').textContent = t('labelSuggested');
      const s = document.createElement('s');
      s.textContent = formatPrice(p.oldPrice, p.currency);
      slot('suggested').append(s);
      if (p.discountPct > 0) {
        slot('suggestedPct').textContent = `−${p.discountPct}%`;
        slot('suggestedPct').hidden = false;
      }
    }

    // "Najniższa cena" (30 days, Omnibus): only when the data has it
    slot('lowestPct').hidden = true;
    slot('rowLowest').hidden = p.lowestPrice == null;
    if (p.lowestPrice != null) {
      slot('labelLowest').textContent = t('labelLowest');
      slot('lowest').textContent = formatPrice(p.lowestPrice, p.currency);
      if (p.lowestPct > 0) {
        slot('lowestPct').textContent = `−${p.lowestPct}%`;
        slot('lowestPct').hidden = false;
      }
    }

    for (const btn of card.querySelectorAll('[data-slot="swatch"]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.variantId === p.id));
    }
    fillWish(slot('wish'), p, wishlist.has(p.id));
    fillCart(card, p, cart.qty(p.id), flashing.has(p.id));
  };

  // Color dots, once per card: one button per variant (build: `variants`, itself included)
  const renderSwatches = (card, p) => {
    const box = card.querySelector('[data-slot="swatches"]');
    const variants = p.variants || [];
    if (variants.length < 2) return; // one color = no dots
    box.setAttribute('aria-label', t('colorsGroup'));
    for (const v of variants.slice(0, MAX_SWATCHES)) {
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
    if (variants.length > MAX_SWATCHES) {
      const more = document.createElement('span');
      more.className = 'w-card__swatch-more';
      more.textContent = t('colorsMore', { n: variants.length - MAX_SWATCHES });
      box.append(more);
    }
    box.hidden = false;
  };

  // index = position in the carousel (0-based)
  const renderCard = (p, index) => {
    const card = template.content.firstElementChild.cloneNode(true);
    const media = card.querySelector('[data-slot="media"]');

    card.dataset.baseId = p.id; // the recommended product; data-product-id = the variant shown
    card.dataset.position = index + 1;
    card.querySelector('[data-slot="image"]').addEventListener('error', () => media.classList.add('is-broken'));
    renderSwatches(card, p);
    fillProduct(card, p);

    // Swiper's a11y module adds role, roledescription and the "n / total" label to each slide
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.append(card);
    return slide;
  };

  // --- Init ---
  const root = document.querySelector('[data-widget="bestseller"]');

  tracker.setContext({
    vertical: cfg.vertical,
    placement: cfg.placement,
    widget_type: cfg.widgetType
  });
  track('page_open', { page_url: window.location.href.split('#')[0] });

  if (!items.length) {
    root.hidden = true; // no data = no frame
    return;
  }

  const swiperEl = root.querySelector('[data-sw]');

  const EVENT_BY_SOURCE = {
    next: 'carousel_next',
    prev: 'carousel_prev',
    swipe: 'carousel_swipe',
    dot: 'carousel_dot',
    keyboard: 'carousel_keyboard',
    autoplay: 'carousel_autoplay'
  };

  // Cards per view by viewport width (Swiper breakpoints). Fractions show a peek of the next card.
  const BREAKPOINTS = {
    0: { slidesPerView: 1.4, spaceBetween: 12 },
    480: { slidesPerView: 2.2, spaceBetween: 12 },
    768: { slidesPerView: 3, spaceBetween: 16 },
    1024: { slidesPerView: 4, spaceBetween: 16 },
    1200: { slidesPerView: 5, spaceBetween: 16 }
  };

  // What moved the carousel: the user action sets `source` just before Swiper reacts (same task for clicks and keys,
  // until touchEnd for swipes); anything else is autoplay. These listeners are registered before Swiper creates
  // its own, so they run first.
  let source = null;
  const mark = (name) => { source = name; setTimeout(() => { source = null; }, 0); };
  document.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') mark('keyboard'); });

  const prevEl = root.querySelector('[data-sw-prev]');
  const nextEl = root.querySelector('[data-sw-next]');
  const dotsEl = root.querySelector('[data-sw-dots]');
  prevEl.addEventListener('click', () => mark('prev'));
  nextEl.addEventListener('click', () => mark('next'));
  dotsEl.addEventListener('click', () => mark('dot'));

  swiperEl.querySelector('.swiper-wrapper').append(...items.map(renderCard));

  // Starts on the first card and reports nothing
  const swiper = new window.Swiper(swiperEl, {
    breakpoints: BREAKPOINTS,
    slidesPerGroup: cfg.step === 'card' ? 1 : undefined,
    slidesPerGroupAuto: cfg.step !== 'card',      // any other step = a whole page per move
    rewind: true,                                 // after the last card the arrow goes back to the first
    grabCursor: true,
    watchOverflow: true,                          // everything fits = arrows and dashes hide (.swiper-*-lock)
    keyboard: { enabled: true, onlyInViewport: true },
    navigation: { prevEl, nextEl },
    pagination: { el: dotsEl, clickable: true },
    autoplay: cfg.autoplay ? { delay: cfg.autoplayMs || 5000, disableOnInteraction: false, pauseOnMouseEnter: true } : false,
    a11y: {
      containerMessage: root.querySelector('.w-title').textContent,
      prevSlideMessage: t('prev'),
      nextSlideMessage: t('next'),
      paginationBulletMessage: t('dot', { i: '{{index}}', n: items.length }),
      slideLabelMessage: '{{index}} / {{slidesLength}}',
      containerRoleDescriptionMessage: 'karuzela',
      itemRoleDescriptionMessage: 'slajd'
    },
    on: {
      touchStart: () => { source = 'swipe'; },
      touchEnd: () => setTimeout(() => { source = null; }, 0),
      slideChange: (s) => {
        const name = source || (cfg.autoplay ? 'autoplay' : 'swipe');
        track(EVENT_BY_SOURCE[name], { product_id: items[s.activeIndex].id, position: s.activeIndex + 1 });
      }
    }
  });

  // --- Basket controls and product click ---
  // Products and their color variants: a card can show (and put in the basket) any of them
  const byId = new Map(products.flatMap((p) => [...(p.variants || []).map((v) => [v.id, v]), [p.id, p]]));

  /**
   * Sync the card with the basket. If the focused control disappears or gets disabled,
   * focus moves to its counterpart.
   */
  const syncCard = (id) => {
    const p = byId.get(id);
    if (!p) return; // not in this widget
    const qty = cart.qty(id);
    if (!qty && flashing.has(id)) { // removed during "Dodano ✓"
      clearTimeout(flashing.get(id));
      flashing.delete(id);
    }
    const focused = document.activeElement;
    const card = swiperEl.querySelector(`.w-card[data-product-id="${CSS.escape(id)}"]`);
    if (!card) return;
    fillCart(card, p, qty, flashing.has(id));

    if (!focused || !card.contains(focused)) return;
    if (!focused.closest('[hidden]') && !focused.disabled) return;
    const target = !qty ? 'cartAdd' : focused.dataset.slot === 'inc' && qty >= cart.max ? 'dec' : 'inc';
    card.querySelector(`[data-slot="${target}"]`).focus();
  };

  // Every basket change – from this widget or from the basket itself – updates the card
  cart.subscribe(({ change }) => {
    syncCard(change.productId);
    if (change.source !== 'recommendation') return; // the basket announces its own changes
    const vars = { name: cart.product(change.productId).name, qty: change.qtyAfter };
    if (change.type === 'add') toast(t('cartToast', vars));
    else if (change.qtyAfter) toast(t('cartQtyToast', vars));
    else toast(t('cartRemovedToast', vars));
  });

  // Click delegation on the .swiper element. Swiper itself ignores clicks that end a drag.
  swiperEl.addEventListener('click', (e) => {
    const card = e.target.closest('.w-card');
    if (!card) return;
    const id = card.dataset.productId;
    const position = Number(card.dataset.position);
    const p = byId.get(id);

    // Color dot: the card becomes that variant; the dot stays, so focus stays on it
    const swatch = e.target.closest('[data-slot="swatch"]');
    if (swatch) {
      const v = byId.get(swatch.dataset.variantId);
      if (!v || v.id === id) return;
      fillProduct(card, v);
      track('color_select', { product_id: v.id, base_product_id: card.dataset.baseId, position, color: v.color });
      return;
    }

    if (e.target.closest('[data-slot="wish"]')) {
      e.preventDefault();
      const on = !wishlist.has(id);
      if (on) wishlist.add(id);
      else wishlist.delete(id);
      fillWish(e.target.closest('[data-slot="wish"]'), p, on);
      toast(t(on ? 'wishAdded' : 'wishRemoved'));
      track('wishlist_click', { product_id: id, position, state: on ? 'added' : 'removed' });
      return;
    }

    // extra product.addToCart fields for adds from the recommendation frame
    const meta = {
      source: 'recommendation',
      track: { source: 'recommendation', campaignId: cfg.campaignId, correlationId, position }
    };

    if (e.target.closest('[data-slot="cartAdd"]')) {
      if (cart.qty(id) || flashing.has(id)) return; // "Dodano ✓" phase
      flashing.set(id, setTimeout(() => {
        flashing.delete(id);
        syncCard(id);
      }, ADDED_MS));
      if (!cart.add(p, meta)) {
        clearTimeout(flashing.get(id));
        flashing.delete(id);
      }
      return;
    }

    const step = e.target.closest('[data-slot="inc"], [data-slot="dec"]');
    if (step) {
      if (step.disabled) return;
      const delta = step.dataset.slot === 'inc' ? 1 : -1;
      cart.setQty(id, cart.qty(id) + delta, meta);
      return;
    }

    if (e.target.closest('[data-slot="link"]')) {
      e.preventDefault(); // demo: no navigation
      toast(t('productToast'));
      track('product_click', { product_id: id, position, product_url: p.url });
    }
  });

  // --- Demo options: described here, shown by preview.html (nothing is shown on a standalone page) ---
  // Standard (base) = products only. All switches start off, so CSS hides the basket controls,
  // the heart and the badges until onChange adds has-cart / has-wish / has-badges.
  // The basket itself (ROI.cart) is not touched, so switching back shows the current quantities.
  if (options) {
    options.register({
      id: 'bestseller',
      title: 'Bestsellery',
      base: { label: 'Standard', rbh: 0 }, // placeholder values: set RBH per option
      fields: [
        { key: 'addToCart', type: 'switch', label: 'Dodaj do koszyka', rbh: 0, value: false },
        { key: 'wishlist', type: 'switch', label: 'Dodaj do ulubionych', rbh: 0, value: false },
        { key: 'badges', type: 'switch', label: 'Badge/Emblemat', rbh: 0, value: false },
        { key: 'colors', type: 'switch', label: 'Kolory', rbh: 0, value: false }
      ],
      onChange: (key, value) => {
        if (key === 'addToCart') root.classList.toggle('has-cart', value);
        if (key === 'wishlist') root.classList.toggle('has-wish', value);
        if (key === 'badges') root.classList.toggle('has-badges', value);
        if (key === 'colors') root.classList.toggle('has-colors', value);
      }
    });
  } else {
    console.warn('[bestseller] ROI.options is missing: the "Opcje" window needs core/preview-bridge.js in the build');
  }

  // widget_view – once, when at least 50% of the widget is visible
  tracker.observeOnce(root, () => {
    const index = swiper.activeIndex;
    track('widget_view', { product_id: items[index].id, position: index + 1, items: items.length });
  });
})();
