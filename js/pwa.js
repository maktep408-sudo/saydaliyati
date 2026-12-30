/** التثبيت، التحديثات، وطلب التخزين الدائم. */
import { flush, toast } from './ui.js';

let deferredPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
addEventListener('appinstalled', () => { deferredPrompt = null; });

/** @returns {'installed'|'ready'|'ios'|'manual'} */
export function installState() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'installed';
  if (deferredPrompt) return 'ready';
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent)
    || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return ios ? 'ios' : 'manual';
}

export async function promptInstall() {
  await deferredPrompt?.prompt();
  deferredPrompt = null; // a prompt can only be used once
}

export async function startPwa() {
  // Ask the browser not to evict our data when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});

  if (!('serviceWorker' in navigator)) return;
  try {
    const hadWorker = Boolean(navigator.serviceWorker.controller);
    const registration = await navigator.serviceWorker.register('./sw.js');

    const offer = (worker) => toast('يتوفر تحديث للتطبيق', {
      label: 'تحديث', sticky: true, run: async () => { await flush(); worker.postMessage('activate'); },
    });
    if (registration.waiting && hadWorker) offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });

    // Reload once the new version takes over (not on the very first install).
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', async () => {
      if (!hadWorker || reloading) return;
      reloading = true;
      await flush();
      location.reload();
    });

    document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => {}); });
  } catch (error) {
    console.warn('Service worker unavailable', error); // the app still works online
  }
}
