// The OTA files need a direct link for the Updater. Visitors get the page of the file.
export const pageLink = (url: string) =>
  url.replace(/^https:\/\/pixeldrain\.com\/api\/file\/(\w+).*$/, 'https://pixeldrain.com/u/$1');

export function mirrorLink(value: unknown, primary: string): string | undefined {
  if (typeof value !== 'string') return;
  const link = value.trim();
  if (!/^https:\/\/[^/]/i.test(link) || /[\s\\]/.test(link)) return;
  const mirror = URL.parse(link);
  if (!mirror || mirror.username || mirror.password) return;

  // Compare the public destinations, including equivalent Pixeldrain API and page URLs.
  const destination = (url: URL) => pageLink(url.href.split('#')[0]);
  const original = URL.parse(primary);
  if (original && destination(mirror) === destination(original)) return;
  return link;
}
