/** الصفحة الرئيسية: الأنظمة والبحث. */
import { BACKUP_REMINDER_DAYS, DRUG_SECTIONS, ROOT, STARTER_SYSTEMS } from '../config.js';
import * as db from '../db.js';
import { lastBackup } from '../backup.js';
import { folderForm } from '../forms.js';
import { bdi, count, h, icon, picture, tint } from '../ui.js';

/** Case-insensitive, and tolerant of Arabic letter variants and diacritics. */
const normalize = (s) => (s ?? '').toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

const DAY = 86_400_000;
let query = ''; // survives opening a result and coming back

export async function homeView({ refresh }) {
  const [systems, drugs] = await Promise.all([db.foldersIn(ROOT), db.all('drugs')]);
  if (!systems.length) query = '';
  const add = () => folderForm({ onSaved: (f) => { location.hash = `#/f/${f.id}`; } });

  const results = h('div', { 'aria-live': 'polite' });
  const browse = h('div', {}, systems.length ? [
    backupReminder(drugs),
    h('div', { class: 'grid systems' }, systems.map(systemCard),
      h('button', { type: 'button', class: 'add-card', onclick: add }, icon('plus'), 'نظام جديد')),
  ] : emptyState(add, refresh));

  const input = h('input', {
    type: 'search', dir: 'auto', value: query, placeholder: 'ابحث عن دواء أو عائلة', 'aria-label': 'بحث', autocomplete: 'off', enterKeyHint: 'search',
    oninput: () => { query = input.value; update(); },
  });
  let turn = 0;
  async function update() {
    const mine = ++turn;
    const q = normalize(query.trim());
    browse.hidden = Boolean(q);
    if (!q) { results.replaceChildren(); return; }
    const found = await search(q);
    if (mine === turn) results.replaceChildren(found);
  }
  await update();

  return {
    title: 'صيدليتي',
    node: h('div', { class: 'page' },
      h('header', { class: 'home-head' }, h('h1', {}, 'صيدليتي'),
        h('a', { class: 'icon-btn', href: '#/settings', title: 'الإعدادات', 'aria-label': 'الإعدادات والنسخ الاحتياطي' }, icon('settings'))),
      systems.length > 0 && h('div', { class: 'search', role: 'search' }, icon('search'), input),
      results, browse),
  };
}

function systemCard(folder) {
  return tint(h('a', { class: 'card system', href: `#/f/${folder.id}` },
    picture(folder.coverId, 'cover'),
    h('div', { class: 'system-text' }, h('h2', {}, bdi(folder.title)), folder.subtitle && h('p', {}, bdi(folder.subtitle)))), folder.color);
}

function backupReminder(drugs) {
  if (!drugs.length) return null;
  const since = Math.floor((Date.now() - (lastBackup() ?? drugs[0].createdAt)) / DAY);
  if (since < BACKUP_REMINDER_DAYS) return null;
  return h('a', { class: 'reminder', href: '#/settings' },
    h('span', {}, lastBackup() ? `آخر نسخة احتياطية قبل ${count(since, 'day')}` : 'لم تحفظ نسخة احتياطية بعد'), h('strong', {}, 'احفظ الآن'));
}

function emptyState(add, refresh) {
  return h('section', { class: 'empty' },
    h('span', { class: 'capsule big', 'aria-hidden': 'true' }),
    h('h2', {}, 'ابدأ بأول نظام دوائي'),
    h('p', { class: 'muted' }, 'النظام مجلد يجمع عائلاته وأدويته. أضف نظامك، أو ابدأ بثلاثة أنظمة جاهزة يمكنك تعديلها.'),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn primary', onclick: add }, 'نظام جديد'),
      h('button', {
        type: 'button', class: 'btn',
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          for (const system of STARTER_SYSTEMS) {
            await db.save('folders', null, { ...system, parentId: ROOT, coverId: null, note: '' });
          }
          refresh();
        },
      }, 'إضافة الأنظمة الجاهزة')));
}

async function search(q) {
  const [folders, drugs] = await Promise.all([db.all('folders'), db.all('drugs')]);
  const byId = new Map(folders.map((f) => [f.id, f]));
  const matches = (...values) => values.some((v) => normalize(v).includes(q));

  const foundFolders = folders.filter((f) => matches(f.title, f.subtitle));
  const byName = drugs.filter((d) => matches(d.name, d.trade));
  const byText = drugs.filter((d) => !byName.includes(d) && matches(...DRUG_SECTIONS.map((s) => d[s.key])));

  if (!foundFolders.length && !byName.length && !byText.length) {
    return h('p', { class: 'muted no-results' }, 'لا توجد نتائج. جرّب جزءاً من الاسم العلمي أو التجاري.');
  }
  const row = (href, imageId, title, sub, color) => tint(h('a', { class: 'card row-card', href },
    picture(imageId, 'row-pic'), h('div', { class: 'row-text' }, h('h3', {}, bdi(title)), sub && h('p', {}, bdi(sub)))), color);

  return h('div', { class: 'rows' },
    foundFolders.map((f) => row(`#/f/${f.id}`, f.coverId, f.title, f.subtitle, f.color)),
    [...byName, ...byText].map((d) => {
      const folder = byId.get(d.folderId);
      return row(`#/d/${d.id}`, d.imageId, d.name, d.trade ? `(${d.trade})` : folder?.title, folder?.color ?? '#8FA8FF');
    }));
}
