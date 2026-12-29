const all = <T extends HTMLElement = HTMLElement>(selector: string) =>
  [...document.querySelectorAll<T>(selector)];
const items = all<HTMLAnchorElement>('[data-code]');
const views = all<HTMLAnchorElement>('[data-view]');
const releases = all('article[data-device]');
const picker = document.querySelector<HTMLSelectElement>('.mobile-picker select')!;
const search = document.querySelector<HTMLInputElement>('.device-search input')!;
const preview = document.querySelector<HTMLDialogElement>('#file-preview')!;

// Hash routes work in both the hosted and offline catalogue, including Back/Forward.
function route(code: string, view: string) {
  return '#' + code + (view === 'latest' ? '' : '/' + view);
}
function showRelease() {
  const [device, tab] = location.hash.slice(1).split('/');
  const active = releases.find(item => item.dataset.device === device) ?? releases[0];
  const view = views.find(link => link.dataset.view === tab) ?? views[0];
  const code = active.dataset.device!;
  if (preview.open) preview.close();
  picker.value = code;
  for (const link of items) {
    link.href = route(link.dataset.code!, view.dataset.view!);
    link.ariaCurrent = link.dataset.code === code ? 'true' : null;
  }
  for (const link of views) {
    link.href = route(code, link.dataset.view!);
    link.ariaCurrent = link === view ? 'page' : null;
  }
  for (const release of releases) release.hidden = release !== active;
  for (const panel of active.querySelectorAll<HTMLElement>('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== view.dataset.view;
  }
  const title = active.dataset.name + ' · ' + view.textContent!.trim();
  document.title = title + ' — Synkaeon Downloads (demo)';
  document.getElementById('current-view')!.textContent = title;
}

picker.addEventListener('change', () => {
  const view = views.find(link => link.ariaCurrent === 'page')!;
  location.hash = route(picker.value, view.dataset.view!);
});
window.addEventListener('hashchange', showRelease);
showRelease();

search.addEventListener('input', () => {
  const term = search.value.toLowerCase().trim();
  for (const option of items) {
    option.hidden = ![option.textContent, option.dataset.alias].join(' ').toLowerCase().includes(term);
  }
  document.querySelector<HTMLElement>('.no-match')!.hidden = items.some(item => !item.hidden);
});

for (const button of all('[data-file]')) {
  button.addEventListener('click', () => {
    const file = button.dataset;
    preview.querySelector('strong')!.textContent = file.file!;
    preview.querySelector('small')!.textContent =
      releases.find(item => !item.hidden)!.dataset.name + ' · ' + file.size;
    for (const hash of preview.querySelectorAll<HTMLElement>('[data-hash]')) {
      hash.textContent = file[hash.dataset.hash!]!;
    }
    preview.showModal();
  });
}

let timeout: number;
function resetFeedback() {
  clearTimeout(timeout);
  for (const node of all('.copy-status')) node.textContent = '';
  for (const button of all('.copied')) button.classList.remove('copied');
}
preview.addEventListener('close', resetFeedback);
for (const button of all('.copy-hash')) {
  button.addEventListener('click', async () => {
    const code = button.parentElement!.querySelector('code')!;
    const status = button.closest('dialog, main')!.querySelector(':scope > .copy-status')!;
    resetFeedback();
    try {
      await navigator.clipboard.writeText(code.textContent!);
      button.classList.add('copied');
      status.textContent = code.dataset.hash === 'md5' ? 'Sample MD5 copied' : 'Sample SHA-256 copied';
    } catch {
      const selection = window.getSelection();
      selection?.selectAllChildren(code);
      status.textContent = 'Checksum selected. Use Copy to save it.';
    }
    timeout = window.setTimeout(resetFeedback, 2200);
  });
}
