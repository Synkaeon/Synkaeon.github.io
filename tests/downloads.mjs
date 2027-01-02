import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { androidVersion } from '../src/android.ts';
import { mirrorLink } from '../src/download-links.ts';

const otaDir = process.env.OTA_DIR ?? 'ota';
const pictures = 'https://raw.githubusercontent.com/Synkaeon/OTA/cnb/images/';

// Exercise the real image URLs without depending on GitHub when a checkout is present.
async function routePictures(page, missing) {
  await page.route(pictures + '*.webp', route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    if (file === missing) return route.fulfill({ status: 404 });
    if (existsSync(join(otaDir, 'images'))) return route.fulfill({ path: join(otaDir, 'images', file) });
    return route.continue();
  });
}

const visibleCodes = page => page.locator('.picker-options a:visible')
  .evaluateAll(links => links.map(link => link.dataset.code));

const sharedWidths = page => page.evaluate(async () => {
  await document.fonts.ready;
  return [...document.querySelectorAll('.site-head,.site-head .brand,.head-actions,footer,.footer-links')]
    .map(element => [element.offsetLeft, element.offsetWidth]);
});

async function checkTabLayout(page) {
  const measure = () => page.evaluate(() => {
    const bounds = selector => {
      const { x, y, width } = document.querySelector(selector).getBoundingClientRect();
      return [x, y, width];
    };
    return {
      heading: bounds('.build-browser h1'),
      tabs: bounds('.view-links'),
      content: bounds('article:not([hidden]) [data-panel]:not([hidden])'),
      footer: document.querySelector('footer').offsetTop,
    };
  });
  const { footer, ...start } = await measure();
  for (const view of ['recovery', 'archive', 'changelog', 'latest']) {
    await page.click('[data-view=' + view + ']');
    await page.waitForSelector('[data-panel=' + view + ']:visible');
    const { footer: bottom, ...position } = await measure();
    assert.deepEqual(position, start, 'Release layout shifted on ' + view);
    if (view === 'changelog') assert.ok(bottom >= footer, 'Long notes can extend the page');
    else assert.equal(bottom, footer, 'Footer shifted on ' + view + ' at ' + page.viewportSize().width);
  }
}

async function checkLayout(page, width, columns) {
  await page.setViewportSize({ width, height: 844 });
  const overflow = await page.evaluate(() => [...document.querySelectorAll(
    '.site-head,.catalogue,.build-browser,.build-browser h1,.view-links,.view-links a,.rom-actions,.checksums,.checksums code,' +
    '.device-picker,.picker-controls,.device-search,.vendor-filter,.picker-options,.device-card,.card-details,.card-heading,.file-list,footer'
  )].filter(el => el.scrollWidth > el.clientWidth + 1 &&
    !(el.matches('.vendor-filter') && innerWidth <= 980 && getComputedStyle(el).overflowX === 'auto'))
    .map(el => el.className));
  assert.deepEqual(overflow, [], 'Overflow at ' + width + ': ' + overflow.join(', '));
  if (columns) {
    if (width <= 980) {
      const rows = await page.locator('.vendor-chip').evaluateAll(chips => new Set(chips.map(c => c.offsetTop)).size);
      assert.equal(rows, 1, 'Single brand row at ' + width);
    }
    const firstRow = await page.locator('.device-card:visible').evaluateAll(cards =>
      cards.filter(el => el.offsetTop === cards[0].offsetTop).length);
    assert.equal(firstRow, columns, 'Card grid at ' + width);
    const layout = await page.locator('.device-card:visible').evaluateAll(cards => cards.map(card => {
      const art = card.querySelector('.device-art').getBoundingClientRect();
      const title = card.querySelector('h2').getBoundingClientRect();
      return {
        horizontal: art.width > 0 && art.right <= title.left && art.bottom <= card.getBoundingClientRect().bottom,
        divider: card.querySelector('.card-details').offsetTop,
      };
    }));
    for (const [i, card] of layout.entries()) {
      assert.ok(card.horizontal, 'Device artwork should sit to the left of the model at ' + width);
      assert.equal(card.divider, layout[i - i % columns].divider, 'Aligned card details at ' + width);
    }
  }
}

