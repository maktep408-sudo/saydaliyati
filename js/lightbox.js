/** عارض الصور بملء الشاشة: تكبير بإصبعين، نقر مزدوج، سحب، وتنقّل. */
import { urlFor } from './images.js';
import { h, iconButton, openOverlay } from './ui.js';

const MAX_ZOOM = 6;
const SWIPE = 60;

/** @param {{id: string, caption?: string}[]} items */
export function openLightbox(items, start = 0) {
  let index = start;
  let scale = 1, x = 0, y = 0;

  const img = h('img', { draggable: false, alt: '' });
  const stage = h('div', { class: 'lb-stage' }, img);
  const caption = h('p', { class: 'lb-caption', dir: 'auto' });
  const counter = h('span', { class: 'lb-count' });
  const many = items.length > 1;
  const dialog = h('dialog', { class: 'lightbox', 'aria-label': 'عرض الصورة' },
    stage,
    h('div', { class: 'lb-bar' }, iconButton('close', 'إغلاق', () => close()), counter),
    many && iconButton('back', 'السابقة', () => go(-1), { className: 'icon-btn lb-prev' }),
    many && iconButton('next', 'التالية', () => go(1), { className: 'icon-btn lb-next' }),
    caption);

  const paint = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; };

  /** Keeps the picture from being dragged out of view. */
  function clamp() {
    const limitX = Math.max(0, (img.offsetWidth * scale - stage.clientWidth) / 2);
    const limitY = Math.max(0, (img.offsetHeight * scale - stage.clientHeight) / 2);
    x = Math.min(limitX, Math.max(-limitX, x));
    y = Math.min(limitY, Math.max(-limitY, y));
  }

  /** Zooms so that the point under the finger stays put. */
  function zoomTo(next, clientX, clientY) {
    next = Math.min(MAX_ZOOM, Math.max(1, next));
    const box = stage.getBoundingClientRect();
    const px = clientX - box.left - box.width / 2;
    const py = clientY - box.top - box.height / 2;
    x = px - (px - x) * (next / scale);
    y = py - (py - y) * (next / scale);
    scale = next;
    clamp();
    paint();
  }

  async function show() {
    const current = index;
    const item = items[current];
    scale = 1; x = y = 0;
    paint();
    caption.textContent = item.caption ?? '';
    counter.textContent = many ? `${current + 1} / ${items.length}` : '';
    const url = await urlFor(item.id);
    if (current !== index) return;
    if (url) { img.src = url; img.alt = item.caption || 'صورة'; } else caption.textContent = 'الصورة غير موجودة.';
  }

  const go = (step) => { index = (index + step + items.length) % items.length; show(); };

  /* Gestures */
  const pointers = new Map();
  let startX = 0, startY = 0, swipeX = 0, moved = false, pinched = false, lastTap = null;
  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { startX = e.clientX; startY = e.clientY; swipeX = 0; moved = pinched = false; } else pinched = true;
  });

  stage.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    if (pointers.size === 2) {
      const before = spread();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...pointers.values()];
      zoomTo(scale * (spread() / (before || 1)), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) moved = true;
    if (scale > 1) {
      x += e.clientX - last.x;
      y += e.clientY - last.y;
      clamp();
      paint();
    } else if (many && !pinched) {
      swipeX = e.clientX - startX;
      img.style.transform = `translateX(${swipeX}px)`;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });

  const release = (e) => {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    if (scale === 1 && Math.abs(swipeX) > SWIPE && !pinched) go(swipeX > 0 ? 1 : -1); // RTL order
    else paint();
    swipeX = 0;
    if (moved || pinched || e.type === 'pointercancel') { lastTap = null; return; }
    const near = lastTap && e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
    if (near) zoomTo(scale > 1 ? 1 : 2.5, e.clientX, e.clientY);
    lastTap = near ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomTo(scale * Math.exp(-e.deltaY / 400), e.clientX, e.clientY);
  }, { passive: false });
  dialog.addEventListener('keydown', (e) => {
    if (many && e.key === 'ArrowLeft') go(1);
    if (many && e.key === 'ArrowRight') go(-1);
  });

  const close = openOverlay(dialog);
  show();
}
