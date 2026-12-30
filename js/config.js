/**
 * إعدادات التطبيق الثابتة. أغلب التعديلات المستقبلية تبدأ من هنا:
 * إضافة قسم جديد لصفحة الدواء، لون جديد، أو نوع جديد من الحالات.
 */

/** Shown in settings. Keep in step with VERSION in sw.js. */
export const APP_VERSION = '1.0.0';

/** Value of `parentId` for top-level systems (null cannot be indexed by IndexedDB). */
export const ROOT = 'root';

export const DEFAULT_COLOR = '#5EC8F2';

export const PALETTE = [
  { value: '#5EC8F2', name: 'سماوي' },
  { value: '#4ADE9C', name: 'أخضر' },
  { value: '#FFC24B', name: 'أصفر' },
  { value: '#FF8A5C', name: 'برتقالي' },
  { value: '#FF6B81', name: 'أحمر' },
  { value: '#F58AD0', name: 'وردي' },
  { value: '#B69CFF', name: 'بنفسجي' },
  { value: '#8FA8FF', name: 'أزرق' },
];

/**
 * Free-form text sections of a drug page. `key` is the field name stored in
 * IndexedDB, so never rename an existing key; add new entries freely.
 */
export const DRUG_SECTIONS = [
  { key: 'mechanism', title: 'آلية العمل', hint: 'كيف يعمل الدواء؟' },
  { key: 'uses', title: 'الاستخدامات والجرعات', hint: 'دواعي الاستعمال، الجرعة، وطريقة الأخذ' },
  { key: 'interactions', title: 'التداخلات والمحاذير', hint: 'التداخلات الدوائية وموانع الاستعمال' },
  { key: 'notes', title: 'ملاحظاتي الحرة بالتدريب', hint: 'ما تعلّمته اليوم في الصيدلية' },
];

export const CASE_KINDS = [
  { value: 'case', label: 'كيس' },
  { value: 'rx', label: 'وصفة' },
  { value: 'brand', label: 'بديل تجاري' },
];

/** Longest image side in pixels after compression. */
export const IMAGE_SIZE = { drug: 900, cover: 1200, case: 1800 };
export const IMAGE_QUALITY = 0.82;

/** Offered on an empty home screen. */
export const STARTER_SYSTEMS = [
  { title: 'الجهاز الهضمي', subtitle: 'GIT', color: '#FFC24B' },
  { title: 'المضادات الحيوية', subtitle: 'Antibiotics', color: '#4ADE9C' },
  { title: 'القلب والأوعية', subtitle: 'CVS', color: '#FF6B81' },
];

/** Remind about backups after this many days. */
export const BACKUP_REMINDER_DAYS = 14;
