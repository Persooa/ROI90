/* =====================================================================
   widgets/deal-of-the-week/widget.js – "Deal of the week" (product of the day) widget
   Data: window.ROI_PRODUCTS (normalized by build.js; `pick` IDs first), window.ROI_CONFIG.
   One offer per Swiper slide; arrows and dashes appear only with more than one offer.
   Demo options (stock, countdown, texts, Social Proof) live in the "Opcje" window of the preview (ROI.options).
   Social Proof (stars + "4,5 (18)") comes from core/social-proof.js; products without valid
   rating/reviewCount show nothing.
   Requires core/tracker.js (inserted by the build earlier) and Swiper (loaded by widget.html).
   ===================================================================== */
(() => {
  'use strict';

  const {track, tracker} = window.ROI;
  const cfg = window.ROI_CONFIG;
  const products = window.ROI_PRODUCTS;
  const texts = cfg.texts;

  // --- Helpers ---
  const t = (key, vars = {}) => (texts[key] ?? '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

  // "1 299,00 zł" – the number is formatted by hand (Intl for pl-PL does not group 4-digit numbers)
  const formatPrice = (value, currency = 'PLN') => {
    if (!Number.isFinite(value)) return '';
    const [int, dec] = value.toFixed(2).split('.');
    return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${dec} ${currency === 'PLN' ? 'zł' : currency}`;
  };

  // Polish plural: 1 sztuka, 2–4 sztuki, 5+ sztuk
  const plural = (n, [one, few, many]) =>
    n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)) ? few : many;

  const pad = (n) => String(n).padStart(2, '0');
  // "YYYY-MM-DDTHH:mm" in local time (the format of <input type="datetime-local">)
  const toLocalInput = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  // Default end: Sunday 23:59 of the current week ("deal of the week")
  const endOfWeek = () => {
    const d = new Date();
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    d.setHours(23, 59, 0, 0);
    return d.getTime();
  };

  const toastEl = document.getElementById('roi-toast');
  let toastTimer;
  const toast = (message) => {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2600);
  };

  const badgeKey = (raw) => String(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
  const badgeText = (key) => t(`badge${key.charAt(0).toUpperCase()}${key.slice(1)}`);

  // --- Demo state (changed by the options window) ---
  const root = document.querySelector('[data-widget="deal-of-the-week"]');
  const state = {
    stock: true,
    stockCount: 8,
    timer: false,
    socialProof: false,
    end: toLocalInput(endOfWeek()),
    cta: t('cta'),
    title: (root.querySelector('[data-deal-title]').textContent || '').trim()
  };

  let endMs = 0, span = 0, tick = null;

  const timerText = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const d = Math.floor(s / 86400);
    const hms = `${pad(Math.floor(s % 86400 / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`;
    return d > 0 ? `${d} ${t('dayShort')} ${hms}` : hms;
  };

  const renderTimer = () => {
    let left = endMs - Date.now();
    if (left <= 0 && span > 0) {
      endMs = Date.now() + span;
      left = span;
    }   // demo: start over with the same length
    const text = timerText(left);
    root.querySelectorAll('[data-slot="timerValue"]').forEach((el) => {
      el.textContent = text;
    });
  };

  const startTimer = () => {
    const parsed = Date.parse(state.end || '');   // no time zone in the string = local time
    endMs = Number.isNaN(parsed) ? 0 : parsed;
    span = Math.max(0, endMs - Date.now());
    clearInterval(tick);
    renderTimer();
    if (state.timer) tick = setInterval(renderTimer, 1000);
  };

  // Applies the state to every card
  const applyState = () => {
    root.classList.toggle('has-proof', state.socialProof); // option "Social Proof" (off at start)
    root.querySelector('[data-deal-title]').textContent = state.title;
    root.querySelectorAll('.w-dcard').forEach((card) => {
      const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
      slot('cta').textContent = state.cta;
      const count = Math.max(0, Math.floor(state.stockCount) || 0);
      slot('stockLabel').textContent = t('stockLabel');
      slot('stockValue').textContent = `${count} ${plural(count, texts.stockUnits)}`;
      slot('stock').hidden = !state.stock;
      slot('timerLabel').textContent = t('timerLabel');
      slot('timer').hidden = !state.timer;
    });
    startTimer();
  };

  // --- Card render ---
  const template = document.getElementById('w-deal-card');

  const renderCard = (p, index) => {
    const card = template.content.firstElementChild.cloneNode(true);
    const slot = (name) => card.querySelector(`[data-slot="${name}"]`);
    const media = card.querySelector('.w-dcard__media');
    const hasDiscount = p.oldPrice != null;   // build sets oldPrice only when there is a discount

    card.dataset.productId = p.id;
    card.dataset.position = index + 1;
    slot('link').href = p.url;

    const img = slot('image');
    img.alt = p.name;
    img.addEventListener('error', () => media.classList.add('is-broken'));
    if (p.image) img.src = p.image;
    else media.classList.add('is-broken');

    // Ribbons: the discount first, then the product badges (the discount already says "sale")
    const ribbons = slot('ribbons');
    const addRibbon = (key, text) => {
      const ribbon = document.createElement('span');
      ribbon.className = `w-dcard__ribbon w-dcard__ribbon--${key}`;
      ribbon.textContent = text;
      ribbons.append(ribbon);
    };
    if (hasDiscount && p.discountPct > 0) addRibbon('sale', `−${p.discountPct}%`);
    for (const key of (p.badges || []).map(badgeKey)) {
      if (key === 'sale') continue;
      const text = badgeText(key);
      if (text) addRibbon(key, text);
    }
    ribbons.hidden = !ribbons.children.length;

    slot('name').textContent = p.name;
    slot('name').title = p.name;

    // Social Proof: null when the product has no (valid) rating or too few reviews → the slot stays hidden
    const proof = window.ROI.socialProof?.render(p, { texts });
    if (proof) {
      slot('proof').append(proof);
      slot('proof').hidden = false;
    }

    const price = formatPrice(p.price, p.currency);
    slot('price').textContent = price;
    slot('price').setAttribute('aria-label', `${t('pricePrefix')} ${price}`);
    slot('price').classList.toggle('is-sale', hasDiscount);

    if (hasDiscount) {
      slot('labelSuggested').textContent = t('labelSuggested');
      slot('suggested').textContent = formatPrice(p.oldPrice, p.currency);
      if (p.discountPct > 0) {
        slot('suggestedPct').textContent = `−${p.discountPct}%`;
        slot('suggestedPct').hidden = false;
      }
      slot('rowSuggested').hidden = false;
    }
    if (p.lowestPrice != null) {   // 30-day lowest price (Omnibus): only when the data has it
      slot('labelLowest').textContent = t('labelLowest');
      slot('lowest').textContent = formatPrice(p.lowestPrice, p.currency);
      if (p.lowestPct > 0) {
        slot('lowestPct').textContent = `−${p.lowestPct}%`;
        slot('lowestPct').hidden = false;
      }
      slot('rowLowest').hidden = false;
    }

    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.append(card);
    return slide;
  };

  // --- Init ---
  tracker.setContext({
    vertical: cfg.vertical,
    placement: cfg.placement,
    widget_type: cfg.widgetType
  });
  track('page_open', {page_url: window.location.href.split('#')[0]});

  if (!products.length) {
    root.hidden = true;   // no data = no frame
    return;
  }

  const swiperEl = root.querySelector('[data-sw]');
  swiperEl.querySelector('.swiper-wrapper').append(...products.map(renderCard));
  applyState();

  // What moved the carousel: a user action sets `source` just before Swiper reacts (same task for clicks and keys,
  // until touchEnd for swipes); anything else is autoplay-like and counted as a swipe.
  const EVENT_BY_SOURCE = {
    next: 'carousel_next',
    prev: 'carousel_prev',
    swipe: 'carousel_swipe',
    dot: 'carousel_dot',
    keyboard: 'carousel_keyboard'
  };
  let source = null;
  const mark = (name) => {
    source = name;
    setTimeout(() => {
      source = null;
    }, 0);
  };

  const prevEl = root.querySelector('[data-sw-prev]');
  const nextEl = root.querySelector('[data-sw-next]');
  const dotsEl = root.querySelector('[data-sw-dots]');
  prevEl.addEventListener('click', () => mark('prev'));   // registered before Swiper's own handlers, so they run first
  nextEl.addEventListener('click', () => mark('next'));
  dotsEl.addEventListener('click', () => mark('dot'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') mark('keyboard');
  });

  const swiper = new window.Swiper(swiperEl, {
    slidesPerView: 1,
    spaceBetween: 16,
    grabCursor: true,
    watchOverflow: true,   // a single offer = arrows and dashes hide (.swiper-*-lock)
    keyboard: {enabled: true, onlyInViewport: true},
    navigation: {prevEl, nextEl},
    pagination: {el: dotsEl, clickable: true},
    a11y: {
      prevSlideMessage: t('prev'),
      nextSlideMessage: t('next'),
      paginationBulletMessage: t('dot', {i: '{{index}}', n: products.length}),
      slideLabelMessage: '{{index}} / {{slidesLength}}',
      containerRoleDescriptionMessage: 'karuzela',
      itemRoleDescriptionMessage: 'slajd'
    },
    on: {
      touchStart: () => {
        source = 'swipe';
      },
      touchEnd: () => setTimeout(() => {
        source = null;
      }, 0),
      slideChange: (s) => {
        track(EVENT_BY_SOURCE[source || 'swipe'], {
          product_id: products[s.activeIndex].id,
          position: s.activeIndex + 1
        });
      }
    }
  });

  // Clicks (the demo has no navigation; Swiper itself ignores clicks that end a drag)
  swiperEl.addEventListener('click', (e) => {
    const card = e.target.closest('.w-dcard');
    if (!card) return;
    const position = Number(card.dataset.position);
    const p = products[position - 1];
    if (e.target.closest('[data-slot="cta"]')) {
      toast(t('ctaToast'));
      track('deal.cta_click', {product_id: p.id, position, label: state.cta});
    } else if (e.target.closest('[data-slot="link"]')) {
      e.preventDefault();
      toast(t('productToast'));
      track('product_click', {product_id: p.id, position, product_url: p.url});
    }
  });

  // widget_view – once, when at least 50% of the widget is visible
  tracker.observeOnce(root, () => {
    const index = swiper.activeIndex;
    track('widget_view', {
      product_id: products[index].id,
      position: index + 1,
      items: products.length
    });
  });

  // --- Demo options (preview "Opcje" window) ---
  const registerOptions = () => {
    if (!window.ROI || !ROI.options) {
      console.warn('[deal] ROI.options is missing: the "Opcje" window needs core/preview-bridge.js in the build');
      return;
    }
    ROI.options.register({
      id: 'deal-of-the-week',
      title: 'Oferta tygodnia',
      base: {label: 'Standard', rbh: 0},
      fields: [
        {key: 'stock', type: 'switch', label: 'Pozostało sztuk', rbh: 0, value: state.stock},
        {
          key: 'stockCount',
          type: 'number',
          label: 'Liczba sztuk',
          min: 0,
          max: 99,
          value: state.stockCount
        },
        {key: 'timer', type: 'switch', label: 'Odliczanie', rbh: 0, value: state.timer},
        {key: 'socialProof', type: 'switch', label: 'Social Proof', rbh: 0, value: state.socialProof},
        {key: 'end', type: 'datetime', label: 'Koniec oferty', value: state.end},
        {key: 'cta', type: 'text', label: 'Tekst przycisku', maxlength: 30, value: state.cta},
        {key: 'title', type: 'text', label: 'Tytuł', maxlength: 40, value: state.title}
      ],
      onChange: (key, value) => {
        state[key] = value;
        applyState();
      }
    });
  };
  registerOptions();
})();
