const all = <T extends HTMLElement = HTMLElement>(selector: string) =>
  [...document.querySelectorAll<T>(selector)];
const items = all<HTMLAnchorElement>('[data-code]');
const views = all<HTMLAnchorElement>('[data-view]');
const viewLinks = document.querySelector<HTMLElement>('.view-links')!;
const releases = all('article[data-device]');
const picker = document.querySelector<HTMLElement>('.device-picker')!;
const browser = document.querySelector<HTMLElement>('.build-browser')!;
const unavailable = document.querySelector<HTMLElement>('.unavailable')!;
const search = document.querySelector<HTMLInputElement>('.device-search input')!;
const vendorButtons = all<HTMLButtonElement>('.vendor-chip');
const vendorFilter = document.querySelector<HTMLElement>('.vendor-filter')!;
const results = document.querySelector<HTMLElement>('.picker-options')!;
const noMatch = document.querySelector<HTMLElement>('.no-match')!;
const allowMotion = matchMedia('(prefers-reduced-motion: no-preference)');
const catalogueTitle = document.title;
let activeVendor = '';

for (const image of all<HTMLImageElement>('.device-art')) {
  if (image.complete) {
    image.hidden = !image.naturalWidth;
    continue;
  }
  image.classList.add('loading');
  image.addEventListener('load', () => image.classList.remove('loading'), { once: true });
  image.addEventListener('error', () => { image.hidden = true; }, { once: true });
}

// Keep device links usable in the hosted and offline catalogues, including Back/Forward.
function showRelease() {
  const hash = location.hash.slice(1);
  const [device, tab] = hash.split('/');
  const previous = releases.find(item => !item.hidden);
  const active = releases.find(item => item.dataset.device === device);
  const catalogue = !hash || hash === 'home' || hash === 'content';
  picker.hidden = !!active;
  browser.hidden = !active;
  unavailable.hidden = catalogue || !!active;
  for (const release of releases) release.hidden = release !== active;

  // A missing or unknown codename must never expose another device's files.
  if (!active) {
    document.title = catalogue ? catalogueTitle : 'No build available: Synkaeon Downloads';
    if (previous && !hash) {
      const card = items.find(item => item.dataset.code === previous.dataset.device);
      card?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    return;
  }

  const code = active.dataset.device!;
  const view = views.find(link => link.dataset.view === tab) ?? views[0];
  browser.querySelector('.current-model')!.textContent = active.dataset.name!;
  browser.querySelector('.current-code')!.textContent = code;
  viewLinks.style.setProperty('--tab-index', String(views.indexOf(view)));
  for (const link of views) {
    const key = link.dataset.view!;
    link.href = '#' + code + (key === 'latest' ? '' : '/' + key);
    link.ariaCurrent = link === view ? 'page' : null;
  }
  for (const panel of active.querySelectorAll<HTMLElement>('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== view.dataset.view;
  }
  const title = active.dataset.name + ' · ' + view.textContent!.trim();
  document.title = title + ': Synkaeon Downloads';
  document.getElementById('current-view')!.textContent = title;
  if (previous !== active) {
    browser.querySelector('h1')!.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

window.addEventListener('hashchange', showRelease);
showRelease();

// Skip and back-to-top links scroll within a release without replacing its device hash.
for (const link of all<HTMLAnchorElement>('.skip, .back-top')) {
  link.addEventListener('click', event => {
    if (browser.hidden || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const target = link.hash === '#content' ? browser.querySelector('h1')! : document.querySelector<HTMLElement>('header .brand')!;
    target.focus({ preventScroll: true });
    document.getElementById(link.hash.slice(1))!.scrollIntoView();
  });
}

function filterDevices() {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let count = 0;
  let changed = false;
  for (const option of items) {
    const matchesVendor = !activeVendor || option.dataset.vendor === activeVendor;
    const hidden = !matchesVendor || !terms.every(term => option.dataset.search!.includes(term));
    if (option.hidden !== hidden) {
      option.hidden = hidden;
      changed = true;
    }
    if (!hidden) count++;
  }
  noMatch.hidden = count > 0;
  if (changed && !picker.hidden && allowMotion.matches) {
    (count ? results : noMatch).animate([{ opacity: .7 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
  }
  document.getElementById('result-count')!.textContent = count === 1 ? '1 device' : count + ' devices';
}

function updateVendorEdges() {
  const { scrollLeft, scrollWidth, clientWidth } = vendorFilter;
  vendorFilter.classList.toggle('can-scroll-left', scrollLeft > 1);
  vendorFilter.classList.toggle('can-scroll-right', scrollWidth - clientWidth - scrollLeft > 1);
}

vendorFilter.addEventListener('scroll', updateVendorEdges);
new ResizeObserver(updateVendorEdges).observe(vendorFilter);
document.fonts.ready.then(updateVendorEdges);

function selectVendor(vendor: string) {
  activeVendor = vendor;
  for (const button of vendorButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.vendor === vendor));
  }
  filterDevices();
  if (vendorFilter.scrollWidth > vendorFilter.clientWidth) {
    // Only move the filter row, leaving the page at its current scroll position.
    const chip = vendorFilter.querySelector('[aria-pressed=true]')!.getBoundingClientRect();
    const row = vendorFilter.getBoundingClientRect();
    if (chip.left < row.left + 22 || chip.right > row.right - 22) {
      vendorFilter.scrollBy({
        left: chip.left - row.left + (chip.width - row.width) / 2,
        behavior: allowMotion.matches ? 'smooth' : 'instant',
      });
    }
  }
}

search.addEventListener('input', filterDevices);
for (const button of vendorButtons) {
  button.addEventListener('click', () => selectVendor(button.dataset.vendor!));
}
function clearFilters() {
  search.value = '';
  selectVendor('');
}
noMatch.querySelector('button')!.addEventListener('click', () => {
  clearFilters();
  search.focus();
});
browser.querySelector('.all-devices')!.addEventListener('click', clearFilters);

const copyStatus = document.querySelector<HTMLElement>('.copy-status')!;
let timeout: number;
let copyAttempt = 0;
function resetFeedback() {
  // A pending clipboard permission prompt may outlive the current device or tab.
  copyAttempt++;
  clearTimeout(timeout);
  copyStatus.textContent = '';
  for (const button of all('.copied')) button.classList.remove('copied');
}
window.addEventListener('hashchange', resetFeedback);
for (const button of all('.copy-hash')) {
  button.addEventListener('click', async () => {
    const code = button.parentElement!.querySelector('code')!;
    resetFeedback();
    const attempt = copyAttempt;
    try {
      await navigator.clipboard.writeText(code.textContent!);
      if (attempt !== copyAttempt) return;
      button.classList.add('copied');
      copyStatus.textContent = code.dataset.hash === 'md5' ? 'MD5 copied' : 'SHA-256 copied';
    } catch {
      if (attempt !== copyAttempt) return;
      const selection = window.getSelection();
      selection?.selectAllChildren(code);
      copyStatus.textContent = 'Checksum selected. Use Copy to save it.';
    }
    timeout = window.setTimeout(resetFeedback, 2200);
  });
}
