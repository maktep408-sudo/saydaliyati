import { h, iconButton } from '../ui.js';

/** Sticky bar: back, autosave status, page actions. */
export const topbar = ({ onBack }, ...actions) => h('div', { class: 'topbar' },
  iconButton('back', 'رجوع', onBack),
  h('span', { id: 'save-status', role: 'status' }),
  ...actions);
