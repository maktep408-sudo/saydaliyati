/** أدوات الواجهة المشتركة: بناء العناصر، النوافذ، التنبيهات، والحفظ التلقائي. */
import { save } from './db.js';
import { urlFor } from './images.js';

/* ---------- Elements ---------- */

/**
 * h('p', { class: 'x', onclick }, 'text', child)
 * Strings always become text nodes, so user content can never inject HTML.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el) el[key] = value;
    else if (value !== false) el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const ICONS = {
  back: '<path d="m9 5 7 7-7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  pin: '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  next: '<path d="m15 5-7 7 7 7"/>',
};

/** Static, trusted markup only. */
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

/** The app's signature shape, used wherever a picture has not been added yet. */
export const capsule = () => h('span', { class: 'capsule', 'aria-hidden': 'true' });

export const iconButton = (name, label, onclick, extra = {}) =>
  h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick, ...extra }, icon(name));

/** A user name that may be Arabic or Latin; isolated so brackets sit correctly. */
export const bdi = (value) => h('bdi', {}, value);

/** Picture from the database, with a placeholder when missing. */
export function picture(imageId, className, alt = '') {
  const box = h('div', { class: `${className} picture` }, capsule());
  if (imageId) {
    urlFor(imageId).then((url) => {
      if (url) box.replaceChildren(h('img', { src: url, alt, draggable: false }));
    }, () => {});
  }
  return box;
}

/* ---------- Colors ---------- */

const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Applies a folder color; dark choices are lightened until readable on cards. */
export function tint(el, color) {
  let rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const card = luminance([24, 24, 27]);
  while ((luminance(rgb) + 0.05) / (card + 0.05) < 5) rgb = rgb.map((v) => Math.min(255, Math.ceil(v + (255 - v) * 0.12)));
  el.style.setProperty('--accent', `rgb(${rgb.join(' ')})`);
  return el;
}

/* ---------- Arabic counting ---------- */

const NOUNS = {
  drug: ['لا أدوية', 'دواء واحد', 'دواءان', 'أدوية', 'دواءً', 'دواء'],
  family: ['لا عائلات', 'عائلة واحدة', 'عائلتان', 'عائلات', 'عائلة', 'عائلة'],
  case: ['لا كيسات', 'كيس واحد', 'كيسان', 'كيسات', 'كيساً', 'كيس'],
  image: ['لا صور', 'صورة واحدة', 'صورتان', 'صور', 'صورة', 'صورة'],
  day: ['اليوم', 'يوم واحد', 'يومين', 'أيام', 'يوماً', 'يوم'],
};
const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];
const rules = new Intl.PluralRules('ar');

export function count(n, noun) {
  const form = FORMS.indexOf(rules.select(n));
  return form < 3 ? NOUNS[noun][form] : `${n} ${NOUNS[noun][form]}`;
}

/* ---------- Errors and toast ---------- */

export function errorText(error) {
  if (error?.name === 'QuotaExceededError') return 'مساحة الجهاز ممتلئة. احذف بعض الملفات ثم أعد المحاولة.';
  if (/[\u0600-\u06FF]/.test(error?.message)) return error.message; // our own messages
  console.error(error);
  return 'حدث خطأ ولم يكتمل الحفظ. أعد المحاولة.';
}

let toastTimer;
export function toast(message, action) {
  const host = document.getElementById('toast');
  clearTimeout(toastTimer);
  host.replaceChildren(h('div', { class: 'toast' }, h('span', {}, message),
    action && h('button', { type: 'button', onclick: action.run }, action.label)));
  if (!action?.sticky) toastTimer = setTimeout(() => host.replaceChildren(), 3500);
}

/* ---------- Overlays: <dialog> plus a history entry, so phone Back closes them ---------- */

const overlays = [];

function dropTop() {
  const top = overlays.pop();
  if (!top) return;
  top.el.close();
  top.el.remove();
  top.onClose?.();
  top.resolve();
}
addEventListener('popstate', dropTop);

/** Called by the router when the page itself changes. */
export const dropAllOverlays = () => { while (overlays.length) dropTop(); };