async function checkBuildPhoto(page) {
  const desktop = page.viewportSize().width >= 1024;
  const release = page.locator('article[data-device]:visible');
  const image = release.locator('img.device-art');
  assert.equal(await image.isVisible(), desktop);
  if (!desktop) return;
  await image.evaluate(img => img.decode());
  const photo = await image.boundingBox();
  const panel = await release.locator('[data-panel]:visible').boundingBox();
  assert.ok(photo.width > 200 && photo.x + photo.width <= panel.x, 'Selected phone to the left of release details');
  assert.ok(Math.abs(photo.y - panel.y) <= 1, 'Photo and release panel start together');
}

// When a checkout is available, check the actual file destinations without requesting them.
function checkOtaData(code, maintainer, rom, mirrors, recovery, filenames) {
  if (!existsSync(join(otaDir, 'devices'))) return; // Build used the HTTP source.
  const read = folder => JSON.parse(readFileSync(join(otaDir, folder, code + '.json'), 'utf8')).response[0];
  const profile = read('devices');
  const build = read('builds');
  const publicLink = url => url.replace(/^https:\/\/pixeldrain\.com\/api\/file\/(\w+).*$/, 'https://pixeldrain.com/u/$1');
  assert.equal(maintainer, profile.maintainer?.trim() || 'Not listed', code);
  assert.equal(rom, publicLink(build.download), code + ' ROM');
  const mirror = mirrorLink(build.download_2, build.download);
  assert.deepEqual(mirrors, mirror ? [['Mirror', mirror]] : [], code + ' optional mirror');
  const images = [...(profile.initial_installation_images ?? []), ...(profile.extra_images ?? [])];
  assert.deepEqual(filenames, images, code + ' preserves listed files even without download links');
  const expected = images.filter(image => profile.image_links?.[image]?.startsWith('https:'))
    .map(image => ['Download ' + image, publicLink(profile.image_links[image])]);
  assert.deepEqual(recovery, expected, code + ' recovery images');
}

