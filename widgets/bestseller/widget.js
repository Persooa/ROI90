/* =====================================================================
   widgets/bestseller/widget.js – "Bestsellery" (category tabs, Swiper, basket controls)
   Data: window.ROI_PRODUCTS (normalized by build.js – the build entry's `pick`, already in
   bestseller order), window.ROI_CONFIG. Tabs live here, not in the build:
   - order: exactly the build's `pick` order, no sorting here (these are bestsellers, not "top rated";
     rating and reviewCount are shown, never used for ranking).
   - tabs: "Wszystkie" + texts.tabs [{ key: categoryL1, label, categories: [categoryL2…] }]
     (normalized products carry only `category` = categoryL2), texts.perTab products each.
   Switching a tab renders a fresh panel and a new Swiper (the old one is destroyed), which starts
   on the first card without reporting a carousel event.
   Same card frame as widgets/cart-reco (a copy – there's no shared card mechanism).
   Requires core/tracker.js and core/cart.js (the build inserts them earlier) and Swiper (bundle loaded by widget.html).
   Basket controls read and change the shared demo basket (ROI.cart); cart tracking
   (product.addToCart, product.removeFromCart, cart.status) is sent by core/cart.js.
   Demo options (ROI.options, the "Opcje" window): Standard (base, products only) plus the
   switches "Dodaj do koszyka", "Dodaj do ulubionych", "Badge/Emblemat" and "Social Proof", all off at start.
   Social Proof (stars + "4,5 (18)") comes from core/social-proof.js; products without valid
   rating/reviewCount show nothing.
   The script sits at the end of <body>, so the DOM is already ready.
   ===================================================================== */
