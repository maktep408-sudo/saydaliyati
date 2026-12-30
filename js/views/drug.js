/** صفحة الدواء: الصورة والاسم، الأقسام الحرة، والكيسات والصور. */
import { CASE_KINDS, DEFAULT_COLOR, DRUG_SECTIONS } from '../config.js';
import * as db from '../db.js';
import { caseForm, drugForm } from '../forms.js';
import { openLightbox } from '../lightbox.js';
import { autosaveArea, bdi, h, icon, iconButton, picture, tint, toast } from '../ui.js';
import { topbar } from './topbar.js';

export async function drugView({ id, refresh, up }) {
  const drug = await db.get('drugs', id);
  if (!drug) return null;
  const [folder, cases] = await Promise.all([db.get('folders', drug.folderId), db.casesOf(id)]);
  const parent = folder ? `#/f/${folder.id}` : '#/';

  const edit = () => drugForm({ drug, onSaved: refresh, onDeleted: () => { up(parent); toast('حُذف الدواء'); } });
  const addCase = () => caseForm({ drugId: id, onSaved: refresh });

  const hero = h('header', { class: 'drug-hero' },
    h('button', {
      type: 'button', class: 'hero-btn', 'aria-label': drug.imageId ? 'تكبير صورة الدواء' : 'إضافة صورة الدواء',
      onclick: () => (drug.imageId ? openLightbox([{ id: drug.imageId, caption: drug.name }]) : edit()),
    }, picture(drug.imageId, 'hero-pic')),
    h('h1', {}, bdi(drug.name)),
    drug.trade && h('p', {}, bdi(`(${drug.trade})`)));

  const sections = DRUG_SECTIONS.map(({ key, title, hint }) => h('label', { class: 'card note' },
    h('span', { class: 'note-title' }, title),
    autosaveArea('drugs', drug, key, { placeholder: hint })));

  const gallery = h('section', { class: 'block' },
    h('div', { class: 'block-head' }, h('h2', {}, 'الكيسات والصور الإضافية'),
      cases.length > 0 && h('button', { type: 'button', class: 'link', onclick: addCase }, icon('plus'), 'إضافة')),
    cases.length
      ? h('div', { class: 'cases' }, cases.map((c) => caseCard(c, refresh)))
      : h('button', { type: 'button', class: 'add-card wide', onclick: addCase }, icon('plus'), 'كيس أو وصفة أو صورة بديل تجاري'));

  return {
    title: drug.name,
    node: tint(h('div', { class: 'page narrow' },
      topbar({ onBack: () => up(parent) }, iconButton('edit', 'تعديل الاسم والصورة', edit)),
      hero, h('div', { class: 'notes' }, sections), gallery), folder?.color ?? DEFAULT_COLOR),
  };
}

function caseCard(c, refresh) {
  const kind = CASE_KINDS.find((k) => k.value === c.kind)?.label ?? CASE_KINDS[0].label;
  const caption = c.title || c.text || kind;
  const photos = c.imageIds.map((id) => ({ id, caption }));
  return h('article', { class: 'card case' },
    h('div', { class: 'case-head' },
      h('div', {}, h('span', { class: 'kind' }, kind), c.title && h('h3', {}, bdi(c.title))),
      iconButton('edit', 'تعديل', () => caseForm({ record: c, onSaved: refresh }))),
    c.text && h('p', { class: 'case-text', dir: 'auto' }, c.text),
    photos.length > 0 && h('div', { class: 'thumbs' }, photos.map((p, i) =>
      h('button', { type: 'button', class: 'thumb', 'aria-label': `تكبير الصورة ${i + 1}`, onclick: () => openLightbox(photos, i) }, picture(p.id, 'thumb-pic')))));
}
