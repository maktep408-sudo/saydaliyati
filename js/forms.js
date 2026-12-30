/** نماذج الإضافة والتعديل: نظام/عائلة، دواء، وكيس. */
import { CASE_KINDS, DEFAULT_COLOR, DRUG_SECTIONS, IMAGE_SIZE, PALETTE, ROOT } from './config.js';
import * as db from './db.js';
import { compress, toUrl, urlFor } from './images.js';
import {
  capsule, confirmDelete, count, errorText, field, growArea, h, icon, iconButton, pickFiles, sheet, toast,
} from './ui.js';

/* ---------- Building blocks ---------- */

/**
 * Single image picker. Nothing is written until the form is saved;
 * `result()` returns the field value plus the image changes for db.save.
 */
function imageField(currentId, maxSide, label) {
  let id = currentId ?? null;
  let fresh = null;
  let work = Promise.resolve();
  const note = h('span', { class: 'pick-note' });
  const preview = h('span', { class: 'pick-preview' });
  const removeBtn = h('button', { type: 'button', class: 'link danger-text', onclick: () => { id = fresh = null; draw(); } }, 'إزالة');

  const paint = (url) => preview.replaceChildren(url ? h('img', { src: url, alt: '' }) : icon('camera'));
  function draw() {
    const has = Boolean(fresh || id);
    note.textContent = has ? 'تغيير الصورة' : label;
    removeBtn.hidden = !has;
    if (fresh) paint(toUrl(fresh));
    else { paint(null); if (id) urlFor(id).then((url) => { if (id && !fresh) paint(url); }); }
  }
  const choose = () => pickFiles({}, ([file]) => {
    note.textContent = 'يجهّز الصورة…';
    work = compress(file, maxSide).then(
      (record) => { fresh = record; draw(); },
      (error) => { draw(); note.textContent = errorText(error); },
    );
  });
  draw();

  return {
    el: h('div', { class: 'pick' }, h('button', { type: 'button', class: 'pick-btn', onclick: choose }, preview, note), removeBtn),
    async result() {
      await work;
      const value = fresh?.id ?? id;
      return { value, add: fresh ? [fresh] : [], remove: currentId && currentId !== value ? [currentId] : [] };
    },
  };
}

function colorField(value) {
  const name = 'color';
  const preset = PALETTE.some((c) => c.value === value.toUpperCase());
  const custom = h('input', { type: 'color', value, 'aria-label': 'لون مخصص', oninput: () => { customRadio.checked = true; } });
  const customRadio = h('input', { type: 'radio', name, value: 'custom', checked: !preset, 'aria-label': 'استخدام اللون المخصص' });
  const el = h('fieldset', { class: 'field colors' }, h('legend', {}, 'اللون'), h('div', { class: 'swatches' },
    PALETTE.map((c) => {
      const dot = h('span', { class: 'dot' });
      dot.style.background = c.value;
      return h('label', { class: 'swatch', title: c.name },
        h('input', { type: 'radio', name, value: c.value, checked: preset && c.value === value.toUpperCase(), 'aria-label': c.name }), dot);
    }),
    h('label', { class: 'swatch custom', title: 'لون مخصص' }, customRadio, custom)));
  return {
    el,
    value: () => { const v = el.querySelector('input:checked').value; return v === 'custom' ? custom.value : v; },
  };
}

/** Folder chooser, indented by depth. `exclude` hides a folder and its subtree. */
async function folderSelect(selected, { exclude, allowRoot } = {}) {
  const folders = await db.all('folders');
  const hidden = exclude ? db.subtree(folders, exclude) : new Set();
  const options = allowRoot ? [h('option', { value: ROOT }, 'نظام رئيسي')] : [];
  const walk = (parentId, depth) => {
    for (const f of folders.filter((x) => x.parentId === parentId && !hidden.has(x.id))) {
      options.push(h('option', { value: f.id }, `${'\u00A0\u00A0\u00A0'.repeat(depth)}${f.title}`));
      walk(f.id, depth + 1);
    }
  };
  walk(ROOT, 0);
  const select = h('select', {}, options);
  select.value = selected;
  return select;
}