export async function checkDownloads(browser, url, audit) {
  const primary = 'https://pixeldrain.com/api/file/example?download';
  const alternate = 'https://mirror.example.org/rom.zip?id=123&key=a%2Bb';
  assert.equal(mirrorLink('  ' + alternate + '  ', primary), alternate);
  assert.equal(mirrorLink('https://MIRROR.example.org:443/rom.zip?id=123&key=a%2Bb#top', alternate), undefined);
  for (const value of [
    undefined, null, 42, [], '', '  ', 'not a URL', '/file', 'javascript:void(0)',
    'http://mirror.example.org', 'https://', 'https://user:pass@example.org/rom.zip',
    primary, 'https://pixeldrain.com/u/example',
  ]) {
    assert.equal(mirrorLink(value, primary), undefined, 'Ignore invalid or duplicate mirrors');
  }
  assert.equal(androidVersion('Synkaeon-17.0-20270101-creek-1.0-Official.zip'), '17');
  assert.equal(androidVersion('Synkaeon-18.1-20280101-example-2.0-Official.zip'), '18.1');
  assert.equal(androidVersion('Synkaeon-19-20290101-example-3.0-Official.zip'), '19');
  assert.equal(androidVersion('Synkaeon-20270101-creek-1.0-Official.zip'), undefined);
  assert.equal(androidVersion('other.zip'), undefined);
  const page = await browser.newPage({viewport: {width: 1536, height: 900}, colorScheme: 'light'});
  page.setDefaultTimeout(4500);
  const errors = [];
  function monitor(target) {
    target.on('pageerror', error => errors.push(error.message));
    target.on('download', file => errors.push('Unexpected download: ' + file.suggestedFilename()));
    target.on('popup', () => errors.push('Unexpected new tab'));
    target.on('request', req => {
      const resource = new URL(req.url());
      if ((req.isNavigationRequest() && resource.origin !== new URL(url).origin) || /\.(zip|img)$/i.test(resource.pathname))
        errors.push('Unexpected file request or navigation to ' + resource.origin);
    });
  }
  monitor(page);
  await routePictures(page);
  // Exercise copy buttons without changing the developer's clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value: {
      writeText: async text => { window.copiedText = text; },
    }});
  });
  await page.goto(url);
  const desktopWidths = await sharedWidths(page);
  assert.equal(await page.locator('nav a[href="/downloads/"]').innerText(), 'Downloads');
  await page.getByRole('link', { name: 'Get Synkaeon', exact: true }).click();
  await page.waitForURL(new URL('downloads/', url).href);
  assert.equal(await page.locator('nav [aria-current="page"]').innerText(), 'Downloads');
  assert.equal(await page.locator('a[href$="#devices"]').count(), 0);
  await page.waitForSelector('.picker-options [data-code=marble]');
  assert.equal(await page.locator('.rom-actions a:visible, .file-action:visible, .view-links:visible, .unavailable:visible').count(), 0);
  assert.deepEqual(await sharedWidths(page), desktopWidths, 'Shared desktop navigation and footer');
  await audit(page, 'device catalogue');
  for (const [width, columns] of [
    [2560, 3], [1920, 3], [1536, 3], [1440, 3], [1280, 3], [1161, 3], [1152, 3],
    [1120, 3], [1119, 2], [1060, 2], [1024, 2], [980, 2], [901, 2], [841, 2], [840, 2],
    [768, 2], [740, 2], [739, 1], [720, 1], [620, 1], [445, 1], [412, 1], [390, 1], [360, 1], [320, 1],
  ]) {
    await checkLayout(page, width, columns);
  }
  await page.setViewportSize({width: 1366, height: 768});
  await page.locator('.device-card img.device-art').evaluateAll(images => Promise.all(images.map(img => img.decode())));
  assert.equal(await page.getByText('Image credits', { exact: true }).count(), 0);
  assert.equal(await page.locator('.card-details svg, .view-links svg').count(), 0);
  const releases = await page.locator('article[data-device]').evaluateAll(articles =>
    articles.map(el => ({ code: el.dataset.device, name: el.dataset.name })));
  const alphabetical = releases.toSorted((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }));
  const expectedCodes = alphabetical.map(device => device.code);
  assert.deepEqual(await visibleCodes(page), expectedCodes);
  assert.equal(await page.locator('#result-count').innerText(), expectedCodes.length + ' devices');
  for (const {code, name} of releases) {
    const card = page.locator('[data-code="' + code + '"]');
    const release = page.locator('[data-device="' + code + '"]');
    assert.equal(await card.getAttribute('href'), '#' + code);
    const picture = card.locator('img.device-art');
    assert.equal(await picture.getAttribute('src'), pictures + encodeURIComponent(code) + '.webp');
    assert.equal(await release.locator('img.device-art').getAttribute('src'), await picture.getAttribute('src'));
    assert.ok(await picture.isVisible(), code + ' photo');
    assert.equal(await card.locator('h2').innerText(), name);
    assert.equal(await card.locator('.card-code').innerText(), code);
    assert.deepEqual(await card.locator('dt').allTextContents(), ['Maintainer', 'Latest build']);
    const [maintainer, date] = await card.locator('dd').allTextContents();
    assert.ok(maintainer.trim());
    assert.equal(date, await release.locator('.build-date').textContent());
    const version = androidVersion(await release.locator('.verify p').textContent());
    const label = release.locator('.android-version');
    assert.deepEqual(await label.allTextContents(), version ? ['Android ' + version] : []);
    assert.equal(await label.locator('svg[aria-hidden=true]').count(), version ? 1 : 0);
    assert.match(date, /^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
    const rom = await release.locator('.rom-action').getAttribute('href');
    const mirrors = await release.locator('.mirror-action').evaluateAll(links =>
      links.map(link => [link.textContent.trim(), link.getAttribute('href')]));
    const recovery = await release.locator('.file-action').evaluateAll(links =>
      links.map(link => [link.getAttribute('aria-label'), link.getAttribute('href')]));
    const panel = release.locator('[data-panel=recovery]');
    const files = await panel.locator('li > div').evaluateAll(rows => rows.map(row => row.firstChild.textContent.trim()));
    if (files.length) assert.equal(await panel.locator('.empty').count(), 0);
    else {
      const message = panel.locator('.empty');
      const support = await message.locator('a').count() ? ' Ask in the release thread if you need a hand.' : '';
      assert.equal((await message.textContent()).trim(), 'Recovery is not available at the moment.' + support);
    }
    checkOtaData(code, maintainer, rom, mirrors, recovery, files);
  }
  const vendorNames = await page.locator('.vendor-chip').evaluateAll(buttons => buttons.map(b => b.dataset.vendor || 'All'));
  assert.equal(vendorNames[0], 'All');
  const cardVendors = await page.locator('.device-card').evaluateAll(cards => cards.map(card => card.dataset.vendor));
  assert.deepEqual(vendorNames.slice(1).sort(), [...new Set(cardVendors)].sort(), 'One filter per active vendor');
  for (const chip of await page.locator('.vendor-chip').all()) {
    const vendor = await chip.getAttribute('data-vendor');
    const count = vendor ? await page.locator('.device-card[data-vendor="' + vendor + '"]').count() : releases.length;
    assert.equal(await chip.locator('span').innerText(), String(count));
  }
  await page.click('.vendor-chip[data-vendor=Xiaomi]');
  assert.equal(await page.locator('.vendor-chip[data-vendor=Xiaomi]').getAttribute('aria-pressed'), 'true');
  const xiaomiCodes = await visibleCodes(page);
  assert.ok(xiaomiCodes.includes('marble'));
  assert.ok(!xiaomiCodes.includes('mona'));
  await page.fill('.device-search input', 'POCO F5');
  assert.deepEqual(await visibleCodes(page), ['marble']);
  assert.equal(await page.locator('#result-count').innerText(), '1 device');
  await page.click('.vendor-chip[data-vendor=Motorola]');
  assert.equal(await page.locator('.picker-options a:visible').count(), 0);
  await page.fill('.device-search input', '');
  const motorolaCodes = await page.locator('.picker-options [data-code]').evaluateAll(links =>
    links.filter(link => link.dataset.vendor === 'Motorola').map(link => link.dataset.code));
  assert.deepEqual(await visibleCodes(page), motorolaCodes);
  assert.ok(motorolaCodes.includes('mona'));
  await page.click('.vendor-chip[data-vendor=""]');
  assert.equal(await page.locator('.vendor-chip[data-vendor=""]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await visibleCodes(page), expectedCodes);
  for (const [code, name] of Object.entries({
    marble: 'POCO F5', mona: 'Moto G Stylus (2025)', mumba: 'Moto G57 Power',
    munch: 'POCO F4', myron: 'POCO F8 Ultra', S666LN: 'itel RS4',
  })) {
    assert.equal(await page.locator('[data-device='+code+']').getAttribute('data-name'), name);
    assert.equal(await page.locator('[data-code='+code+']').getAttribute('href'), '#'+code);
  }
  assert.match(await page.locator('[data-code=myron] .model-alias').textContent(), /REDMI K90 Pro Max/);
  // OTA now lists Redmi 15 as an alias of POCO M7 4G. Older profiles just say "15".
  const creekCard = page.locator('[data-code=creek]');
  const creekName = await creekCard.locator('h2').innerText();
  if (creekName === 'POCO M7 4G') {
    assert.equal(await creekCard.locator('.model-alias').innerText(), 'REDMI 15 4G');
    assert.equal(await creekCard.getAttribute('data-vendor'), 'Xiaomi');
  } else {
    assert.equal(creekName, 'Redmi 15');
    assert.equal(await creekCard.getAttribute('data-vendor'), 'Redmi');
  }
  for (const query of ['Redmi 15', '15', 'CREek', '  redmi    15 creek  ']) {
    await page.fill('.device-search input', query);
    assert.deepEqual(await visibleCodes(page), ['creek']);
  }
  await page.locator('[data-code=creek]').press('Enter');
  await page.waitForSelector('[data-device=creek] .rom-action');
  assert.equal(await page.locator('.current-model').textContent(), creekName);
  assert.equal(await page.locator('.current-code').textContent(), 'creek');
  assert.equal(await page.locator('[data-view=recovery]').getAttribute('href'), '#creek/recovery');
  assert.ok(await page.locator('.build-browser h1:focus').count());
  await page.goBack();
  await page.waitForSelector('[data-code=creek]:focus');
  assert.deepEqual(await visibleCodes(page), ['creek']);
  await page.goForward();
  await page.waitForSelector('[data-device=creek] .rom-action');
  await page.click('.all-devices');
  await page.waitForSelector('.device-search input');
  assert.deepEqual(await visibleCodes(page), expectedCodes);
  await page.waitForFunction(() => scrollY === 0);
  await page.fill('.device-search input', 'motorola edge 40');
  assert.deepEqual(await visibleCodes(page), ['lyriq']);
  await page.fill('.device-search input', '');
  await page.goto(new URL('downloads/#mumba/recovery', url).href);
  await page.waitForSelector('[data-device=mumba] [data-panel=recovery]');
  assert.equal(await page.locator('.current-code').textContent(), 'mumba');
  await checkBuildPhoto(page);
  await page.click('.back-top');
  assert.equal(new URL(page.url()).hash, '#mumba/recovery');
  await page.goto(new URL('downloads/', url).href);
  await page.waitForSelector('[data-code=marble]');
  for (const hash of ['raphael', 'venus/recovery', 'unknown', '/latest']) {
    await page.goto(new URL('downloads/#'+hash, url).href);
    await page.waitForSelector('.unavailable');
    assert.equal(await page.locator('.rom-actions a:visible, .file-action:visible, .view-links:visible').count(), 0);
  }
  await page.click('[data-code=S666LN]');
  await page.waitForSelector('[data-device=S666LN] .rom-action');
  assert.equal(await page.locator('.current-model').textContent(), 'itel RS4');
  await page.goBack();
  await page.waitForSelector('.unavailable');
  assert.equal(await page.locator('.rom-actions a:visible').count(), 0);
  await page.goForward();
  await page.waitForSelector('[data-device=S666LN] .rom-action');
  await page.click('.all-devices');
  await page.click('.picker-options [data-code=marble]');
  await page.waitForSelector('[data-device=marble] [data-panel=latest]');
  assert.equal(await page.locator('[data-view=recovery]').getAttribute('href'), '#marble/recovery');
  assert.equal(await page.locator('.rom-action:visible').count(), 1);
  assert.equal(await page.locator('.swatches').count(),0);
  await page.evaluate(()=>document.fonts.ready);
  await audit(page, 'downloads');
  await checkBuildPhoto(page);
  await checkTabLayout(page);
  // The catalogue links straight to the OTA host, but nothing auto-downloads.
  const romLink = page.locator('[data-device=marble] .rom-action');
  assert.equal(await romLink.count(), 1);
  assert.match(await romLink.getAttribute('href') ?? '', /^https:\/\/pixeldrain\.com\//);
  assert.equal(await page.locator('.build-browser a[download]').count(),0);
  await page.context().setOffline(true);
  await page.click('.all-devices');
  // Exercise each card and its recovery tab without visiting any file host.
  for (const code of expectedCodes) {
    const card = page.locator('[data-code="' + code + '"]');
    await card.press('Enter');
    await page.waitForSelector('[data-device="' + code + '"] .rom-action');
    assert.equal(await page.locator('.current-code').textContent(), code);
    assert.equal(await page.locator('article[data-device]:visible').count(), 1);
    assert.equal(new URL(page.url()).hash, '#' + code);
    await page.click('[data-view=recovery]');
    await page.waitForSelector('[data-device="' + code + '"] [data-panel=recovery]');
    assert.equal(new URL(page.url()).hash, '#' + code + '/recovery');
    assert.equal(await page.locator('.rom-actions a:visible').count(), 0);
    await page.click('.all-devices');
    await page.waitForSelector('.device-search input');
  }
  await page.fill('.device-search input', 'unlisted');
  await page.waitForSelector('.no-match');
  assert.equal(await page.locator('#result-count').innerText(), '0 devices');
  await page.click('.no-match button');
  assert.deepEqual(await visibleCodes(page), expectedCodes);
  assert.ok(await page.locator('.device-search input:focus').count());
  await page.fill('.device-search input', 'POCO');
  // F3, F4 and F5 stay in model order even as the OTA catalogue grows.
  const pocoCodes = await visibleCodes(page);
  assert.deepEqual(pocoCodes.filter(code => ['alioth', 'munch', 'marble'].includes(code)), ['alioth', 'munch', 'marble']);
  await page.fill('.device-search input', '  POCO F5   marble ');
  assert.deepEqual(await visibleCodes(page), ['marble']);
  await page.fill('.device-search input', 'k90');
  assert.equal(await page.locator('.picker-options a:visible').count(), 1);
  await page.click('[data-code=myron]');
  await page.waitForSelector('[data-device=myron] .rom-action');
  await page.click('.all-devices');
  await page.click('[data-code=marble]');
  await page.waitForSelector('[data-device=marble] .rom-action');
  // Real checksums for the ROM zip, copied without touching the clipboard.
  for (const [hash,size] of [['sha256',64],['md5',32]]) {
    const code = page.locator('[data-device=marble] .verify [data-hash='+hash+']');
    const text = await code.textContent();
    assert.equal(text?.length, size);
    await page.locator('[data-device=marble] .verify dd:has([data-hash='+hash+']) button').click();
    assert.equal(await page.evaluate(()=>window.copiedText), text);
    assert.equal(await page.locator('.copy-status').textContent(), hash === 'md5' ? 'MD5 copied' : 'SHA-256 copied');
    assert.equal(await page.locator('.copy-hash.copied').count(), 1);
  }
  // Simulate a delayed clipboard result arriving on a different tab.
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => new Promise(resolve => { window.finishCopy = resolve; });
  });
  await page.locator('[data-device=marble] .copy-hash').first().click();
  await page.click('[data-view=recovery]');
  await page.waitForSelector('[data-device=marble] [data-panel=recovery] .file-list');
  await page.evaluate(() => window.finishCopy());
  assert.equal(await page.locator('.copy-status').textContent(), '');
  assert.equal(await page.locator('.copy-hash.copied').count(), 0);
  await page.click('[data-view=archive]');
  await page.waitForSelector('[data-device=marble] [data-panel=archive] .empty');
  await page.waitForFunction(() => {
    const tabs = document.querySelector('.view-links');
    const active = tabs.querySelector('[aria-current]');
    const marker = getComputedStyle(tabs, '::before');
    const offset = new DOMMatrix(marker.transform).m41;
    return parseFloat(marker.height) === active.offsetHeight &&
      Math.abs(offset - (active.offsetLeft - tabs.firstElementChild.offsetLeft)) < 1;
  });
  await page.click('[data-view=changelog]');
  await page.waitForSelector('.release-notes:visible');
  await page.context().setOffline(false);
  await page.goto(new URL('recovery/',url).href);
  await page.waitForSelector('[data-view=recovery][aria-current=page]');
  assert.equal(new URL(page.url()).hash, '#marble/recovery');
  await page.waitForSelector('[data-device=marble] .file-action:visible');
  await page.click('.all-devices');
  await page.click('[data-code=mumba]');
  await page.waitForSelector('[data-device=mumba] [data-panel=latest]');
  for (const width of [1440, 1280, 1024, 1023, 901, 841, 840, 768, 621, 620, 390, 320]) {
    await checkLayout(page, width);
    await checkBuildPhoto(page);
    const actions = page.locator('.rom-actions:visible');
    const main = await actions.locator('.rom-action').boundingBox();
    const secondary = actions.locator('.mirror-action');
    const hasMirror = await secondary.count() > 0;
    const mirror = hasMirror ? await secondary.boundingBox() : null;
    if (hasMirror) assert.ok(mirror, 'A configured mirror should be visible');
    if (width <= 620) {
      assert.equal(main.width, (await actions.boundingBox()).width, 'Full-width primary on mobile');
      if (mirror) {
        assert.equal(mirror.width, main.width);
        assert.ok(mirror.y >= main.y + main.height, 'Mirror below primary on mobile');
      }
    } else if (mirror) {
      assert.equal(mirror.y, main.y);
      assert.ok(mirror.x >= main.x + main.width, 'Mirror beside primary on desktop');
    }
    if (width >= 1024) {
      assert.ok(await page.locator('.checksums code:visible').evaluateAll(nodes =>
        nodes.every(code => code.clientHeight <= Math.ceil(parseFloat(getComputedStyle(code).lineHeight)))),
      'Desktop verification values fit on one line at ' + width);
    }
  }
  await page.setViewportSize({width: 1280, height: 800});
  for (const view of ['archive', 'changelog', 'recovery']) {
    await page.click('[data-view=' + view + ']');
    await page.waitForSelector('[data-panel=' + view + ']:visible');
    await checkBuildPhoto(page);
  }
  await page.setViewportSize({width: 768, height: 375});
  await page.click('.all-devices');
  await page.fill('.device-search input', 'mumba');
  await page.setViewportSize({width: 1300, height: 800});
  assert.deepEqual(await visibleCodes(page), ['mumba']);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.close();

  const phone = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true, isMobile:true, colorScheme:'dark'});
  monitor(phone);
  await routePictures(phone, 'mumba.webp');
  phone.setDefaultTimeout(4500);
  await phone.goto(url);
  const mobileWidths = await sharedWidths(phone);
  await phone.tap('.menu-toggle');
  await phone.tap('nav a[href="/downloads/"]');
  await phone.waitForURL(new URL('downloads/', url).href);
  await phone.waitForSelector('.device-search input');
  assert.deepEqual(await sharedWidths(phone), mobileWidths, 'Shared mobile navigation and footer');
  assert.equal(await phone.locator('.rom-actions a:visible, .file-action:visible').count(), 0);
  assert.deepEqual(await visibleCodes(phone), expectedCodes);
  await audit(phone, 'mobile device catalogue');
  const filters = phone.locator('.vendor-filter');
  const cardsTop = (await phone.locator('.picker-options').boundingBox()).y;
  await phone.waitForSelector('.vendor-filter.can-scroll-right:not(.can-scroll-left)');
  // Activate without Playwright scrolling the button into view for us.
  await phone.locator('.vendor-chip').last().evaluate(button => button.click());
  await phone.waitForSelector('.vendor-filter.can-scroll-left:not(.can-scroll-right)');
  assert.ok(await filters.evaluate(row =>
    row.querySelector('[aria-pressed=true]').getBoundingClientRect().right <= row.getBoundingClientRect().right + 1));
  assert.equal((await phone.locator('.picker-options').boundingBox()).y, cardsTop);
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  await phone.locator('.vendor-chip').first().evaluate(button => button.click());
  assert.equal(await filters.evaluate(row => row.scrollLeft), 0);
  await phone.emulateMedia({ reducedMotion: 'no-preference' });
  await phone.tap('.vendor-chip[data-vendor=Motorola]');
  assert.deepEqual(await visibleCodes(phone), motorolaCodes);
  // A missing photo must not hide the model or prevent selecting its build.
  await phone.locator('[data-code=mumba] img.device-art[hidden]').waitFor({ state: 'attached' });
  const missing = phone.locator('[data-code=mumba]');
  assert.ok(await missing.locator('.device-photo svg').isVisible());
  assert.equal((await missing.locator('h2').boundingBox()).x, (await phone.locator('[data-code=lyriq] h2').boundingBox()).x);
  await checkLayout(phone, 390);
  await phone.tap('[data-code=mumba]');
  await phone.waitForSelector('[data-device=mumba] [data-panel=latest]');
  await phone.setViewportSize({width: 1280, height: 800});
  await phone.locator('[data-device=mumba] img.device-art[hidden]').waitFor({ state: 'attached' });
  assert.equal(await phone.locator('.build-browser').evaluate(el => getComputedStyle(el).display), 'grid');
  assert.ok(await phone.locator('[data-device=mumba] .device-photo svg').isVisible());
  await checkTabLayout(phone);
  await phone.setViewportSize({width: 390, height: 844});
  await phone.tap('[data-view=recovery]');
  await phone.waitForSelector('[data-device=mumba] [data-panel=recovery]');
  await phone.tap('.all-devices');
  await phone.waitForSelector('.device-search input');
  assert.deepEqual(await visibleCodes(phone), expectedCodes);
  await phone.fill('.device-search input', 'note 12');
  assert.deepEqual(await visibleCodes(phone), ['marble']);
  await phone.tap('[data-code=marble]');
  await phone.waitForSelector('[data-device=marble] [data-panel=latest]');
  await checkBuildPhoto(phone);
  await checkTabLayout(phone);
  await phone.tap('[data-view=recovery]');
  await phone.waitForSelector('[data-device=marble] [data-panel=recovery]');
  assert.equal(await phone.locator('.current-model').textContent(), 'POCO F5');
  assert.equal(new URL(phone.url()).hash, '#marble/recovery');
  await phone.reload();
  await phone.waitForSelector('[data-device=marble] .file-action:visible');
  await audit(phone, 'mobile recovery');
  await phone.tap('.all-devices');
  await phone.fill('.device-search input', 'Redmi 15');
  await phone.tap('[data-code=creek]');
  await phone.waitForSelector('[data-device=creek] .rom-action');
  assert.equal(await phone.locator('.current-model').innerText(), creekName);
  await phone.goto(new URL('downloads/#unreleased',url).href);
  await phone.reload();
  await phone.waitForSelector('.unavailable');
  assert.equal(await phone.locator('.rom-actions a:visible, .file-action:visible').count(), 0);
  await phone.tap('[data-code=mona]');
  await phone.waitForSelector('[data-device=mona] .rom-action');
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  await phone.tap('[data-view=recovery]');
  await phone.waitForSelector('[data-device=mona] [data-panel=recovery]');
  assert.ok(await phone.locator('.view-links').evaluate(el =>
    parseFloat(getComputedStyle(el, '::before').height) === el.querySelector('[aria-current]').offsetHeight));
  assert.equal(await phone.evaluate(() => document.getAnimations().length), 0);
  assert.equal(await phone.locator('.current-model').textContent(), 'Moto G Stylus (2025)');
  await phone.tap('.all-devices');
  await phone.fill('.device-search input', 'marble');
  assert.deepEqual(await visibleCodes(phone), ['marble']);
  assert.equal(await phone.evaluate(() => document.getAnimations().length), 0, 'Reduced motion for filtered results');
  await phone.fill('.device-search input', 'unknown-device');
  assert.ok(await phone.locator('.no-match').isVisible());
  assert.equal(await phone.evaluate(() => document.getAnimations().length), 0, 'Reduced motion for empty results');
  await phone.tap('header .brand');
  await phone.waitForSelector('#headline');
  await phone.close();
  assert.deepEqual(errors,[]);
  console.log('Passed catalogue, checksum, navigation, offline and download-link checks.');
}
