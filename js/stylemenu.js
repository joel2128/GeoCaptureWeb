// A small list of map styles that opens over a map, so one tap picks any of them.
import { settings as S, set } from './settings.js';
import { MAP_STYLES, styleOf } from './tiles.js';

let menu = null;
export function openStyleMenu(anchor, onPick) {
  closeStyleMenu();
  menu = document.createElement('div');
  menu.className = 'styleMenu';
  MAP_STYLES.forEach((m) => {
    const b = document.createElement('button');
    b.textContent = m.label; b.classList.toggle('on', m.key === styleOf().key);
    b.onclick = (e) => { e.stopPropagation(); set({ mapStyle: m.key }); closeStyleMenu(); onPick(styleOf()); };
    menu.append(b);
  });
  anchor.closest('.pmBox').append(menu);
  setTimeout(() => document.addEventListener('click', closeStyleMenu, { once: true }), 0);
}
export function closeStyleMenu() { menu?.remove(); menu = null; }