(() => {
  'use strict';

  const { track, tracker, cart, options } = window.ROI;
  const cfg = window.ROI_CONFIG;
  const products = window.ROI_PRODUCTS;
  const texts = cfg.texts;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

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

  // --- Tabs (products keep the order of `pick`) ---
  const PER_TAB = Math.max(1, Number(texts.perTab) || 8);

  const tabs = [
    { key: 'all', label: t('tabAll'), items: products.slice(0, PER_TAB) },
    ...(Array.isArray(texts.tabs) ? texts.tabs : []).map((tab) => {
      const categories = new Set(tab.categories || [tab.key]);
      return {
        key: tab.key, // raw categoryL1 – sent as `tab` in the events
        label: tab.label || tab.key,
        items: products.filter((p) => categories.has(p.category)).slice(0, PER_TAB)
      };
    })
  ].filter((tab) => tab.items.length);

  // Stands in for the correlationId a recommendation response would return – one per page view
  const correlationId = window.crypto?.randomUUID?.()
    ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;

  const ADDED_MS = 1500; // how long "Dodano ✓" stays before the stepper
  const flashing = new Map(); // productId -> timer of the "Dodano ✓" phase
  const wishlist = new Set(); // product ids; kept here because a tab change renders the cards again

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

  // index = position in the tab (0-based)
  const renderCard = (p, index) => {
    const card = template.content.firstElementChild.cloneNode(true);
    const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
    const media = slot('media');
    const hasDiscount = p.oldPrice != null; // build sets oldPrice only when there is a discount

    card.dataset.productId = p.id;
    card.dataset.position = index + 1;
    slot('link').href = p.url;

    // Image: missing or failed to load → empty placeholder
    const img = slot('image');
    img.alt = p.name;
    img.addEventListener('error', () => media.classList.add('is-broken'));
    if (p.image) img.src = p.image;
    else media.classList.add('is-broken');

    // Ribbons: one per badge, stacked; badges without a text in widget.json are skipped
    const ribbons = slot('badges');
    for (const key of (p.badges || []).map(badgeKey)) {
      const text = badgeText(key);
      if (!text) continue;
      const ribbon = document.createElement('span');
      ribbon.className = `w-card__ribbon w-card__ribbon--${key}`;
      ribbon.textContent = text;
      ribbons.append(ribbon);
    }
    ribbons.hidden = !ribbons.children.length;

    if (p.category) {
      slot('category').textContent = p.category;
      slot('category').hidden = false;
    }

    const name = slot('name');
    name.textContent = p.name;
    name.title = p.name;

    // Social Proof: null when the product has no (valid) rating or too few reviews → the slot stays hidden
    const proof = window.ROI.socialProof?.render(p, { texts });
    if (proof) {
      slot('proof').append(proof);
      slot('proof').hidden = false;
    }

    const price = formatPrice(p.price, p.currency);
    const priceEl = slot('price');
    priceEl.textContent = price;
    priceEl.setAttribute('aria-label', `${t('pricePrefix')} ${price}`);
    priceEl.classList.toggle('is-sale', hasDiscount);

    // "Cena sugerowana": only on promotion – struck regular price + %
    if (hasDiscount) {
      slot('labelSuggested').textContent = t('labelSuggested');
      const s = document.createElement('s');
      s.textContent = formatPrice(p.oldPrice, p.currency);
      slot('suggested').append(s);
      if (p.discountPct > 0) {
        slot('suggestedPct').textContent = `−${p.discountPct}%`;
        slot('suggestedPct').hidden = false;
      }
      slot('rowSuggested').hidden = false;
    }

    // "Najniższa cena" (30 days, Omnibus): only when the data has it
    if (p.lowestPrice != null) {
      slot('labelLowest').textContent = t('labelLowest');
      slot('lowest').textContent = formatPrice(p.lowestPrice, p.currency);
      if (p.lowestPct > 0) {
        slot('lowestPct').textContent = `−${p.lowestPct}%`;
        slot('lowestPct').hidden = false;
      }
      slot('rowLowest').hidden = false;
    }

    fillWish(slot('wish'), p, wishlist.has(p.id));
    fillCart(card, p, cart.qty(p.id), flashing.has(p.id));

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

  if (!tabs.length) {
    root.hidden = true; // no data = no frame
    return;
  }

  const tabsEl = root.querySelector('[data-tabs]');
  const panelsEl = root.querySelector('[data-panels]');
  const panelTemplate = root.querySelector('[data-panel-template]');
  const panelId = `${root.id}-panel`;
  const tabId = (i) => `${root.id}-tab-${i}`;
  tabsEl.setAttribute('aria-label', t('tabsLabel'));
  tabsEl.hidden = tabs.length < 2;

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
  // until touchEnd for swipes); anything else is autoplay. The keyboard listener is registered once, before any
  // Swiper creates its own, so it runs first.
  let source = null;
  const mark = (name) => { source = name; setTimeout(() => { source = null; }, 0); };
  document.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') mark('keyboard'); });

  const buttons = tabs.map((tab, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'w-tab';
    btn.id = tabId(i);
    btn.textContent = tab.label;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', panelId);
    btn.setAttribute('aria-selected', String(i === 0));
    btn.tabIndex = i === 0 ? 0 : -1;
    tabsEl.append(btn);
    return btn;
  });

  /**
   * Panel of tab `i`: a fresh clone of the panel template with its cards and a new Swiper
   * (it starts on the first card and reports nothing). The old panel is removed together with
   * its Swiper, which is destroyed first (document key handler, autoplay timer, observers).
   */
  let active = 0;
  let current = null; // { tab, swiper }
  const renderPanel = (i) => {
    const tab = tabs[i];
    const panel = panelTemplate.content.firstElementChild.cloneNode(true);
    panel.id = panelId;
    panel.dataset.tab = tab.key;
    panel.setAttribute('aria-labelledby', tabId(i));
    const swiperEl = panel.querySelector('[data-sw]');
    swiperEl.querySelector('.swiper-wrapper').append(...tab.items.map(renderCard));

    if (current) current.swiper.destroy(true, false);
    panelsEl.replaceChildren(panel); // Swiper needs the panel in the DOM to measure it

    const prevEl = panel.querySelector('[data-sw-prev]');
    const nextEl = panel.querySelector('[data-sw-next]');
    const dotsEl = panel.querySelector('[data-sw-dots]');
    // Registered before Swiper creates its own handlers, so they run first
    prevEl.addEventListener('click', () => mark('prev'));
    nextEl.addEventListener('click', () => mark('next'));
    dotsEl.addEventListener('click', () => mark('dot'));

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
        containerMessage: t('carouselLabel', { tab: tab.label }),
        prevSlideMessage: t('prev'),
        nextSlideMessage: t('next'),
        paginationBulletMessage: t('dot', { i: '{{index}}', n: tab.items.length }),
        slideLabelMessage: '{{index}} / {{slidesLength}}',
        containerRoleDescriptionMessage: 'karuzela',
        itemRoleDescriptionMessage: 'slajd'
      },
      on: {
        touchStart: () => { source = 'swipe'; },
        touchEnd: () => setTimeout(() => { source = null; }, 0),
        slideChange: (s) => {
          const name = source || (cfg.autoplay ? 'autoplay' : 'swipe');
          track(EVENT_BY_SOURCE[name], { product_id: tab.items[s.activeIndex].id, position: s.activeIndex + 1, tab: tab.key });
        }
      }
    });
    current = { tab, swiper };
  };

  // --- Tabs ---
  // Keep the active tab visible in the horizontally scrolled list (mobile)
  const revealTab = (btn) => {
    const b = btn.getBoundingClientRect();
    const c = tabsEl.getBoundingClientRect();
    const behavior = reducedMotion.matches ? 'auto' : 'smooth';
    if (b.left < c.left) tabsEl.scrollBy({ left: b.left - c.left - 8, behavior });
    else if (b.right > c.right) tabsEl.scrollBy({ left: b.right - c.right + 8, behavior });
  };

  const selectTab = (i, focus) => {
    if (focus) buttons[i].focus();
    revealTab(buttons[i]);
    if (i === active) return;
    buttons.forEach((btn, j) => {
      btn.setAttribute('aria-selected', String(j === i));
      btn.tabIndex = j === i ? 0 : -1;
    });
    active = i;
    renderPanel(i);
    track('bestseller.tabChange', { tab: tabs[i].key, campaignId: cfg.campaignId });
  };

  tabsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[role="tab"]');
    if (btn) selectTab(buttons.indexOf(btn), false);
  });

  // Keyboard: ←/→ (wrapping), Home/End; automatic activation
  tabsEl.addEventListener('keydown', (e) => {
    const last = buttons.length - 1;
    const target = {
      ArrowRight: active === last ? 0 : active + 1,
      ArrowLeft: active === 0 ? last : active - 1,
      Home: 0,
      End: last
    }[e.key];
    if (target == null) return;
    e.preventDefault();
    e.stopPropagation(); // the arrows switch tabs only – not the carousel (Swiper listens on the document)
    selectTab(target, true);
  });

  renderPanel(0);

  // --- Basket controls and product click ---
  const byId = new Map(products.map((p) => [p.id, p]));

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
    const card = panelsEl.querySelector(`.w-card[data-product-id="${CSS.escape(id)}"]`); // only the active tab is rendered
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

  // Click delegation on the panel container (survives panel swaps). Swiper itself ignores
  // clicks that end a drag.
  panelsEl.addEventListener('click', (e) => {
    const card = e.target.closest('.w-card');
    if (!card) return;
    const id = card.dataset.productId;
    const position = Number(card.dataset.position); // position in the active tab
    const p = byId.get(id);
    const tabKey = current.tab.key;

    if (e.target.closest('[data-slot="wish"]')) {
      e.preventDefault();
      const on = !wishlist.has(id);
      if (on) wishlist.add(id);
      else wishlist.delete(id);
      fillWish(e.target.closest('[data-slot="wish"]'), p, on);
      toast(t(on ? 'wishAdded' : 'wishRemoved'));
      track('wishlist_click', { product_id: id, position, tab: tabKey, state: on ? 'added' : 'removed' });
      return;
    }

    // extra product.addToCart fields for adds from the recommendation frame
    const meta = {
      source: 'recommendation',
      track: { source: 'recommendation', campaignId: cfg.campaignId, correlationId, position, tab: tabKey }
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
      track('product_click', { product_id: id, position, tab: tabKey, product_url: p.url });
    }
  });

  // --- Demo options: described here, shown by preview.html (nothing is shown on a standalone page) ---
  // Standard (base) = products only. All switches start off, so CSS hides the basket controls,
  // the heart, the badges and the ratings until onChange adds has-cart / has-wish / has-badges / has-proof.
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
        { key: 'socialProof', type: 'switch', label: 'Social Proof', rbh: 0, value: false }
      ],
      onChange: (key, value) => {
        if (key === 'addToCart') root.classList.toggle('has-cart', value);
        if (key === 'wishlist') root.classList.toggle('has-wish', value);
        if (key === 'badges') root.classList.toggle('has-badges', value);
        if (key === 'socialProof') root.classList.toggle('has-proof', value);
      }
    });
  } else {
    console.warn('[bestseller] ROI.options is missing: the "Opcje" window needs core/preview-bridge.js in the build');
  }

  // widget_view – once, when at least 50% of the widget is visible
  tracker.observeOnce(root, () => {
    const index = current.swiper.activeIndex;
    track('widget_view', {
      product_id: current.tab.items[index].id,
      position: index + 1,
      items: current.tab.items.length,
      tab: current.tab.key
    });
  });
})();