const required = (input, message) => {
  const value = input.value.trim();
  if (!value) { input.focus(); throw new Error(message); }
  return value;
};

/* ---------- System / family ---------- */

export async function folderForm({ folder = null, parentId = ROOT, parentColor = DEFAULT_COLOR, onSaved, onDeleted }) {
  const noun = (folder?.parentId ?? parentId) === ROOT ? 'نظام' : 'عائلة';
  const title = h('input', { type: 'text', dir: 'auto', value: folder?.title ?? '', maxLength: 80, placeholder: noun === 'نظام' ? 'مثال: الجهاز الهضمي' : 'مثال: PPIs', autocomplete: 'off' });
  const subtitle = h('input', { type: 'text', dir: 'auto', value: folder?.subtitle ?? '', maxLength: 120, placeholder: 'اختياري', autocomplete: 'off' });
  const cover = imageField(folder?.coverId, IMAGE_SIZE.cover, 'إضافة صورة غلاف');
  const color = colorField(folder?.color ?? parentColor);
  const place = folder && await folderSelect(folder.parentId, { exclude: folder.id, allowRoot: true });

  const askDelete = async () => {
    const inside = await db.folderContents(folder.id);
    confirmDelete({
      title: `حذف «${folder.title}»؟`,
      message: inside.folders || inside.drugs
        ? `سيُحذف معه كل ما بداخله (${count(inside.folders, 'family')}، ${count(inside.drugs, 'drug')}) مع الكيسات والصور. لا يمكن التراجع.`
        : 'لا يمكن التراجع عن الحذف.',
      run: () => db.removeFolder(folder.id),
      after: async () => { await close(); onDeleted(); },
    });
  };

  const close = sheet({
    title: folder ? `تعديل ${noun === 'نظام' ? 'النظام' : 'العائلة'}` : `${noun} ${noun === 'نظام' ? 'جديد' : 'جديدة'}`,
    body: [field('الاسم', title), field('وصف قصير', subtitle), cover.el, color.el, place && field('المكان', place)],
    submit: folder ? 'حفظ التعديل' : `إضافة ال${noun}`,
    footer: folder && h('button', { type: 'button', class: 'btn quiet danger-text', onclick: askDelete }, 'حذف'),
    async onSubmit() {
      const name = required(title, 'اكتب الاسم أولاً.');
      const image = await cover.result();
      return db.save('folders', folder?.id ?? null, {
        title: name, subtitle: subtitle.value.trim(), color: color.value(), coverId: image.value,
        parentId: place ? place.value : parentId, ...(!folder && { note: '' }),
      }, image);
    },
    after: onSaved,
  });
  if (!folder) title.focus();
}

/* ---------- Drug (quick add) ---------- */

export async function drugForm({ drug = null, folderId, onSaved, onDeleted }) {
  const name = h('input', { type: 'text', dir: 'auto', value: drug?.name ?? '', maxLength: 120, placeholder: 'مثال: Omeprazole', autocomplete: 'off', autocapitalize: 'words', spellcheck: false });
  const trade = h('input', { type: 'text', dir: 'auto', value: drug?.trade ?? '', maxLength: 120, placeholder: 'اختياري، مثال: Losec', autocomplete: 'off', autocapitalize: 'words', spellcheck: false });
  const photo = imageField(drug?.imageId, IMAGE_SIZE.drug, 'إضافة صورة الدواء');
  const place = drug && await folderSelect(drug.folderId);

  const askDelete = () => confirmDelete({
    title: `حذف «${drug.name}»؟`,
    message: 'ستُحذف معه ملاحظاته وكيساته وصوره. لا يمكن التراجع.',
    run: () => db.removeDrug(drug.id),
    after: async () => { await close(); onDeleted(); },
  });

  const close = sheet({
    title: drug ? 'تعديل الدواء' : 'دواء جديد',
    body: [field('الاسم العلمي', name), field('الاسم التجاري', trade), photo.el, place && field('المكان', place)],
    submit: drug ? 'حفظ التعديل' : 'إضافة الدواء',
    footer: drug && h('button', { type: 'button', class: 'btn quiet danger-text', onclick: askDelete }, 'حذف'),
    async onSubmit() {
      const value = required(name, 'اكتب اسم الدواء أولاً.');
      const image = await photo.result();
      const blank = drug ? {} : Object.fromEntries(DRUG_SECTIONS.map(({ key }) => [key, '']));
      return db.save('drugs', drug?.id ?? null, {
        ...blank, name: value, trade: trade.value.trim(), imageId: image.value, folderId: place ? place.value : folderId,
      }, image);
    },
    after: onSaved,
  });
  if (!drug) name.focus();
}

