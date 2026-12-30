/* =====================================================================
   core/state.js – the demo "store": remembers what the user changed and restores it on load
   ---------------------------------------------------------------------
   Why: every page of the demo is a separate document (the preview frame navigates between them),
   so anything kept in a variable is lost on navigation. This module keeps a flat key → value map
   in localStorage (shared by all pages of the same origin) and gives widgets a tiny API.

   API (window.ROI.state):
     get(key, fallback)          value of a key (dotted name, e.g. "options.bestseller.colors")
     set(key, value)             save; `undefined` (or null) removes the key
     getNs(prefix)               { "<key without prefix>": value } for all keys starting with prefix
     remove(prefix)              remove one key, or every key under "prefix."; no argument = everything
     subscribe(fn)               fn(key, value) on every change, also from another tab/frame; returns unsubscribe
     options(def)                wraps an ROI.options.register() definition: fields start from the stored
                                 values and every change is saved (see "Options" below). Done automatically
                                 for every widget (ROI.options.register is wrapped when this file loads)
     exportString()              compact, URL-safe copy of the whole state (for a shareable link)
     importString(str, merge)    load such a string; returns true when it was valid
     shareUrl(url)               url + "?roi=<exportString()>" (opening it restores the state)
     available                   false when storage is blocked (private mode…): the store then lives in memory only

   Key naming (one namespace per owner, so keys never collide):
     options.<widgetId>.<fieldKey>     switches/fields of the "Opcje" window (this file)
     cart.*, swatch.*, …               to be added by core/cart.js, core/swatches.js

   Options: nothing to do in a widget – this file wraps ROI.options.register() itself, so every widget that
   registers options is remembered (this needs core/preview-bridge.js loaded before this file; if the hook
   could not be installed, `ROI.state.hooked` is false and a widget can call ROI.state.options({...}) itself).
   Fields equal to their default are not stored; stored values are validated against the field
   (switch → boolean, select → one of the options, number → finite), anything invalid falls back
   to the default. Stored values are applied through the widget's own onChange before the
   registration, so the widget starts exactly as the user left it.

   A page opened with ?roi=<string> imports that state first (and removes the parameter from the URL).
   Every storage access can throw (private mode, blocked cookies) – nothing here may break a page.
   Load order: after core/preview-bridge.js, before core/cart.js and the widgets (see build.js).
   ===================================================================== */