export function openOverlay(el, onClose) {
  let resolve;
  const closed = new Promise((r) => { resolve = r; });
  const entry = { el, onClose, resolve };
  const close = () => {
    if (overlays.at(-1) === entry) history.back(); // ends in dropTop
    return closed;
  };
  document.body.append(el);
  el.showModal();
  overlays.push(entry);
  history.pushState({ ...history.state, overlay: overlays.length }, '');
  // File inputs also fire a bubbling "cancel"; only react to the dialog's own.
  el.addEventListener('cancel', (e) => { if (e.target === el) { e.preventDefault(); close(); } });
  el.addEventListener('close', () => { if (overlays.includes(entry)) close(); });
  return close;
}

/**
 * Bottom sheet on phones, centered dialog on larger screens.
 * `onSubmit` may throw: the message is shown and the sheet stays open.
 * `after` runs once the sheet has fully closed.
 */
export function sheet({ title, body, submit, danger, onSubmit, after, footer }) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const submitBtn = submit && h('button', { type: 'submit', class: danger ? 'btn danger' : 'btn primary' }, submit);
  const form = h('form', { class: 'sheet-form', noValidate: true },
    h('header', { class: 'sheet-head' }, h('h2', {}, title), iconButton('close', 'إغلاق', () => close())),
    h('div', { class: 'sheet-body' }, body, error),
    submitBtn && h('footer', { class: 'sheet-foot' }, submitBtn, footer));
  const close = openOverlay(h('dialog', { class: 'sheet', 'aria-label': title }, form));

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !onSubmit) return;
    busy = submitBtn.disabled = true;
    error.textContent = '';
    try {
      const result = await onSubmit();
      await close();
      await after?.(result);
    } catch (err) {
      error.textContent = errorText(err);
      error.scrollIntoView({ block: 'nearest' });
    } finally {
      busy = submitBtn.disabled = false;
    }
  });
  return close;
}

export const confirmDelete = ({ title, message, run, after }) =>
  sheet({ title, body: h('p', { class: 'muted' }, message), submit: 'حذف نهائي', danger: true, onSubmit: run, after });

/* ---------- Form fields ---------- */

export const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);

/** Textarea that grows with its text (a hidden CSS twin sets the height). */
export function growArea(props) {
  const area = h('textarea', { dir: 'auto', rows: 1, ...props });
  const wrap = h('div', { class: 'grow', dir: 'auto' }, area);
  const sync = () => { wrap.dataset.value = `${area.value || area.placeholder} `; };
  area.addEventListener('input', sync);
  sync();
  return { wrap, area };
}

export function pickFiles({ multiple = false, accept = 'image/*' } = {}, onFiles) {
  const input = h('input', { type: 'file', accept, multiple, hidden: true });
  // iOS drops the change event if the input is not in the page. It must also
  // sit inside an open dialog, otherwise it is inert.
  (overlays.at(-1)?.el ?? document.body).append(input);
  input.addEventListener('change', () => { const files = [...input.files]; input.remove(); if (files.length) onFiles(files); });
  input.addEventListener('cancel', () => input.remove());
  input.click();
}

/* ---------- Autosave ---------- */

const pending = new Map();
let saveTimer;
let writing = Promise.resolve();

const status = (text) => { const el = document.getElementById('save-status'); if (el) el.textContent = text; };

/** Writes everything typed so far. Safe to call at any time. */
export function flush() {
  clearTimeout(saveTimer);
  writing = writing.then(async () => {
    const batch = [...pending];
    pending.clear();
    if (!batch.length) return;
    try {
      await Promise.all(batch.map(([, { store, id, changes }]) => save(store, id, changes)));
      if (!pending.size) status('تم الحفظ');
    } catch (error) {
      // Keep the text and try again, unless something newer was typed meanwhile.
      for (const [key, job] of batch) {
        const newer = pending.get(key);
        pending.set(key, { ...job, changes: { ...job.changes, ...newer?.changes } });
      }
      status('لم يُحفظ');
      toast(errorText(error), { label: 'إعادة', run: flush, sticky: true });
    }
  });
  return writing;
}

export function autosaveArea(store, record, key, props) {
  const { wrap, area } = growArea({ ...props, value: record[key] ?? '' });
  area.addEventListener('input', () => {
    const job = `${store}/${record.id}`;
    pending.set(job, { store, id: record.id, changes: { ...pending.get(job)?.changes, [key]: area.value } });
    status('يحفظ…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 500);
  });
  area.addEventListener('blur', flush);
  return wrap;
}

document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
addEventListener('pagehide', flush);
