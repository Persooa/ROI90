(() => {
  'use strict';

  /*
    index.html (the preview): opens list.html first, then follows the links inside the frame.
    - back / forward buttons with their own history stack (enabled / disabled state)
    - shows which page is open (its title and vertical; file paths stay internal)
    - theme dropdown = the same page in another vertical (home / fashion / ...)
    - device: desktop / tablet / mobile; floating events window with a show / hide toggle
    State (page, device, events) lives in the URL hash: index.html#page=home/x.html&device=mobile&events=1&opts=1
    Reading the frame needs the same origin (a server or GitHub Pages; file:// is blocked by the browser).
  */

  const HOME = 'list.html';   // the list of pages; this preview itself is index.html
  const LABELS = { home: 'Home', fashion: 'Fashion', electronics: 'Elektronika', beauty: 'Beauty' };
  const DEVICES = ['desktop', 'tablet', 'mobile'];

  // --- Page list injected by build.js ---
  let pages = [];
  try { pages = JSON.parse(document.getElementById('pages-data').textContent) || []; } catch { /* no list: theme switcher stays off */ }
  const byFile = Object.fromEntries(pages.map((pg) => [pg.file, pg]));
  const verticals = [...new Set(pages.map((pg) => pg.vertical))];
  // "Dodaj do koszyka | Demo ROI" -> "Dodaj do koszyka" (the suffix is the browser tab title)
  const cleanTitle = (t) => String(t || '').replace(/\s*\|\s*Demo ROI\s*$/i, '');

  const $ = (id) => document.getElementById(id);
  const frame = $('frame');
  const view = $('view');
  const log = $('log');
  const backBtn = $('back');
  const fwdBtn = $('forward');
  const fileEl = $('file');
  const chipEl = $('fileChip');
  const themeSel = $('theme');
  const fileBtn = $('fileBtn');
  const fileMenu = $('fileMenu');
  const logBtn = $('toggleLog');
  const optsBox = $('opts');
  const optsBody = $('optsBody');
  const optsBtn = $('toggleOpts');
  const optsTotal = $('optsTotal');
  const optsTotalValue = $('optsTotalValue');
  const orderBox = $('order');
  const orderBtn = $('toggleOrder');

  // --- State (from the URL hash) ---
  const state = {page: HOME, device: 'desktop', events: '0', opts: '0', order: '0'};   // all windows are hidden by default
  const hashParams = new URLSearchParams(location.hash.slice(1));
  const sharedOrder = hashParams.get('share');   // an order shared by link ("Udostępnij link"); read once, then dropped from the hash
  hashParams.forEach((v, k) => {
    if (k in state) state[k] = v;
  });
  // The hash is user input: accept only a relative .html path inside dist
  if (!/^[\w\-./]+\.html$/.test(state.page) || state.page.includes('..') || state.page.startsWith('/')) state.page = HOME;
  if (!DEVICES.includes(state.device)) state.device = 'desktop';
  if (state.events !== '1') state.events = '0';
  if (state.opts !== '1') state.opts = '0';
  if (state.order !== '1') state.order = '0';

  const writeHash = () => history.replaceState(null, '', '#' + new URLSearchParams(state).toString());

  // --- Frame location ---
  const baseDir = () => location.pathname.replace(/[^/]*$/, '');

  // Path of the page open in the frame, relative to this page; null when the frame is unreadable (file://)
  function framePath() {
    try {
      const loc = frame.contentWindow.location;
      if (loc.href === 'about:blank') return null;
      let rel = decodeURIComponent(loc.pathname);
      const base = baseDir();
      rel = rel.startsWith(base) ? rel.slice(base.length) : rel.replace(/^\//, '');
      return rel === '' || rel.endsWith('/') ? rel + HOME : rel;
    } catch { return null; }
  }

  // Own history stack, so the buttons know whether there is anything to go back / forward to
  let stack = [];
  let idx = -1;
  let pending = null; // 'back' | 'forward' while a button-driven navigation is loading

  function go(path) {
    try { frame.contentWindow.location.assign(baseDir() + path); } catch { frame.src = path; }
  }

  backBtn.addEventListener('click', () => {
    if (idx <= 0) return;
    pending = 'back';
    try { frame.contentWindow.history.back(); } catch { pending = null; }
  });
  fwdBtn.addEventListener('click', () => {
    if (idx >= stack.length - 1) return;
    pending = 'forward';
    try { frame.contentWindow.history.forward(); } catch { pending = null; }
  });

  // --- Theme dropdown: the same page in another vertical ---
  const noneOpt = new Option('–', '');
  themeSel.append(noneOpt, ...verticals.map((v) => new Option(LABELS[v] || v, v)));

  function refreshTheme(path) {
    const entry = byFile[path];
    const rest = entry ? path.slice(entry.vertical.length + 1) : '';
    themeSel.value = entry ? entry.vertical : '';
    themeSel.disabled = !entry; // list.html and unknown files have no theme
    // A vertical is available only if the same file was built for it
    for (const opt of themeSel.options) opt.disabled = !!opt.value && !byFile[`${opt.value}/${rest}`];
  }
  themeSel.addEventListener('change', () => {
    const entry = byFile[stack[idx]];
    if (entry && themeSel.value) go(`${themeSel.value}/${stack[idx].slice(entry.vertical.length + 1)}`);
  });

  // --- File dropdown: click the file name to jump to any built page (the list comes from build.js, like the theme switcher) ---
  // grouped by vertical (stable sort: the order inside a group stays as in build.js)
  const menuItems = [
    { file: HOME, title: 'Lista demo', meta: 'Wszystkie scenariusze', group: '' },
    ...pages
      .map((pg) => ({ file: pg.file, title: cleanTitle(pg.title) || pg.widget || pg.file, meta: pg.placementLabel || pg.placement || '', group: pg.vertical }))
      .sort((x, y) => verticals.indexOf(x.group) - verticals.indexOf(y.group))
  ];

  function buildMenu() {
    let lastGroup = null;
    menuItems.forEach((it) => {
      if (it.group !== lastGroup && it.group) {
        const g = document.createElement('li');
        g.className = 'grp'; g.setAttribute('role', 'presentation');
        g.textContent = LABELS[it.group] || it.group;
        fileMenu.append(g);
      }
      lastGroup = it.group;
      const li = document.createElement('li');
      li.setAttribute('role', 'option'); li.tabIndex = -1; li.dataset.file = it.file;
      const t = document.createElement('span'); t.className = 'file__item-title'; t.textContent = it.title;
      li.append(t);
      if (it.meta) { const m = document.createElement('small'); m.textContent = it.meta; li.append(m); }
      fileMenu.append(li);
    });
  }
  const options = () => [...fileMenu.querySelectorAll('[role="option"]')];

  function markCurrent(path) {
    options().forEach((o) => o.setAttribute('aria-selected', String(o.dataset.file === path)));
  }
  function openMenu() {
    fileMenu.hidden = false;
    fileBtn.setAttribute('aria-expanded', 'true');
    const cur = options().find((o) => o.getAttribute('aria-selected') === 'true') || options()[0];
    if (cur) { cur.focus(); cur.scrollIntoView({ block: 'nearest' }); }
  }
  function closeMenu(refocus) {
    if (fileMenu.hidden) return;
    fileMenu.hidden = true;
    fileBtn.setAttribute('aria-expanded', 'false');
    if (refocus) fileBtn.focus();
  }
  function choose(li) {
    closeMenu(true);
    if (li && li.dataset.file !== stack[idx]) go(li.dataset.file);
  }

  buildMenu();
  fileBtn.addEventListener('click', () => (fileMenu.hidden ? openMenu() : closeMenu(true)));
  fileBtn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); openMenu(); } });
  fileMenu.addEventListener('click', (e) => { const li = e.target.closest('[role="option"]'); if (li) choose(li); });
  fileMenu.addEventListener('keydown', (e) => {
    const list = options(), i = list.indexOf(document.activeElement);
    const focusAt = (n) => { e.preventDefault(); const o = list[Math.max(0, Math.min(list.length - 1, n))]; if (o) { o.focus(); o.scrollIntoView({ block: 'nearest' }); } };
    if (e.key === 'ArrowDown') focusAt(i + 1);
    else if (e.key === 'ArrowUp') focusAt(i - 1);
    else if (e.key === 'Home') focusAt(0);
    else if (e.key === 'End') focusAt(list.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(document.activeElement.closest('[role="option"]')); }
    else if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'Tab') closeMenu(false);
  });
  document.addEventListener('pointerdown', (e) => { if (!fileMenu.hidden && !$('fileInfo').contains(e.target)) closeMenu(false); });
  // a click inside the frame is not seen by this document: close the menu when the frame takes focus
  window.addEventListener('blur', () => closeMenu(false));

  // --- The frame loaded a page ---
  function onLoad() {
    clearOptions();   // the new page registers its own options (it answers the "hello" below)
    try { frame.contentWindow.postMessage({ rkOptions: 'hello' }, '*'); } catch { /* frame unreachable */ }
    const path = framePath();
    if (path === null) {
      // unreadable frame (file://): no page info and no history tracking, only a hint
      fileEl.textContent = 'Otwórz przez serwer (http) – file:// blokuje odczyt ramki';
      chipEl.hidden = true;
      return;
    }

    if (pending === 'back') idx = Math.max(0, idx - 1);
    else if (pending === 'forward') idx = Math.min(stack.length - 1, idx + 1);
    else if (stack[idx] !== path) { // a link was clicked or the theme changed; a reload keeps the same entry
      stack = stack.slice(0, idx + 1);
      stack.push(path);
      idx = stack.length - 1;
    }
    stack[idx] = path;
    pending = null;

    backBtn.disabled = idx <= 0;
    fwdBtn.disabled = idx >= stack.length - 1;
    const entry = byFile[path];
    fileEl.textContent = entry ? cleanTitle(entry.title) : (path === HOME ? 'Lista demo' : path); // an unknown file falls back to its path
    chipEl.textContent = entry ? (LABELS[entry.vertical] || entry.vertical) : '';
    chipEl.hidden = !entry;
    document.title = `Preview – ${path}`;
    refreshTheme(path);
    markCurrent(path);
    state.page = path;
    writeHash();
    renderOrder();   // the "add" buttons depend on the open page
  }
  frame.addEventListener('load', onLoad);

  // --- Device, events window ---
  function render() {
    document.querySelectorAll('.group[data-group="device"] button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === state.device));
    });
    view.className = `view ${state.device}`;
    log.hidden = state.events !== '1';
    logBtn.setAttribute('aria-pressed', String(state.events === '1'));
    optsBox.hidden = state.opts !== '1' || !optsBody.children.length;
    optsBtn.disabled = !optsBody.children.length;   // always visible; active only when the page in the frame has options
    optsBtn.title = optsBtn.disabled ? 'Ta strona nie ma opcji' : 'Pokaż / ukryj opcje';
    optsBtn.setAttribute('aria-pressed', String(state.opts === '1'));
    orderBox.hidden = state.order !== '1';
    orderBtn.setAttribute('aria-pressed', String(state.order === '1'));
    writeHash();
  }

  document.querySelectorAll('.group[data-group="device"] button').forEach((b) => {
    b.addEventListener('click', () => { state.device = b.getAttribute('data-v'); render(); }); // only resizes the frame
  });
  logBtn.addEventListener('click', () => { state.events = state.events === '1' ? '0' : '1'; render(); });
  optsBtn.addEventListener('click', () => { state.opts = state.opts === '1' ? '0' : '1'; render(); });

  // Reset: forget the session state of the demos (closed bar, timer start, ...) and the saved choices
  // (core/state.js: options, ...), then reload the page
  $('reset').addEventListener('click', () => {
    try { sessionStorage.clear(); } catch { /* storage unavailable */ }
    try { localStorage.removeItem('roi-demo:state:v1'); } catch { /* storage unavailable */ }
    try { frame.contentWindow.location.reload(); } catch { frame.src = frame.src; }
  });

  // --- Options window: sections described by core/options.js inside the frame (any widget, any field set) ---
  const sectionEls = new Map(); // id -> { el, inputs: { key: input } }

  const fmt = (n) => String(+Number(n).toFixed(2));

  // Always-on first row ("Standard 8 RBH"): a switch that is on and locked
  function buildBase(base) {
    const wrap = document.createElement('label');
    wrap.className = 'opt opt--switch opt--locked';
    const text = document.createElement('span');
    text.textContent = base.label || 'Standard';
    const cost = Number.isFinite(Number(base.rbh)) ? `${fmt(base.rbh)} RBH` : '';
    const input = document.createElement('input');
    input.type = 'checkbox'; input.className = 'sw'; input.checked = true; input.disabled = true;
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', `${text.textContent} (zawsze włączone)`);
    wrap.title = 'Zawsze włączone';
    wrap.append(text);
    if (cost) { const s = document.createElement('small'); s.textContent = cost; wrap.append(s); }
    wrap.append(input);
    return wrap;
  }

  // Sum of RBH: the base of every section + the switched-on options that have a cost
  function updateTotal() {
    let total = 0, any = false;
    sectionEls.forEach((sec) => {
      if (sec.base) { total += sec.base; any = true; }
      Object.entries(sec.costs).forEach(([k, cost]) => { any = true; if (sec.inputs[k] && sec.inputs[k].checked) total += cost; });
    });
    optsTotal.hidden = !any;
    optsTotalValue.textContent = `${fmt(total)} RBH`;
  }

  function clearOptions() {
    optsBody.textContent = '';
    sectionEls.clear();
    updateTotal();
    render();
  }

  const sendSet = (id, key, value) => {
    try { frame.contentWindow.postMessage({ rkOptions: 'set', id, key, value }, '*'); } catch { /* frame unreachable */ }
  };

  function buildField(id, f, inputs) {
    const wrap = document.createElement('label');
    wrap.className = f.type === 'switch' ? 'opt opt--switch' : 'opt opt--field';
    const cost = f.rbh != null ? `+${fmt(f.rbh)} RBH` : (f.hint || '');
    if (cost) wrap.title = cost;
    const text = document.createElement('span');
    text.textContent = f.label || f.key;
    let input;
    if (f.type === 'select') {
      input = document.createElement('select');
      (f.options || []).forEach((o) => input.append(new Option(o.label ?? o.value, o.value)));
    } else {
      input = document.createElement('input');
      input.type = f.type === 'switch' ? 'checkbox' : f.type === 'number' ? 'number' : f.type === 'datetime' ? 'datetime-local' : 'text';
      if (f.type === 'switch') { input.className = 'sw'; input.setAttribute('role', 'switch'); }
      if (f.placeholder) input.placeholder = f.placeholder;
      if (f.maxlength) input.maxLength = f.maxlength;
      if (f.min != null) input.min = f.min;
      if (f.max != null) input.max = f.max;
    }
    input.setAttribute('aria-label', f.label || f.key);
    inputs[f.key] = input;
    setInputValue(input, f.type, f.value);
    input.addEventListener(f.type === 'text' || f.type === 'number' || f.type === 'datetime' ? 'input' : 'change', () => {
      sendSet(id, f.key, f.type === 'switch' ? input.checked : input.value);
      updateTotal();
      syncOrderItem();   // the page is already in the order: its item follows the change
    });
    // switch: label, cost, [toggle on the right]; others: label [input]
    if (f.type === 'switch') {
      wrap.append(text);
      if (cost) { const s = document.createElement('small'); s.textContent = cost; wrap.append(s); }
      wrap.append(input);
    } else wrap.append(text, input);
    return wrap;
  }

  function setInputValue(input, type, value) {
    if (type === 'switch') input.checked = !!value;
    else if (document.activeElement !== input) input.value = value ?? '';
  }

  function showSchema(msg) {
    if (!msg.id || !Array.isArray(msg.fields)) return;
    sectionEls.get(msg.id)?.el.remove();
    const el = document.createElement('section');
    const h = document.createElement('h4');
    h.textContent = msg.title || msg.id;
    el.append(h);
    const inputs = {};
    if (msg.base && typeof msg.base === 'object') el.append(buildBase(msg.base));
    msg.fields.forEach((f) => { if (f && f.key) el.append(buildField(msg.id, f, inputs)); });
    optsBody.append(el);
    sectionEls.set(msg.id, {
      el, inputs,
      fields: msg.fields.filter((f) => f && f.key),   // labels and select options, for the order snapshot
      types: Object.fromEntries(msg.fields.map((f) => [f.key, f.type])),
      base: msg.base && Number.isFinite(Number(msg.base.rbh)) ? Number(msg.base.rbh) : 0,
      costs: Object.fromEntries(msg.fields.filter((f) => f.type === 'switch' && Number.isFinite(Number(f.rbh))).map((f) => [f.key, Number(f.rbh)]))
    });
    updateTotal();
    render();
  }

  function showValues(msg) {
    const sec = sectionEls.get(msg.id);
    if (!sec) return;
    Object.entries(msg.values || {}).forEach(([k, v]) => { if (sec.inputs[k]) setInputValue(sec.inputs[k], sec.types[k], v); });
    updateTotal();
  }

  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data || !e.data.rkOptions) return;
    if (e.data.rkOptions === 'schema') showSchema(e.data);
    else if (e.data.rkOptions === 'values') showValues(e.data);
  });

  // Events posted by core/tracker.js inside the frame
  const HIDDEN_KEYS = new Set(['event', 'timestamp']);
  function logRow(name, payload, ts) {
    // Compact view: skip empty values and the fields shown elsewhere; the full payload is in the tooltip
    const short = Object.fromEntries(Object.entries(payload).filter(([k, v]) => v !== null && v !== '' && !HIDDEN_KEYS.has(k)));
    const row = document.createElement('div');
    row.innerHTML = '<i></i> <b></b> <i></i>';
    row.children[0].textContent = new Date(ts).toLocaleTimeString('pl-PL');
    row.children[1].textContent = name;
    row.children[2].textContent = JSON.stringify(short);
    row.title = JSON.stringify(payload, null, 2);
    log.insertBefore(row, log.children[1]);
    while (log.children.length > 201) log.lastElementChild.remove(); // keep the window light
  }

  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data || !e.data.rkEvent) return;
    logRow(e.data.rkEvent, e.data.data || {}, e.data.ts);
  });

  // Events of the preview itself (the order): the same "Eventy" window + dataLayer of the preview page
  function trackPreview(name, data = {}) {
    logRow(name, data, Date.now());
    console.log('[ROI preview]', name, data);
    if (Array.isArray(window.dataLayer)) window.dataLayer.push({event: name, ...data});
  }

  // --- Order ("Zamów"): the client collects frames with the chosen options into one summary ---
  // Item: { id, page, url (page + options query), title, vertical, placement, options: [{ label, value? }], note }
  // No backend: the order lives in localStorage and leaves the browser only as copied text, a printout or a link.
  const ORDER_KEY = 'roi-order-v1';
  const orderList = $('orderList');
  const orderNote = $('orderNote');
  const orderAdd = $('orderAdd');
  const optsAdd = $('optsAdd');
  const orderCount = $('orderCount');
  const toastEl = $('pvToast');
  const PAGE_RE = /^[\w\-./]+\.html$/;

  const str = (v, max = 500) => String(v ?? '').slice(0, max);
  const validPage = (p) => PAGE_RE.test(p) && !p.includes('..') && !p.startsWith('/');

  // Accepts only well-formed items: the data may come from storage or from a shared link (user input)
  function cleanOrder(raw) {
    const items = (Array.isArray(raw?.items) ? raw.items : []).slice(0, 100).map((it) => {
      const page = str(it?.page, 200);
      const url = str(it?.url, 2000);
      if (!validPage(page) || !url.startsWith(page) || (url.length > page.length && url[page.length] !== '?')) return null;
      return {
        id: str(it.id, 40) || Math.random().toString(36).slice(2),
        page, url,
        title: str(it.title, 200), vertical: str(it.vertical, 40), placement: str(it.placement, 200),
        options: (Array.isArray(it.options) ? it.options : []).slice(0, 50)
          .map((o) => ({label: str(o?.label, 200), ...(o?.value != null ? {value: str(o.value)} : {})}))
          .filter((o) => o.label),
        note: str(it.note, 2000)
      };
    }).filter(Boolean)
      .filter((it, i, all) => !all.slice(i + 1).some((x) => x.page === it.page));   // one item per frame (older duplicates go)
    return {items, note: str(raw?.note, 4000)};
  }

  let order = {items: [], note: ''};
  try {
    order = cleanOrder(JSON.parse(localStorage.getItem(ORDER_KEY) || 'null'));
  } catch { /* nothing saved or storage unavailable */
  }
  const saveOrder = () => {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    } catch { /* storage unavailable: the order lives until the page is closed */
    }
  };

  // Shared link: base64url(JSON) <-> order
  const toB64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

  if (sharedOrder) {
    try {
      const incoming = cleanOrder(JSON.parse(fromB64(sharedOrder)));
      const same = JSON.stringify(incoming.items.map((i) => i.url)) === JSON.stringify(order.items.map((i) => i.url));
      if (incoming.items.length && (same || !order.items.length
        || confirm(`Otworzyć zamówienie z linku (${incoming.items.length} poz.)? Zastąpi bieżące zamówienie (${order.items.length} poz.).`))) {
        order = incoming;
        saveOrder();
        state.order = '1';
      }
    } catch { /* broken link: keep the current order */
    }
  }

  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2600);
  }

  const fmtValue = (f, v) => {
    if (f.type === 'select') {
      const o = (f.options || []).find((x) => String(x.value) === String(v));
      return o ? String(o.label ?? o.value) : String(v);
    }
    return f.type === 'datetime' ? String(v).replace('T', ' ') : String(v);
  };

  // What the client chose on the open page: switched-on switches + filled-in fields, and a URL that reproduces them
  function snapshot() {
    const entry = byFile[state.page];
    if (!entry) return null;
    const options = [];
    const query = new URLSearchParams();
    sectionEls.forEach((sec) => {
      sec.fields.forEach((f) => {
        const input = sec.inputs[f.key];
        if (!input) return;
        if (f.type === 'switch') {
          query.set(f.key, input.checked ? '1' : '0');
          if (input.checked) options.push({label: f.label || f.key});
        } else {
          query.set(f.key, input.value);
          if (input.value !== '') options.push({label: f.label || f.key, value: fmtValue(f, input.value)});
        }
      });
    });
    try {   // keep ?lead=… of the page, so the link still says who the order came from
      const lead = new URLSearchParams(frame.contentWindow.location.search).get('lead');
      if (lead) query.set('lead', lead);
    } catch { /* frame unreachable */
    }
    const qs = query.toString();
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      page: state.page,
      url: state.page + (qs ? `?${qs}` : ''),
      title: cleanTitle(entry.title) || entry.widget,
      vertical: entry.vertical,
      placement: entry.placementLabel || entry.placement || '',
      options,
      note: ''
    };
  }

  // One item per frame: adding it again, or changing its options, updates that item (note and position stay)
  const currentItem = () => order.items.find((it) => it.page === state.page);

  let syncTimer;
  function syncOrderItem() {
    const item = currentItem();
    const snap = item && snapshot();
    if (!snap || snap.url === item.url) return;
    item.url = snap.url;
    item.options = snap.options;
    saveOrder();
    renderOrder();
    clearTimeout(syncTimer);   // typing in a text option: one toast and one event after a pause
    syncTimer = setTimeout(() => {
      toast(`Zaktualizowano w zamówieniu: ${item.title}`);
      trackPreview('order.update_item', {page: item.page, title: item.title, options: item.options.length});
    }, 600);
  }

  function addCurrent() {
    const item = snapshot();
    if (!item) return;
    if (currentItem()) {
      syncOrderItem();
      return;
    }
    order.items.push(item);
    saveOrder();
    renderOrder();
    toast(`Dodano do zamówienia: ${item.title}`);
    trackPreview('order.add_item', {page: item.page, title: item.title, options: item.options.length, items: order.items.length});
  }

  function removeItem(id) {
    const i = order.items.findIndex((it) => it.id === id);
    if (i < 0) return;
    const [item] = order.items.splice(i, 1);
    saveOrder();
    renderOrder();
    // focus: the next item's "Usuń", else the previous one's, else the "add" button
    const btns = orderList.querySelectorAll('[data-act="remove"]');
    (btns[i] || btns[i - 1] || (orderAdd.disabled ? $('orderClose') : orderAdd)).focus();
    toast(`Usunięto z zamówienia: ${item.title}`);
    trackPreview('order.remove_item', {page: item.page, title: item.title, items: order.items.length});
  }

  const metaLine = (it) => [LABELS[it.vertical] || it.vertical, it.placement].filter(Boolean).join(' · ');
  const optText = (o) => (o.value != null ? `${o.label}: ${o.value}` : o.label);

  function renderOrder() {
    const n = order.items.length;
    orderCount.textContent = String(n);
    orderCount.hidden = !n;
    orderBtn.setAttribute('aria-label', n ? `Zamów, pozycji: ${n}` : 'Zamów');
    const canAdd = !!byFile[state.page];
    const inOrder = canAdd && !!currentItem();
    orderAdd.disabled = optsAdd.disabled = !canAdd || inOrder;
    orderAdd.textContent = inOrder ? '✓ Ta ramka jest w zamówieniu' : '+ Dodaj bieżącą ramkę';
    optsAdd.textContent = inOrder ? '✓ W zamówieniu' : '+ Dodaj do zamówienia';
    $('orderHint').textContent = !canAdd ? 'Otwórz stronę demo, żeby dodać ją do zamówienia.'
      : inOrder ? 'Zmiany w oknie „Opcje” od razu aktualizują tę pozycję.' : '';
    $('orderEmpty').hidden = !!n;
    ['orderCopy', 'orderPrint', 'orderShare', 'orderClear'].forEach((id) => {
      $(id).disabled = !n;
    });
    if (document.activeElement !== orderNote) orderNote.value = order.note;
    $('orderNotePrint').textContent = order.note;
    $('orderPrintMeta').textContent = `Demo ROI · ${new Date().toLocaleDateString('pl-PL')} · pozycji: ${n}`;

    // rebuild the list, but keep a note field that is being typed in
    const active = document.activeElement?.closest?.('[data-id]')?.dataset.id;
    const activeNote = document.activeElement?.dataset?.act === 'note' ? active : null;
    orderList.textContent = '';
    order.items.forEach((it, i) => {
      const li = document.createElement('li');
      li.className = 'order__item';
      li.dataset.id = it.id;
      if (it.page === state.page) li.classList.add('is-open');

      const head = document.createElement('div');
      head.className = 'order__item-head';
      const num = document.createElement('span');
      num.className = 'order__num';
      num.textContent = String(i + 1);   // the dot is added by CSS on screen; the printout shows a badge
      const title = document.createElement('b');
      title.textContent = it.title;
      head.append(num, title);

      const meta = document.createElement('small');
      meta.className = 'order__meta';
      meta.textContent = metaLine(it);

      const chips = document.createElement('ul');
      chips.className = 'order__chips';
      chips.setAttribute('aria-label', 'Wybrane opcje');
      if (!it.options.length) {
        const c = document.createElement('li');
        c.className = 'is-empty';
        c.textContent = 'Wersja standardowa';
        chips.append(c);
      }
      it.options.forEach((o) => {
        const c = document.createElement('li');
        c.textContent = optText(o);
        c.title = optText(o);
        chips.append(c);
      });

      const note = document.createElement('textarea');
      note.rows = 2;
      note.dataset.act = 'note';
      note.placeholder = 'Uwagi do tej pozycji…';
      note.setAttribute('aria-label', `Uwagi: ${it.title}`);
      note.value = it.note;
      const notePrint = document.createElement('p');
      notePrint.className = 'order__print-text';
      notePrint.textContent = it.note ? `Uwagi: ${it.note}` : '';

      const acts = document.createElement('div');
      acts.className = 'order__item-acts';
      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.dataset.act = 'view';
      viewBtn.textContent = 'Podgląd';
      viewBtn.setAttribute('aria-label', `Podgląd: ${it.title}`);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.dataset.act = 'remove';
      rm.textContent = 'Usuń';
      rm.setAttribute('aria-label', `Usuń: ${it.title}`);
      acts.append(viewBtn, rm);

      // Printed only: a link to the live demo with the same options (PDF viewers keep it clickable)
      const link = document.createElement('a');
      link.className = 'order__print-link';
      link.href = location.origin + baseDir() + it.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Zobacz działające demo →';

      li.append(head, meta, chips, note, notePrint, link, acts);
      orderList.append(li);
      if (activeNote === it.id) {
        note.focus();
        note.setSelectionRange(note.value.length, note.value.length);
      }
    });
  }

  function summaryText() {
    const lines = [`Zamówienie – Demo ROI (${new Date().toLocaleDateString('pl-PL')})`, ''];
    const base = location.origin + baseDir();
    order.items.forEach((it, i) => {
      lines.push(`${i + 1}. ${it.title} (${metaLine(it)})`);
      lines.push(`   Opcje: ${it.options.length ? it.options.map(optText).join('; ') : 'wersja standardowa'}`);
      if (it.note) lines.push(`   Uwagi: ${it.note}`);
      lines.push(`   Podgląd: ${base}${it.url}`);
      lines.push('');
    });
    if (order.note) lines.push(`Uwagi ogólne: ${order.note}`);
    return lines.join('\n').trim();
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {   // older browsers / no permission: a hidden textarea + execCommand
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch { /* not supported */
      }
      ta.remove();
      return ok;
    }
  }

  orderList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    const id = btn?.closest('[data-id]')?.dataset.id;
    const it = order.items.find((x) => x.id === id);
    if (!it) return;
    if (btn.dataset.act === 'remove') removeItem(id);
    else if (btn.dataset.act === 'view') {
      go(it.url);
      trackPreview('order.preview_item', {page: it.page, title: it.title});
    }
  });
  orderList.addEventListener('input', (e) => {
    if (e.target.dataset.act !== 'note') return;
    const li = e.target.closest('[data-id]');
    const it = order.items.find((x) => x.id === li?.dataset.id);
    if (!it) return;
    it.note = e.target.value.slice(0, 2000);
    li.querySelector('.order__print-text').textContent = it.note ? `Uwagi: ${it.note}` : '';
    saveOrder();
  });
  orderNote.addEventListener('input', () => {
    order.note = orderNote.value.slice(0, 4000);
    $('orderNotePrint').textContent = order.note;
    saveOrder();
  });

  orderAdd.addEventListener('click', addCurrent);
  optsAdd.addEventListener('click', addCurrent);
  orderBtn.addEventListener('click', () => {
    state.order = state.order === '1' ? '0' : '1';
    render();
    if (state.order === '1') orderBox.querySelector('#orderClose').focus();
  });
  $('orderClose').addEventListener('click', () => {
    state.order = '0';
    render();
    orderBtn.focus();
  });
  orderBox.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) $('orderClose').click();
  });

  $('orderCopy').addEventListener('click', async () => {
    toast(await copyText(summaryText()) ? 'Podsumowanie skopiowane do schowka' : 'Nie udało się skopiować');
    trackPreview('order.copy', {items: order.items.length});
  });
  // The browser proposes the document title as the PDF file name: use a readable one while printing
  // ("Demo ROI - zamówienie 2026-12-30.pdf" instead of "Preview – home/404.html.pdf"); beforeprint also covers Ctrl/Cmd+P
  let titleBeforePrint = null;
  window.addEventListener('beforeprint', () => {
    if (titleBeforePrint === null) titleBeforePrint = document.title;
    document.title = `Demo ROI - zamówienie ${new Date().toLocaleDateString('sv-SE')}`;   // sv-SE = YYYY-MM-DD, local date
  });
  window.addEventListener('afterprint', () => {
    if (titleBeforePrint !== null) document.title = titleBeforePrint;
    titleBeforePrint = null;
  });
  $('orderPrint').addEventListener('click', () => {
    trackPreview('order.print', {items: order.items.length});
    window.print();
  });
  $('orderShare').addEventListener('click', async () => {
    const data = {items: order.items.map(({id, ...rest}) => rest), note: order.note};
    const link = `${location.origin}${location.pathname}#share=${toB64(JSON.stringify(data))}&order=1`;
    toast(await copyText(link) ? 'Link do zamówienia skopiowany do schowka' : 'Nie udało się skopiować linku');
    trackPreview('order.share', {items: order.items.length});
  });
  $('orderClear').addEventListener('click', () => {
    if (!confirm(`Usunąć wszystkie pozycje zamówienia (${order.items.length})?`)) return;
    trackPreview('order.clear', {items: order.items.length});
    order = {items: [], note: ''};
    saveOrder();
    renderOrder();
    orderAdd.focus();
  });
  // another tab of the preview changed the order
  window.addEventListener('storage', (e) => {
    if (e.key !== ORDER_KEY) return;
    try {
      order = cleanOrder(JSON.parse(e.newValue || 'null'));
    } catch {
      order = {items: [], note: ''};
    }
    renderOrder();
  });

  renderOrder();
  render();
  frame.src = state.page;
})();
