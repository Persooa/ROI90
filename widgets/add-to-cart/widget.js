/* =====================================================================
   widgets/add-to-cart/widget.js
   The CTA button adds the product of the page to a demo cart and opens a mini cart drawer from the right.
   Product data: elements with data-roi-product="name|price|old-price|discount|image" (a demo product when missing).
   Drawer: ROI.Popup from core/popup.js (focus trap, Esc, overlay click, scroll lock); plain toggle as a fallback.
   Cross-sell (build entry "crossSell": true): the picked products (window.ROI_PRODUCTS, discounted complementary ones when the
   entry uses related "complementary" + onlySale) appear as a Swiper carousel under the cart items; "Dodaj" puts one in the cart.
   Variants (groups from ROI_CONFIG.variants: swatches for colour, chips for size…): the option "Wyświetlanie wariantów" shows them
   above the button; "Wybór wariantu przy dodaniu" makes adding require a choice (inline error when the groups are on the page,
   otherwise a picker dialog; the cross-sell "Dodaj" opens the same dialog). The cart lists the chosen variant under the name.
   Demo options: ROI.options (the "Opcje" window of the preview): cross-sell on/off, variants shown, variant required.
   Events (ROI.track, optional): add_to_cart (source: cross_sell for carousel items; variant when chosen), cart.view, cart.qty_change,
   cart.remove, cart.checkout_click, cart.cross_sell_view, variant.select, variant.required, variant.modal_open
   ===================================================================== */
