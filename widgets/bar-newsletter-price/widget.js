/* =====================================================================
   widgets/newsletter-price-bar/widget.js
   Newsletter sign-up bar on the product page: "Kup za <price>" is the page product's price minus the newsletter discount
   (dynamic: read from the page), then the text and the "Zapisz się" button that opens the sign-up popup.
   Product price: element data-roi-product="price" (or .mk-price in the mock); params.fallbackPrice when the page has none.
   Parameters (build entry "params", defaults in widget.json): discount (%), code (shown after signing up), fallbackPrice.
   Demo options (ROI.options, the "Opcje" window of the preview): dynamic price on/off, discount, texts, code.
   Needs core/popup.js (ROI.Popup) loaded before it.
   Events (ROI.track): bar.view, bar.click, popup.view, popup.close, newsletter.subscribe
   ===================================================================== */
(function () {
  'use strict';

  var root = document.querySelector('[data-rk-nb]');
  var popEl = document.querySelector('[data-nb-popup]');
  if (!root || !popEl) return;

  // Move the popup to <body>: a transformed / overflow-hidden ancestor would trap position:fixed inside the demo frame
  document.body.appendChild(popEl);

  var $ = function (sel, ctx) {
    return (ctx || root).querySelector(sel);
  };
  var cfg = window.ROI_CONFIG || {}, params = cfg.params || {};

  function track(name, data) {
    try {
      if (window.ROI && typeof window.ROI.track === 'function') window.ROI.track(name, data || {});
      else console.log('[rk-nb]', name, data || {});
    } catch (e) { /* tracking is optional */
    }
  }

  // --- State (changed by the options window) ---
  var state = {
    price: true,
    discount: Number(params.discount) > 0 ? Number(params.discount) : 15,
    text: 'Zapisz się do newslettera i zyskaj {discount} rabatu',
    cta: 'Zapisz się',
    code: String(params.code || 'NEWS15')
  };

  var priceWrap = $('[data-nb-price]'), amountEl = $('[data-nb-amount]'),
    textEl = $('[data-nb-text]'), openBtn = $('[data-nb-open]');
  var popTitle = $('[data-nb-pop-title]', popEl), codeEl = $('[data-nb-code]', popEl),
    sentTo = $('[data-nb-sent-to]', popEl), submitBtn = $('[data-nb-submit]', popEl);
  var form = $('form', popEl), email = $('input[type="email"]', popEl),
    error = $('.rk-nb-pop__error', popEl);
  var viewForm = $('[data-view="form"]', popEl), viewDone = $('[data-view="done"]', popEl);

  // --- Page price ---
  // "1 299,00 zł" -> { value: 1299, unit: "zł" }; null when the page has no price
  function readPagePrice() {
    var el = document.querySelector('[data-roi-product="price"]') || document.querySelector('.mk-price');
    var raw = el && el.textContent ? el.textContent.trim() : '';
    var n = parseFloat(raw.replace(/\s| /g, '').replace(/[^\d,.-]/g, '').replace(',', '.'));
    if (isNaN(n)) return null;
    var unit = raw.replace(/[\d\s ,.\-]/g, '') || 'zł';
    return {value: n, unit: unit};
  }

  // 85 zł, 1 299,99 zł – no ",00" for whole amounts
  function money(value, unit) {
    var whole = Math.abs(value - Math.round(value)) < 0.005;
    var s = (whole ? Math.round(value) : value).toLocaleString('pl-PL', {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2
    });
    return s.replace(/\s/g, ' ') + ' ' + unit;
  }

  function priceAfterDiscount() {
    var page = readPagePrice() || {value: Number(params.fallbackPrice) || 199, unit: 'zł'};
    var after = Math.round(page.value * (100 - state.discount)) / 100;
    return {value: after, unit: page.unit, text: money(after, page.unit)};
  }

  // --- Render ---
  // Text with {discount} -> the percentage in bold (built from nodes, so the option text is never parsed as HTML)
  function renderText() {
    textEl.textContent = '';
    state.text.split('{discount}').forEach(function (part, i) {
      if (i > 0) {
        var b = document.createElement('b');
        b.textContent = state.discount + '%';
        textEl.appendChild(b);
      }
      textEl.appendChild(document.createTextNode(part));
    });
    textEl.hidden = !state.text;
  }

  function render() {
    priceWrap.hidden = !state.price;
    amountEl.textContent = priceAfterDiscount().text;
    renderText();
    openBtn.textContent = state.cta;
    popTitle.textContent = state.discount + '% zniżki na zakupy';
    codeEl.textContent = state.code;
  }

  // --- Popup ---
  var popup = null;
  if (window.ROI && window.ROI.Popup) {
    popup = window.ROI.Popup(popEl, {
      initialFocus: 'input[type="email"]',
      onOpen: function () {
        viewForm.hidden = false;
        viewDone.hidden = true;   // demo: always start from the form
        error.textContent = '';
        track('popup.view', {popup: 'newsletter'});
      },
      onClose: function (source) {
        track('popup.close', {popup: 'newsletter', source: source});
      }
    });
  } else {
    console.error('[rk-nb] ROI.Popup not found – load core/popup.js before the widget. The sign-up popup is disabled.');
    openBtn.disabled = true;
  }

  openBtn.addEventListener('click', function () {
    track('bar.click', {bar: 'newsletter-price', action: 'newsletter'});
    if (popup) popup.open();
  });
  $('[data-nb-policy]', popEl).addEventListener('click', function (e) {
    e.preventDefault();
  });   // demo: no navigation

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var value = email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      error.textContent = 'Podaj poprawny adres e-mail.';
      email.focus();
      return;
    }
    error.textContent = '';
    sentTo.textContent = value;
    viewForm.hidden = true;
    viewDone.hidden = false;
    var after = priceAfterDiscount();
    track('newsletter.subscribe', {
      email: value,
      source: 'price_bar+popup',
      discount: state.discount,
      price_after_discount: after.value
    });
  });

  // --- Demo options (preview "Opcje" window) ---
  function registerOptions() {
    if (!window.ROI || !window.ROI.options) {
      console.warn('[rk-nb] ROI.options is missing: the "Opcje" window needs core/preview-bridge.js in the build');
      return;
    }
    window.ROI.options.register({
      id: 'newsletter-price-bar',
      title: 'Belka zapisu na newsletter',
      base: {label: 'Standard', rbh: 0},
      fields: [
        {
          key: 'price',
          type: 'switch',
          label: 'Dynamiczna cena („Kup za…”)',
          rbh: 0,
          value: state.price
        },
        {
          key: 'discount',
          type: 'number',
          label: 'Rabat (%)',
          min: 1,
          max: 90,
          value: state.discount
        },
        {
          key: 'text',
          type: 'text',
          label: 'Tekst belki ({discount} = rabat)',
          maxlength: 90,
          value: state.text
        },
        {key: 'cta', type: 'text', label: 'Tekst przycisku', maxlength: 24, value: state.cta},
        {key: 'code', type: 'text', label: 'Kod rabatowy', maxlength: 24, value: state.code}
      ],
      onChange: function (key, value) {
        if (key === 'discount') {
          var n = Math.floor(Number(value));
          state.discount = n >= 1 && n <= 90 ? n : state.discount;
        } else state[key] = key === 'code' ? String(value).trim() : value;
        render();
      }
    });
  }

  render();
  registerOptions();
  track('bar.view', {
    bar: 'newsletter-price',
    discount: state.discount,
    price_after_discount: priceAfterDiscount().value
  });
})();
