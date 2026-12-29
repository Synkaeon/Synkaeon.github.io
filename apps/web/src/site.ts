const root = document.documentElement;
const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const toggle = get('.mode-button');
const colors = document.querySelectorAll<HTMLInputElement>('.swatches input');

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem('synk:' + key);
    else localStorage.setItem('synk:' + key, value);
  } catch { /* Private storage can be unavailable. */ }
}

const systemLight = matchMedia('(prefers-color-scheme: light)');
const systemMode = () => systemLight.matches ? 'light' : 'dark';

function syncMode() {
  if (!root.hasAttribute('data-manual-mode')) root.dataset.mode = systemMode();
  const label = root.dataset.mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
}

syncMode();
systemLight.addEventListener('change', syncMode);
toggle.addEventListener('click', () => {
  const next = root.dataset.mode === 'light' ? 'dark' : 'light';
  // Switching back to the current system color also restores automatic changes.
  const manual = next !== systemMode();
  root.toggleAttribute('data-manual-mode', manual);
  root.dataset.mode = next;
  store('mode', manual ? next : null);
  syncMode();
});

function setColor(value: string) {
  root.dataset.color = value;
  colors.forEach(input => { input.checked = input.value === value; });
}
setColor(root.dataset.color!);
colors.forEach(input => input.addEventListener('change', () => {
  setColor(input.value);
  store('color', input.value);
}));

document.querySelectorAll<HTMLElement>('.lab-phones').forEach(lab => {
  // Reuse the hero markup in the lab only when the visitor approaches it.
  function renderLab() {
    if (!lab.firstChild) lab.append(get('.scene .phones').cloneNode(true));
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      renderLab();
      observer.disconnect();
    }, { rootMargin: '240px' });
    observer.observe(lab);
  } else renderLab();

  const allowMotion = matchMedia('(prefers-reduced-motion: no-preference)');
  allowMotion.addEventListener('change', () => {
    if (!allowMotion.matches) lab.getAnimations({ subtree: true }).forEach(effect => effect.cancel());
  });
  document.querySelectorAll<HTMLInputElement>('.segments input').forEach(input => {
    const apply = () => { root.dataset[input.name] = input.value; };
    if (input.checked) apply();
    input.addEventListener('change', () => {
      apply();
      if (!allowMotion.matches) return;
      const preview = lab.querySelector(input.name === 'clock' ? '.lock-content' : '.tiles');
      preview?.animate([
        { translate: '0 4px' },
        { translate: '0 0' }
      ], { duration: 180, easing: 'ease-out' });
    });
  });
});

const nav = get('nav');
const menu = get('.menu-toggle');
const community = get<HTMLDetailsElement>('.community');
function setMenu(open: boolean) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('expanded', open);
  if (!open) community.open = false;
}
menu.addEventListener('click', event => {
  const opening = !nav.classList.contains('expanded');
  setMenu(opening);
  if (opening && event.detail === 0) get('nav a').focus();
});
document.addEventListener('focusin', event => {
  if (!(event.target instanceof Element)) return;
  if (!community.contains(event.target)) community.open = false;
  if (!nav.contains(event.target) && !menu.contains(event.target)) setMenu(false);
});
document.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  if (!community.contains(e.target)) community.open = false;
  const link = e.target.closest<HTMLAnchorElement>('a');
  if (link || !e.target.closest('.site-head')) setMenu(false);

  // Two different links can point at the same fragment. Revisit it even when
  // the browser coalesces consecutive smooth scrolls to the same destination.
  if (link?.hash && link.href === location.href && !e.defaultPrevented &&
      !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
    const section = document.getElementById(link.hash.slice(1));
    if (section) {
      e.preventDefault();
      requestAnimationFrame(() => section.scrollIntoView());
    }
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (community.open) {
    community.open = false;
    get('summary').focus();
  } else if (nav.classList.contains('expanded')) {
    setMenu(false);
    menu.focus();
  }
});

document.querySelectorAll<HTMLElement>('[data-dialog]').forEach(trigger => {
  trigger.addEventListener('click', event => {
    event.preventDefault();
    get<HTMLDialogElement>('#'+trigger.dataset.dialog).showModal();
  });
});
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
  });
});

// Only enhance decoration. Unknown hardware gets the same content and controls.
const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)');
function updateEffects() {
  const capable = !device.connection?.saveData && (device.deviceMemory ?? 4) >= 4 && device.hardwareConcurrency >= 4;
  root.classList.toggle('effects', capable && motion.matches);
}
updateEffects();
motion.addEventListener('change', updateEffects);
