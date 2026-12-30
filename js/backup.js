/** تصدير واستيراد نسخة احتياطية كاملة (JSON يشمل الصور). */
import { DEFAULT_COLOR, DRUG_SECTIONS, CASE_KINDS, ROOT } from './config.js';
import { all, get } from './db.js';

const FORMAT = 'saydaliyati-backup';
const FORMAT_VERSION = 1;
const LAST_KEY = 'saydaliyati:last-backup';

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Builds the backup file piece by piece, reading one image at a time to spare memory. */
export async function createBackup() {
  const [folders, drugs, cases] = await Promise.all([all('folders'), all('drugs'), all('cases')]);
  const head = JSON.stringify({
    format: FORMAT, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), folders, drugs, cases,
  });
  const imageIds = [
    ...folders.map((f) => f.coverId), ...drugs.map((d) => d.imageId), ...cases.flatMap((c) => c.imageIds),
  ].filter(Boolean);

  const parts = [head.slice(0, -1), ',"images":['];
  let first = true;
  for (const id of imageIds) {
    const image = await get('images', id);
    if (!image) continue;
    const src = await toDataUrl(new Blob([image.data], { type: image.type }));
    parts.push(new Blob([(first ? '' : ',') + JSON.stringify({ id, src })]));
    first = false;
  }
  parts.push(']}');

  const day = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
  return new File(parts, `saydaliyati-${day}.json`, { type: 'application/json' });
}

/* ---------- Validation: a backup is outside data, so nothing is trusted ---------- */

const text = (v) => (typeof v === 'string' ? v : '');
const time = (v) => (Number.isFinite(v) ? v : Date.now());
const idOrNull = (v) => (typeof v === 'string' && v ? v : null);
const rows = (v) => (Array.isArray(v) ? v.filter((r) => r && idOrNull(r.id)) : []);
const base = (r) => ({ id: r.id, createdAt: time(r.createdAt), updatedAt: time(r.updatedAt) });

function readImage({ id, src }) {
  const match = /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(text(src));
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { id, type: match[1], data: bytes.buffer };
}

/** Parses a backup file into clean records, or throws an Arabic message. */
export async function readBackup(file) {
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('الملف تالف أو ليس بصيغة JSON.');
  }
  if (raw?.format !== FORMAT) throw new Error('هذا الملف ليس نسخة احتياطية من «صيدليتي».');
  if (raw.version > FORMAT_VERSION) throw new Error('النسخة أُنشئت بإصدار أحدث. حدّث التطبيق ثم أعد المحاولة.');

  try {
    return {
      folders: rows(raw.folders).map((r) => ({
        ...base(r),
        parentId: idOrNull(r.parentId) ?? ROOT,
        title: text(r.title) || 'بدون اسم',
        subtitle: text(r.subtitle),
        color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : DEFAULT_COLOR,
        coverId: idOrNull(r.coverId),
        note: text(r.note),
      })),
      drugs: rows(raw.drugs).map((r) => ({
        ...base(r),
        folderId: text(r.folderId),
        name: text(r.name) || 'بدون اسم',
        trade: text(r.trade),
        imageId: idOrNull(r.imageId),
        ...Object.fromEntries(DRUG_SECTIONS.map(({ key }) => [key, text(r[key])])),
      })),
      cases: rows(raw.cases).map((r) => ({
        ...base(r),
        drugId: text(r.drugId),
        kind: CASE_KINDS.some((k) => k.value === r.kind) ? r.kind : CASE_KINDS[0].value,
        title: text(r.title),
        text: text(r.text),
        imageIds: Array.isArray(r.imageIds) ? r.imageIds.filter(idOrNull) : [],
      })),
      images: rows(raw.images).map(readImage).filter(Boolean),
    };
  } catch {
    throw new Error('بعض الصور داخل الملف تالفة، ولم يُستورد شيء.');
  }
}

/* ---------- Reminder ---------- */

export const markBackedUp = () => { try { localStorage.setItem(LAST_KEY, Date.now()); } catch { /* private mode */ } };

/** @returns {number|null} timestamp of the last export on this device */
export function lastBackup() {
  try { return Number(localStorage.getItem(LAST_KEY)) || null; } catch { return null; }
}
