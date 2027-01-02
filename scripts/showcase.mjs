// Export the built page for offline design reviews. Device cards work without remote photos.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const content = path => readFileSync('dist' + path, 'utf8');
const embed = (path, mime) => 'data:' + mime + ';base64,' + readFileSync('dist' + path).toString('base64');
const notices = ['@fontsource-variable/google-sans-flex', 'lucide-react']
  .map(pkg => readFileSync('node_modules/' + pkg + '/LICENSE','utf8'))
  .concat(content('/licenses/material-symbols.txt')).join('\n');

mkdirSync('../../showcase', {recursive: true});
for (const [source, output] of [['/index.html','Synkaeon.html'], ['/downloads/index.html','Downloads.html']]) {
  const page = content(source)
    .replace(/<link rel="preload"[^>]*>/g, '')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) => '<style>' + content(href) + '</style>')
    .replaceAll('/icon.svg', embed('/icon.svg', 'image/svg+xml'))
    .replace(/\s+srcSet="[^"]*"/gi, '')
    .replace(/\/_astro\/[\w.-]+\.woff2/g, path => embed(path, 'font/woff2'))
    .replace(/\/_astro\/[\w.-]+\.webp/g, path => embed(path, 'image/webp'))
    .replaceAll('href="/downloads/', 'href="Downloads.html')
    .replace(/href="\/(?=#|")/g, 'href="Synkaeon.html');
  if (page.includes('/_astro/')) throw Error(output + ' still needs external assets.');
  writeFileSync('../../showcase/' + output, page + '\n<!--\n' + notices.replaceAll('--', '- -') + '\n-->\n');
}
