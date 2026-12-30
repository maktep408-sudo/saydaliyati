/** نقطة البداية: التوجيه بين الصفحات (#/ ، #/f/ID ، #/d/ID ، #/settings). */
import { releaseUrls } from './images.js';
import { startPwa } from './pwa.js';
import { dropAllOverlays, errorText, flush, h } from './ui.js';
import { drugView } from './views/drug.js';
import { folderView } from './views/folder.js';
import { homeView } from './views/home.js';
import { settingsView } from './views/settings.js';

const main = document.getElementById('app');
const views = { '': homeView, f: folderView, d: drugView, settings: settingsView };

/* ---------- Scroll memory: each history entry gets a key ---------- */

history.scrollRestoration = 'manual';
const scrolls = new Map();
let entryKey = null;
let from = null;
addEventListener('scroll', () => { if (entryKey) scrolls.set(entryKey, scrollY); }, { passive: true });

/** Marks a new history entry with a scroll key and the page it was opened from. */
function tagEntry() {
  if (!history.state?.key) history.replaceState({ key: crypto.randomUUID?.() ?? String(Math.random()), from }, '');
  from = location.hash || '#/';
}

/** Goes to the parent page, using real Back when that is where we came from. */
function up(parent) {
  if (history.state?.from === parent) { history.back(); return; }
  from = history.state?.from ?? null; // the replaced entry keeps its origin
  location.replace(parent);
}

let turn = 0;
async function render({ keepScroll = false } = {}) {
  const mine = ++turn;
  await flush(); // never read stale data after typing
  const [name = '', id = ''] = location.hash.replace(/^#\/?/, '').split('/');
  let view;
  releaseUrls();
  try {
    view = await (views[name] ?? homeView)({ id, up, refresh: () => render({ keepScroll: true }) });
    view ??= message('هذه الصفحة لم تعد موجودة', 'ربما حُذفت أو نُقلت.');
  } catch (error) {
    view = message('تعذّر فتح البيانات', `${errorText(error)} إن كنت في وضع التصفح الخاص، افتح التطبيق في نافذة عادية.`);
  }
  if (mine !== turn) return;

  const y = keepScroll ? scrollY : scrolls.get(history.state?.key) ?? 0;
  entryKey = null; // ignore scroll events caused by swapping the page
  document.title = view.title === 'صيدليتي' ? view.title : `${view.title} | صيدليتي`;
  main.replaceChildren(view.node);
  if (!keepScroll) main.focus({ preventScroll: true });
  scrollTo(0, y);

  entryKey = history.state?.key;
}

const message = (title, text) => ({
  title,
  node: h('div', { class: 'page' }, h('section', { class: 'empty' }, h('h2', {}, title), h('p', { class: 'muted' }, text),
    h('a', { class: 'btn', href: '#/' }, 'العودة للرئيسية'))),
});

addEventListener('hashchange', () => {
  dropAllOverlays();
  entryKey = null;
  tagEntry();
  render();
});

tagEntry();
render();
startPwa();