(function () {
  'use strict';

  function track(name, data) {
    try {
      if (window.ROI && typeof window.ROI.track === 'function') window.ROI.track(name, data || {});
      else if (typeof window.track === 'function') window.track(name, data || {});
    } catch (e) { /* tracking is optional */
    }
  }

  function num(text) {
    var n = parseFloat(String(text || '').replace(/[^\d,.-]/g, '').replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  function money(n) {
    return n.toLocaleString('pl-PL', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' zł';
  }

  function field(key) {
    return document.querySelector('[data-roi-product="' + key + '"]');
  }

  function readProduct() {
    var nameEl = field('name'), imgEl = field('image');
    var name = nameEl && nameEl.textContent.trim();
    var price = num(field('price') && field('price').textContent);
    var src = imgEl && (imgEl.getAttribute('src') || '');
    return {
      id: name || 'demo-product',
      name: name || 'Produkt demo',
      price: price != null ? price : 199,
      oldPrice: num(field('old-price') && field('old-price').textContent),
      discount: ((field('discount') && field('discount').textContent) || '').trim(),
      image: src || ''
    };
  }

  // "−20%" for a normalized build product
  function discountText(p) {
    return p.discountPct > 0 ? '−' + p.discountPct + '%' : '';
  }

  function init(root) {
    var $ = function (sel, from) {
      return (from || root).querySelector(sel);
    };
    var btn = $('[data-rk-atc-btn]'), drawer = $('[data-rk-atc-drawer]');
    if (!btn || !drawer) return;

    // Portal: a fixed drawer must not sit inside a transformed / overflow-hidden ancestor of the mock
    document.body.appendChild(drawer);

    var items = [];   // { product, qty, variant, key }
    var listEl = $('[data-atc-items]', drawer), emptyEl = $('[data-atc-empty]', drawer),
      addedEl = $('[data-atc-added]', drawer);
    var countEl = $('[data-atc-count]', drawer), totalEl = $('[data-atc-total]', drawer),
      goBtn = $('[data-atc-checkout]', drawer);

    // --- Variants ---
    var cfg = window.ROI_CONFIG || {};
    var groups = (cfg.variants || []).filter(function (g) {
      return g && g.key && g.values && g.values.length;
    });
    var opts = {crossSell: !!cfg.crossSell, variantsShow: false, variantPick: false};   // demo options
    var selected = {};   // the page product: group key -> chosen label
    var variantsEl = $('[data-atc-variants]'), variantsErr = $('[data-atc-variants-err]');

    function copy(o) {
      var c = {};
      Object.keys(o).forEach(function (k) {
        c[k] = o[k];
      });
      return c;
    }

    function variantOf(sel) {
      var out = {}, any = false;
      groups.forEach(function (g) {
        if (sel[g.key]) {
          out[g.key] = sel[g.key];
          any = true;
        }
      });
      return any ? out : null;
    }

    function variantText(v) {
      return v ? groups.filter(function (g) {
        return v[g.key];
      }).map(function (g) {
        return g.label + ': ' + v[g.key];
      }).join(' · ') : '';
    }

    function itemKey(p, v) {
      return p.id + '|' + groups.map(function (g) {
        return (v && v[g.key]) || '';
      }).join('|');
    }

    function missingGroups(sel) {
      return groups.filter(function (g) {
        return !sel[g.key];
      });
    }

    function missingText(miss) {
      return 'Wybierz: ' + miss.map(function (g) {
        return g.label.toLowerCase();
      }).join(', ');
    }

    // Draws the groups into `box`; `sel` is updated in place, `onPick(group, label)` is called after each choice
    function renderGroups(box, sel, onPick) {
      box.textContent = '';
      groups.forEach(function (g) {
        var wrap = document.createElement('div'), label = document.createElement('p'),
          list = document.createElement('div'), chosen = document.createElement('span');
        wrap.className = 'rk-atc__vg';
        wrap.setAttribute('data-vg', g.key);
        label.className = 'rk-atc__vg-label';
        var title = document.createElement('b');
        title.textContent = g.label + ':';
        chosen.textContent = sel[g.key] || '';
        label.appendChild(title);
        label.appendChild(document.createTextNode(' '));
        label.appendChild(chosen);
        list.className = 'rk-atc__vg-list';
        list.setAttribute('role', 'radiogroup');
        list.setAttribute('aria-label', g.label);
        g.values.forEach(function (v) {
          var val = typeof v === 'string' ? {label: v} : v, b = document.createElement('button');
          b.type = 'button';
          b.setAttribute('role', 'radio');
          b.setAttribute('aria-checked', sel[g.key] === val.label ? 'true' : 'false');
          if (g.type === 'swatch') {
            b.className = 'rk-atc__sw';
            b.style.setProperty('--sw', val.color || '#ccc');
            b.setAttribute('aria-label', val.label);
            b.title = val.label;
          } else {
            b.className = 'rk-atc__chip';
            b.textContent = val.label;
          }
          b.addEventListener('click', function () {
            sel[g.key] = val.label;
            Array.prototype.forEach.call(list.children, function (c) {
              c.setAttribute('aria-checked', c === b ? 'true' : 'false');
            });
            chosen.textContent = val.label;
            wrap.classList.remove('is-error');
            onPick(g, val.label);
          });
          list.appendChild(b);
        });
        wrap.appendChild(label);
        wrap.appendChild(list);
        box.appendChild(wrap);
      });
    }

    function markMissing(box, miss) {
      miss.forEach(function (g) {
        var w = box.querySelector('[data-vg="' + g.key + '"]');
        if (w) w.classList.add('is-error');
      });
    }

    function renderPageVariants() {
      var on = opts.variantsShow && groups.length > 0;
      variantsEl.hidden = !on;
      variantsErr.hidden = true;
      if (!on) {
        variantsEl.textContent = '';
        return;
      }
      renderGroups(variantsEl, selected, function (g, label) {
        variantsErr.hidden = true;
        track('variant.select', {
          product_id: readProduct().id,
          group: g.key,
          value: label,
          source: 'page'
        });
      });
    }

    function render() {
      listEl.textContent = '';
      items.forEach(function (it, idx) {
        var p = it.product, el = document.createElement('div');
        var hasOld = p.oldPrice && p.oldPrice > p.price;
        el.className = 'rk-atc__item';
        el.innerHTML = '<div class="rk-atc__img" role="img"></div><h3 class="rk-atc__name"></h3>'
          + '<button type="button" class="rk-atc__del" data-del aria-label="Usuń produkt z koszyka"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg></button>'
          + '<div class="rk-atc__sum">' + (variantText(it.variant) ? '<span class="rk-atc__variant"></span>' : '') + '<span class="rk-atc__price"></span>'
          + (hasOld ? '<span class="rk-atc__old">Cena sugerowana: <s></s><b></b></span>' : '')
          + '<div class="rk-atc__qty"><button type="button" data-dec aria-label="Zmniejsz ilość">&minus;</button><output></output>'
          + '<button type="button" data-inc aria-label="Zwiększ ilość">+</button></div></div>';
        $('.rk-atc__name', el).textContent = p.name;
        if (variantText(it.variant)) $('.rk-atc__variant', el).textContent = variantText(it.variant);
        var img = $('.rk-atc__img', el);
        if (p.image) img.style.backgroundImage = 'url("' + p.image.replace(/"/g, '%22') + '")';
        img.setAttribute('aria-label', p.name);
        var priceEl = $('.rk-atc__price', el);
        priceEl.textContent = money(p.price * it.qty);
        if (hasOld) {
          priceEl.classList.add('is-sale');
          $('.rk-atc__old s', el).textContent = money(p.oldPrice * it.qty);
          $('.rk-atc__old b', el).textContent = p.discount;
        }
        $('output', el).textContent = it.qty;
        $('[data-dec]', el).disabled = it.qty <= 1;
        $('[data-dec]', el).onclick = function () {
          it.qty--;
          track('cart.qty_change', {product_id: p.id, quantity: it.qty});
          render();
        };
        $('[data-inc]', el).onclick = function () {
          it.qty++;
          track('cart.qty_change', {product_id: p.id, quantity: it.qty});
          render();
        };
        $('[data-del]', el).onclick = function () {
          items.splice(idx, 1);
          track('cart.remove', {product_id: p.id});
          render();
        };
        listEl.appendChild(el);
      });
      syncXs();
      countEl.textContent = items.reduce(function (n, it) {
        return n + it.qty;
      }, 0);
      totalEl.textContent = money(items.reduce(function (sum, it) {
        return sum + it.product.price * it.qty;
      }, 0));
      emptyEl.hidden = items.length > 0;
      goBtn.disabled = items.length === 0;
    }

    // --- Cross-sell carousel (tiles are built now; Swiper is created on the first open, when the drawer has a width) ---
    var xsProducts = (cfg.crossSell && window.ROI_PRODUCTS) || [];
    var xsEl = $('[data-atc-xs]', drawer), xsSw = $('[data-atc-xs-sw]', drawer), xsSwiper = null,
      xsViewed = false;

    function inCart(id) {
      return items.some(function (it) {
        return it.product.id === id;
      });
    }

    function syncXs() {   // a product already in the cart cannot be added again from the carousel
      if (!xsEl) return;
      Array.prototype.forEach.call(xsEl.querySelectorAll('[data-xs-add]'), function (b) {
        var added = inCart(b.getAttribute('data-xs-add'));
        b.disabled = added;
        b.textContent = added ? 'W koszyku' : 'Dodaj';
      });
    }

    function buildXs() {
      if (!xsEl || !xsProducts.length || !window.Swiper) return;
      var wrap = $('.swiper-wrapper', xsSw);
      xsProducts.forEach(function (p, i) {
        var slide = document.createElement('div');
        slide.className = 'swiper-slide';
        slide.innerHTML = '<div class="rk-atc__tile"><div class="rk-atc__tile-img" role="img"><span class="rk-atc__tile-badge" hidden></span></div>'
          + '<p class="rk-atc__tile-name"></p><p class="rk-atc__tile-price"></p><p class="rk-atc__tile-old" hidden><s></s></p>'
          + '<button type="button" class="rk-atc__tile-add">Dodaj</button></div>';
        var img = $('.rk-atc__tile-img', slide), badge = $('.rk-atc__tile-badge', slide),
          btnAdd = $('.rk-atc__tile-add', slide);
        if (p.image) img.style.backgroundImage = 'url("' + String(p.image).replace(/"/g, '%22') + '")';
        img.setAttribute('aria-label', p.name);
        if (discountText(p)) {
          badge.textContent = discountText(p);
          badge.hidden = false;
        }
        $('.rk-atc__tile-name', slide).textContent = p.name;
        $('.rk-atc__tile-name', slide).title = p.name;
        var priceEl = $('.rk-atc__tile-price', slide);
        priceEl.textContent = money(p.price);
        if (p.oldPrice != null) {
          priceEl.classList.add('is-sale');
          $('.rk-atc__tile-old s', slide).textContent = money(p.oldPrice);
          $('.rk-atc__tile-old', slide).hidden = false;
        }
        btnAdd.setAttribute('data-xs-add', p.id);
        btnAdd.setAttribute('aria-label', 'Dodaj do koszyka: ' + p.name);
        btnAdd.addEventListener('click', function () {
          var product = {
            id: p.id,
            name: p.name,
            price: p.price,
            oldPrice: p.oldPrice,
            discount: discountText(p),
            image: p.image || ''
          };
          if (opts.variantPick && groups.length) openModal(product, 'cross_sell', i + 1);   // the choice happens in the dialog
          else addItem(product, null, {source: 'cross_sell', position: i + 1});
        });
        wrap.appendChild(slide);
      });
    }

    function openXs() {   // after the drawer is shown
      if (!opts.crossSell || !xsEl || !xsProducts.length || !window.Swiper) return;
      xsEl.hidden = false;
      if (!xsSwiper) {
        xsSwiper = new window.Swiper(xsSw, {
          slidesPerView: 2.2, spaceBetween: 12, grabCursor: true,
          a11y: {
            containerRoleDescriptionMessage: 'karuzela',
            itemRoleDescriptionMessage: 'slajd',
            slideLabelMessage: '{{index}} / {{slidesLength}}'
          }
        });
      } else xsSwiper.update();
      if (!xsViewed) {
        xsViewed = true;
        track('cart.cross_sell_view', {
          items: xsProducts.length,
          product_ids: xsProducts.map(function (p) {
            return p.id;
          })
        });
      }
    }

    // --- Cart add ---
    function addItem(product, variant, extra) {
      var key = itemKey(product, variant);
      var found = items.filter(function (it) {
        return it.key === key;
      })[0];
      if (found) found.qty++; else items.push({
        product: product,
        qty: 1,
        variant: variant,
        key: key
      });
      render();
      addedEl.hidden = false;
      var data = {product_id: product.id, product_name: product.name};
      if (variant) data.variant = variant;
      Object.keys(extra || {}).forEach(function (k) {
        data[k] = extra[k];
      });
      track('add_to_cart', data);
    }

    // --- Variant picker dialog ---
    var modal = $('[data-rk-atc-modal]', root), modalPopup = null, vm = null;
    if (modal) {
      document.body.appendChild(modal);
      vm = {
        product: null,
        source: null,
        position: null,
        sel: {},
        img: $('[data-vm-img]', modal),
        name: $('[data-vm-name]', modal),
        price: $('[data-vm-price]', modal),
        box: $('[data-vm-groups]', modal),
        err: $('[data-vm-err]', modal),
        confirm: $('[data-vm-confirm]', modal)
      };
    }

    function ensureModal() {
      if (modalPopup) return modalPopup;
      if (window.ROI && window.ROI.Popup) modalPopup = window.ROI.Popup(modal, {initialFocus: '[data-vm-groups] button'});
      else {
        modal.addEventListener('click', function (e) {
          if (e.target === modal || e.target.closest('[data-popup-close]')) {
            modal.classList.remove('is-open');
            modal.hidden = true;
          }
        });
        modalPopup = {
          open: function () {
            modal.hidden = false;
            requestAnimationFrame(function () {
              modal.classList.add('is-open');
            });
          },
          close: function () {
            modal.classList.remove('is-open');
            modal.hidden = true;
          }
        };
      }
      return modalPopup;
    }

    function openModal(product, source, position) {
      if (!modal) return;
      vm.product = product;
      vm.source = source;
      vm.position = position;
      vm.sel = source === 'page' ? copy(selected) : {};
      vm.name.textContent = product.name;
      vm.price.textContent = money(product.price);
      vm.img.style.backgroundImage = product.image ? 'url("' + String(product.image).replace(/"/g, '%22') + '")' : '';
      vm.img.setAttribute('aria-label', product.name);
      vm.err.hidden = true;
      renderGroups(vm.box, vm.sel, function (g, label) {
        vm.err.hidden = true;
        track('variant.select', {
          product_id: product.id,
          group: g.key,
          value: label,
          source: 'modal'
        });
      });
      ensureModal().open();
      track('variant.modal_open', {product_id: product.id, source: source});
    }

    if (vm) vm.confirm.addEventListener('click', function () {
      var miss = missingGroups(vm.sel);
      if (miss.length) {
        vm.err.textContent = missingText(miss);
        vm.err.hidden = false;
        markMissing(vm.box, miss);
        track('variant.required', {
          product_id: vm.product.id, missing: miss.map(function (g) {
            return g.key;
          }), source: 'modal'
        });
        return;
      }
      ensureModal().close();
      var extra = vm.source === 'cross_sell' ? {source: 'cross_sell', position: vm.position} : {};
      if (vm.source === 'page') {
        selected = copy(vm.sel);
        renderPageVariants();
      }
      addItem(vm.product, variantOf(vm.sel), extra);
      if (vm.source === 'page') openDrawer();
    });

    var popup = null;

    function ensurePopup() {
      if (popup) return popup;
      if (window.ROI && window.ROI.Popup) popup = window.ROI.Popup(drawer, {initialFocus: '[data-popup-close]'});
      else {
        drawer.addEventListener('click', function (e) {
          if (e.target === drawer || e.target.closest('[data-popup-close]')) {
            drawer.classList.remove('is-open');
            drawer.hidden = true;
          }
        });
        popup = {
          open: function () {
            drawer.hidden = false;
            requestAnimationFrame(function () {
              drawer.classList.add('is-open');
            });
          }
        };
      }
      return popup;
    }

    function openDrawer() {
      ensurePopup().open();
      requestAnimationFrame(openXs);
      track('cart.view', {items: items.length});
    }

    btn.addEventListener('click', function () {
      var p = readProduct();
      if (opts.variantPick && groups.length) {
        var miss = missingGroups(selected);
        if (miss.length) {
          if (opts.variantsShow) {   // the groups are on the page: say what is missing, add nothing
            variantsErr.textContent = missingText(miss);
            variantsErr.hidden = false;
            markMissing(variantsEl, miss);
            track('variant.required', {
              product_id: p.id, missing: miss.map(function (g) {
                return g.key;
              }), source: 'page'
            });
          } else openModal(p, 'page');
          return;
        }
      }
      addItem(p, variantOf(selected));
      openDrawer();
    });
    goBtn.addEventListener('click', function () {
      track('cart.checkout_click', {items: items.length});
    });

    buildXs();
    render();
    registerOptions();

    // --- Demo options (preview "Opcje" window) ---
    function registerOptions() {
      if (!window.ROI || !window.ROI.options) {
        console.warn('[atc] ROI.options is missing: the "Opcje" window needs core/preview-bridge.js in the build');
        return;
      }
      var fields = [];
      if (xsProducts.length) fields.push({
        key: 'crossSell',
        type: 'switch',
        label: 'Cross-sell w koszyku',
        rbh: 0,
        value: opts.crossSell
      });
      if (groups.length) {
        fields.push({
          key: 'variantsShow',
          type: 'switch',
          label: 'Wyświetlanie wariantów',
          rbh: 0,
          value: opts.variantsShow
        });
        fields.push({
          key: 'variantPick',
          type: 'switch',
          label: 'Wybór wariantu przy dodaniu',
          rbh: 0,
          value: opts.variantPick
        });
      }
      if (!fields.length) return;
      window.ROI.options.register({
        id: 'add-to-cart',
        title: 'Dodaj do koszyka',
        base: {label: 'Standard', rbh: 0},
        fields: fields,
        onChange: function (key, value) {
          opts[key] = value;
          if (key === 'crossSell') {
            if (!value && xsEl) xsEl.hidden = true; else if (drawer.classList.contains('is-open')) openXs();
          }
          if (key === 'variantsShow') renderPageVariants();
          if (key === 'variantPick') variantsErr.hidden = true;
        }
      });
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-rk-atc]'), init);
})();
