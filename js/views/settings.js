/** الإعدادات: النسخ الاحتياطي، التثبيت، والتخزين. */
import { APP_VERSION } from '../config.js';
import * as db from '../db.js';
import { createBackup, lastBackup, markBackedUp, readBackup } from '../backup.js';
import { installState, promptInstall } from '../pwa.js';
import { count, errorText, h, pickFiles, sheet, toast } from '../ui.js';
import { topbar } from './topbar.js';

/** Wrapped in LTR isolates so the unit stays after the number in Arabic text. */
const size = (bytes) => `\u2066${bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`}\u2069`;
const date = (t) => new Intl.DateTimeFormat('ar-u-nu-latn', { dateStyle: 'long', timeStyle: 'short' }).format(t);

export async function settingsView({ refresh, up }) {
  const [n, usage, kept] = await Promise.all([
    db.counts(),
    navigator.storage?.estimate?.().then((e) => e.usage, () => null),
    navigator.storage?.persisted?.().catch(() => false),
  ]);
  const lastText = () => (lastBackup() ? `آخر نسخة: ${date(lastBackup())}` : 'لم تُصدّر أي نسخة بعد.');
  const lastLine = h('p', { class: 'small' }, lastText());

  const exportBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => working(exportBtn, 'يجهّز النسخة…', exportFlow) }, 'تصدير نسخة');
  const importBtn = h('button', {
    type: 'button', class: 'btn',
    onclick: () => pickFiles({ accept: '.json,application/json' }, ([file]) => working(importBtn, 'يقرأ الملف…', () => importFlow(file))),
  }, 'استيراد نسخة');

  async function exportFlow() {
    const file = await createBackup();
    const done = () => { markBackedUp(); lastLine.textContent = lastText(); };
    // A second tap is needed on purpose: browsers only allow saving or sharing
    // straight after a touch, and building a large file can take too long.
    const url = URL.createObjectURL(file);
    const canShare = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] });
    sheet({
      title: 'النسخة جاهزة',
      body: [
        h('p', { class: 'muted' }, `${file.name}، بحجم ${size(file.size)}. احفظها خارج هذا الجهاز، في Google Drive أو iCloud مثلاً.`),
        h('div', { class: 'row' },
          canShare && h('button', { type: 'button', class: 'btn primary', onclick: () => navigator.share({ files: [file] }).then(done, () => {}) }, 'مشاركة أو حفظ'),
          h('a', { class: canShare ? 'btn' : 'btn primary', href: url, download: file.name, onclick: done }, 'تنزيل الملف')),
      ],
    });
  }

  async function importFlow(file) {
    const data = await readBackup(file);
    const mode = (value, title, text, checked) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'mode', value, checked }), h('span', {}, h('strong', {}, title), h('small', {}, text)));
    const choices = h('div', { class: 'choices' },
      mode('merge', 'دمج مع الموجود', 'لا يُحذف شيء، وعند التكرار تبقى النسخة الأحدث.', true),
      mode('replace', 'استبدال كل شيء', 'تُحذف البيانات الحالية من هذا الجهاز نهائياً ثم تُستعاد النسخة.', false));
    sheet({
      title: 'استيراد النسخة',
      body: [h('p', { class: 'muted' }, `في الملف: ${count(data.drugs.length, 'drug')}، ${count(data.cases.length, 'case')}، ${count(data.images.length, 'image')}.`), choices],
      submit: 'استيراد',
      onSubmit: () => db.importAll(data, { replace: choices.querySelector('input:checked').value === 'replace' }),
      after: () => { up('#/'); toast('اكتمل الاستيراد'); },
    });
  }

  async function working(button, label, task) {
    const text = button.textContent;
    button.disabled = true;
    button.textContent = label;
    try { await task(); } catch (error) { toast(errorText(error)); } finally { button.disabled = false; button.textContent = text; }
  }

  const row = (label, value) => h('div', { class: 'stat' }, h('dt', {}, label), h('dd', {}, value));

  return {
    title: 'الإعدادات',
    node: h('div', { class: 'page narrow' },
      topbar({ onBack: () => up('#/') }),
      h('h1', { class: 'page-title' }, 'الإعدادات'),
      h('section', { class: 'card panel' },
        h('h2', {}, 'النسخ الاحتياطي'),
        h('p', { class: 'muted' }, 'بياناتك محفوظة على هذا الجهاز فقط. حذف التطبيق أو مسح بيانات المتصفح يحذفها، والنسخة الاحتياطية تعيدها كاملة مع الصور.'),
        lastLine,
        h('div', { class: 'row' }, exportBtn, importBtn)),
      installPanel(refresh),
      h('section', { class: 'card panel' },
        h('h2', {}, 'التخزين'),
        h('dl', {}, row('الأدوية', n.drugs), row('الكيسات', n.cases), row('الصور', n.images),
          usage != null && row('المساحة المستخدمة', size(usage)),
          row('حماية من الحذف التلقائي', kept ? 'مفعّلة' : 'غير مفعّلة')),
        !kept && h('p', { class: 'muted small' }, 'تثبيت التطبيق على الشاشة الرئيسية يساعد المتصفح على تفعيل الحماية.')),
      h('p', { class: 'muted small version' }, `الإصدار ${APP_VERSION}`)),
  };
}

function installPanel(refresh) {
  const state = installState();
  if (state === 'installed') return null;
  return h('section', { class: 'card panel' },
    h('h2', {}, 'تثبيت التطبيق'),
    state === 'ready' && [
      h('p', { class: 'muted' }, 'يفتح كتطبيق مستقل ويعمل دون إنترنت.'),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: async () => { await promptInstall(); refresh(); } }, 'تثبيت على الجهاز')),
    ],
    state === 'ios' && [
      h('p', { class: 'muted' }, 'افتح الموقع في Safari، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».'),
      h('p', { class: 'small' }, 'ثبّته قبل إدخال بياناتك: على iPhone بيانات التطبيق المثبّت منفصلة عن بيانات Safari. إن كنت قد أدخلت بيانات هنا، صدّر نسخة ثم استوردها داخل التطبيق.'),
    ],
    state === 'manual' && h('p', { class: 'muted' }, 'من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'));
}