/* ---------- Clinical case / prescription / brand image ---------- */

export function caseForm({ record = null, drugId, onSaved }) {
  const title = h('input', { type: 'text', dir: 'auto', value: record?.title ?? '', maxLength: 120, placeholder: 'اختياري', autocomplete: 'off' });
  const { wrap, area } = growArea({ value: record?.text ?? '', placeholder: 'وصف الحالة، سبب الصرف، أو ملاحظتك على الصورة', className: 'tall' });
  const kinds = h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'النوع' }, CASE_KINDS.map((k) =>
    h('label', {}, h('input', { type: 'radio', name: 'kind', value: k.value, checked: k.value === (record?.kind ?? CASE_KINDS[0].value) }), h('span', {}, k.label))));

  let photos = (record?.imageIds ?? []).map((id) => ({ id }));
  let work = Promise.resolve();
  const note = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const strip = h('div', { class: 'thumbs' });
  const draw = () => {
    strip.replaceChildren(...photos.map((p) => {
      const tile = h('div', { class: 'thumb' }, capsule(),
        iconButton('close', 'إزالة الصورة', () => { photos = photos.filter((x) => x !== p); draw(); }));
      Promise.resolve(p.fresh ? (p.url ??= toUrl(p.fresh)) : urlFor(p.id))
        .then((url) => url && tile.firstChild.replaceWith(h('img', { src: url, alt: '' })));
      return tile;
    }), h('button', { type: 'button', class: 'thumb add', 'aria-label': 'إضافة صور', onclick: choose }, icon('camera')));
  };
  const choose = () => pickFiles({ multiple: true }, (files) => {
    work = work.then(async () => {
      let problem = '';
      for (const [i, file] of files.entries()) {
        note.textContent = `يجهّز الصورة ${i + 1} من ${files.length}…`;
        try {
          const fresh = await compress(file, IMAGE_SIZE.case);
          photos.push({ id: fresh.id, fresh });
          draw();
        } catch (error) { problem = errorText(error); }
      }
      note.textContent = problem;
    });
  });
  draw();

  const close = sheet({
    title: record ? 'تعديل' : 'إضافة كيس أو صورة',
    body: [kinds, field('العنوان', title), field('الملاحظات', wrap), h('div', { class: 'field' }, h('span', {}, 'الصور'), strip, note)],
    submit: record ? 'حفظ التعديل' : 'إضافة',
    footer: record && h('button', {
      type: 'button', class: 'btn quiet danger-text',
      onclick: () => confirmDelete({
        title: 'حذف هذه الإضافة؟', message: 'ستُحذف مع صورها. لا يمكن التراجع.',
        run: () => db.removeCase(record.id),
        after: async () => { await close(); toast('حُذفت'); onSaved(); },
      }),
    }, 'حذف'),
    async onSubmit() {
      await work;
      const text = area.value.trim();
      if (!text && !title.value.trim() && !photos.length) throw new Error('أضف ملاحظة أو صورة على الأقل.');
      const kept = new Set(photos.map((p) => p.id));
      return db.save('cases', record?.id ?? null, {
        drugId: record?.drugId ?? drugId, kind: kinds.querySelector('input:checked').value,
        title: title.value.trim(), text, imageIds: [...kept],
      }, {
        add: photos.filter((p) => p.fresh).map((p) => p.fresh),
        remove: (record?.imageIds ?? []).filter((id) => !kept.has(id)),
      });
    },
    after: onSaved,
  });
}