(() => {
  'use strict';

  const ROI = (window.ROI = window.ROI || {});
  const STORAGE_KEY = 'roi-demo:state:v1';
  const PARAM = 'roi';
  const MAX_CHARS = 20000;                    // sanity limit for stored/imported data
  const KEY_RE = /^[\w.-]{1,120}$/;           // keys are plain dotted names
  const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

  // --- Storage (read the latest copy before every write: other frames/tabs may have changed it) ---
  let memory = Object.create(null);           // used when localStorage is unavailable
  let available = true;

  const sanitize = (obj) => {
    const out = Object.create(null);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    for (const [k, v] of Object.entries(obj)) {
      if (!KEY_RE.test(k) || k.split('.').some((part) => FORBIDDEN.has(part))) continue;
      if (v === undefined || typeof v === 'function') continue;
      out[k] = v;
    }
    return out;
  };

  const read = () => {
    if (!available) return memory;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.create(null);
      const parsed = JSON.parse(raw);
      memory = parsed && parsed.v === 1 ? sanitize(parsed.d) : Object.create(null); // unknown version → start clean
      return memory;
    } catch {
      available = false;                      // blocked or corrupted: keep working in memory
      return memory;
    }
  };

  const write = (data) => {
    memory = data;
    if (!available) return;
    try {
      const raw = JSON.stringify({ v: 1, d: data });
      if (raw.length > MAX_CHARS) return;     // never let one runaway value fill the storage
      if (Object.keys(data).length) window.localStorage.setItem(STORAGE_KEY, raw);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      available = false;
    }
  };

  // --- Subscribers ---
  const listeners = new Set();
  const emit = (key, value) => listeners.forEach((fn) => { try { fn(key, value); } catch (e) { console.error('[state]', e); } });
  const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

  // Changes made by another document of the same origin (preview, other frame, another tab)
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    const before = memory;
    const after = read();
    memory = after;
    new Set([...Object.keys(before), ...Object.keys(after)]).forEach((k) => {
      if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) emit(k, after[k]);
    });
  });

  // --- Public API ---
  const get = (key, fallback) => {
    const data = read();
    return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : fallback;
  };

  const set = (key, value) => {
    if (!KEY_RE.test(key) || key.split('.').some((part) => FORBIDDEN.has(part))) return;
    const data = read();
    const has = Object.prototype.hasOwnProperty.call(data, key);
    if (value === undefined || value === null) {
      if (!has) return;
      delete data[key];
    } else {
      if (has && JSON.stringify(data[key]) === JSON.stringify(value)) return;   // nothing changed
      data[key] = value;
    }
    write(data);
    emit(key, value ?? undefined);
  };

  const getNs = (prefix) => {
    const p = prefix.endsWith('.') ? prefix : `${prefix}.`;
    const out = {};
    Object.entries(read()).forEach(([k, v]) => { if (k.startsWith(p)) out[k.slice(p.length)] = v; });
    return out;
  };

  const remove = (prefix) => {
    const data = read();
    const removed = Object.keys(data).filter((k) => prefix == null || k === prefix || k.startsWith(`${prefix}.`));
    if (!removed.length) return;
    removed.forEach((k) => delete data[k]);
    write(data);
    removed.forEach((k) => emit(k, undefined));
  };

  // --- Export / import (shareable link) ---
  const toB64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64 = (b) => {
    const bin = atob(b.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  };

  const exportString = () => {
    const data = read();
    return Object.keys(data).length ? toB64(JSON.stringify(data)) : '';
  };

  const importString = (str, merge = false) => {
    try {
      if (!str || str.length > MAX_CHARS) return false;
      const incoming = sanitize(JSON.parse(fromB64(str)));
      const data = merge ? read() : Object.create(null);
      const prev = { ...read() };
      Object.assign(data, incoming);
      write(data);
      new Set([...Object.keys(prev), ...Object.keys(data)]).forEach((k) => {
        if (JSON.stringify(prev[k]) !== JSON.stringify(data[k])) emit(k, data[k]);
      });
      return true;
    } catch {
      return false;                           // garbage in the link: ignore it
    }
  };

  const shareUrl = (url = location.href) => {
    const u = new URL(url, location.href);
    u.searchParams.delete(PARAM);
    const str = exportString();
    if (str) u.searchParams.set(PARAM, str);
    return u.toString();
  };

  // --- Options window integration ---
  // Value allowed by the field definition, or undefined (→ the default stays)
  const coerce = (field, v) => {
    if (field.type === 'switch') return typeof v === 'boolean' ? v : undefined;
    if (field.type === 'number') return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    if (field.type === 'select') return (field.options || []).some((o) => String(o.value) === String(v)) ? String(v) : undefined;
    return typeof v === 'string' ? v : undefined;
  };

  const options = (def) => {
    if (!def || def.__roiState || !def.id) return def;
    const ns = `options.${def.id}.`;
    const saved = getNs(ns);
    const defaults = {};
    const fields = (def.fields || []).map((f) => {
      defaults[f.key] = f.value;
      const v = coerce(f, saved[f.key]);
      return v === undefined ? f : { ...f, value: v };
    });

    const save = (key, value) => set(ns + key, value === defaults[key] ? undefined : value);

    // Start as the user left it: run the widget's own onChange for every restored value
    fields.forEach((f) => {
      if (f.value !== defaults[f.key] && typeof def.onChange === 'function') {
        try { def.onChange(f.key, f.value); } catch (e) { console.error('[state] restoring', f.key, e); }
      }
    });

    return {
      ...def,
      __roiState: true,                       // marks a wrapped definition (never wrap twice)
      fields,
      onChange: (key, value, ...rest) => {
        save(key, value);
        if (typeof def.onChange === 'function') return def.onChange(key, value, ...rest);
      }
    };
  };

  // Automatic for every widget: ROI.options.register() is wrapped, so no widget needs its own call.
  // Needs core/preview-bridge.js (which defines ROI.options) to be included BEFORE this file.
  const hook = () => {
    const o = ROI.options;
    if (!o || typeof o.register !== 'function' || o.register.__roiState) return false;
    const original = o.register;
    const wrapped = function (def) { return original.call(this, options(def)); };
    wrapped.__roiState = true;
    try { o.register = wrapped; } catch { return false; }   // frozen object: widgets can still call ROI.state.options() themselves
    return true;
  };
  const hooked = hook();

  // A shared link wins over what is stored locally
  try {
    const url = new URL(location.href);
    const shared = url.searchParams.get(PARAM);
    if (shared) {
      importString(shared);
      url.searchParams.delete(PARAM);
      history.replaceState(null, '', url.toString());
    }
  } catch { /* no URL access */ }

  // Probe once so `available` is honest before anything is read
  try { read(); } catch { available = false; }

  ROI.state = {
    get, set, getNs, remove, subscribe, options, exportString, importString, shareUrl,
    hooked,
    get available() { return available; }
  };
})();
