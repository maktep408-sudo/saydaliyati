/** صفحة نظام أو عائلة: ملاحظة مثبتة، عائلات فرعية، وأدوية. */
import { ROOT } from '../config.js';
import * as db from '../db.js';
import { drugForm, folderForm } from '../forms.js';
import { autosaveArea, bdi, h, icon, iconButton, picture, tint, toast } from '../ui.js';
import { topbar } from './topbar.js';

export async function folderView({ id, refresh, up }) {
  const path = await db.pathOf(id);
  const folder = path.at(-1);
  if (!folder) return null;
  const [families, drugs] = await Promise.all([db.foldersIn(id), db.drugsIn(id)]);
  const parent = folder.parentId === ROOT ? '#/' : `#/f/${folder.parentId}`;

  const addFamily = () => folderForm({ parentId: id, parentColor: folder.color, onSaved: refresh });
  const addDrug = () => drugForm({ folderId: id, onSaved: async () => { await refresh(); toast('أُضيف الدواء'); } });
  const edit = () => folderForm({ folder, onSaved: refresh, onDeleted: () => { up(parent); toast('حُذف'); } });

  const node = h('div', { class: 'page' },
    topbar({ onBack: () => up(parent) }, iconButton('edit', 'تعديل', edit)),
    folder.coverId && picture(folder.coverId, 'banner'),
    h('header', { class: 'folder-head' },
      path.length > 1 && h('nav', { class: 'crumbs', 'aria-label': 'المسار' },
        path.slice(0, -1).map((f) => h('a', { href: `#/f/${f.id}` }, bdi(f.title)))),
      h('h1', {}, bdi(folder.title)),
      folder.subtitle && h('p', { class: 'muted' }, bdi(folder.subtitle))),

    h('label', { class: 'card pinned' },
      h('span', { class: 'pinned-title' }, icon('pin'), 'ملاحظة المجموعة'),
      autosaveArea('folders', folder, 'note', { placeholder: 'اكتب الآلية العامة أو القواعد المشتركة لهذه المجموعة' })),

    section('العائلات', 'عائلة جديدة', addFamily, families.length > 0 && h('div', { class: 'rows' }, families.map(familyCard))),
    section('الأدوية', 'دواء جديد', addDrug, drugs.length > 0 && h('div', { class: 'grid drugs' }, drugs.map(drugCard))));

  return { title: folder.title, node: tint(node, folder.color) };
}

const section = (title, action, onAdd, content) => h('section', { class: 'block' },
  h('div', { class: 'block-head' }, h('h2', {}, title),
    content && h('button', { type: 'button', class: 'link', onclick: onAdd }, icon('plus'), action)),
  content || h('button', { type: 'button', class: 'add-card wide', onclick: onAdd }, icon('plus'), action));

const familyCard = (f) => tint(h('a', { class: 'card row-card', href: `#/f/${f.id}` },
  picture(f.coverId, 'row-pic'),
  h('div', { class: 'row-text' }, h('h3', {}, bdi(f.title)), f.subtitle && h('p', {}, bdi(f.subtitle))),
  icon('next')), f.color);

/** Deliberately bare: scientific name, (trade name), picture. */
const drugCard = (d) => h('a', { class: 'card drug', href: `#/d/${d.id}` },
  h('h3', {}, bdi(d.name)),
  d.trade && h('p', {}, bdi(`(${d.trade})`)),
  picture(d.imageId, 'drug-pic'));
