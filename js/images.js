/** ضغط الصور عبر Canvas وعرضها من IndexedDB. */
import { IMAGE_QUALITY } from './config.js';
import { get, newId } from './db.js';

/** Decodes a file. <img> applies EXIF rotation, so phone photos stay upright. */
async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('تعذّر فتح هذه الصورة. جرّب صورة بصيغة JPG أو PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const encode = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, IMAGE_QUALITY));

/**
 * Resizes and compresses a picked file.
 * @returns {Promise<{id: string, type: string, data: ArrayBuffer}>} a record for the `images` store
 */
export async function compress(file, maxSide) {
  const img = await decode(file);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // WebP keeps transparency. Safari cannot encode it and hands back a PNG,
  // in which case we flatten onto white and use JPEG.
  let blob = await encode(canvas, 'image/webp');
  if (blob?.type !== 'image/webp') {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    blob = await encode(canvas, 'image/jpeg');
  }
  canvas.width = canvas.height = 0; // iOS frees canvas memory only this way
  if (!blob) throw new Error('تعذّر ضغط هذه الصورة.');
  return { id: newId(), type: blob.type, data: await blob.arrayBuffer() };
}

export const toUrl = (record) => URL.createObjectURL(new Blob([record.data], { type: record.type }));

/* ---------- Object URL cache, released on every page change ---------- */

const cache = new Map();

/** @returns {Promise<string|null>} */
export function urlFor(id) {
  if (!id) return Promise.resolve(null);
  if (!cache.has(id)) cache.set(id, get('images', id).then((record) => (record ? toUrl(record) : null)));
  return cache.get(id);
}

export function releaseUrls() {
  for (const pending of cache.values()) pending.then((url) => url && URL.revokeObjectURL(url), () => {});
  cache.clear();
}
