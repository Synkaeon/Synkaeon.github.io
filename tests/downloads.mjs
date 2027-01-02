import assert from 'node:assert/strict';
import { androidVersion } from '../src/android.ts';

const visibleCodes = page => page.locator('.picker-options a:visible')
  .evaluateAll(links => links.map(link => link.dataset.code));

export async function checkDownloads(browser, url, audit) {
  assert.equal(androidVersion('Synkaeon-17.0-20270101-creek-1.0-Official.zip'), '17');
  assert.equal(androidVersion('Synkaeon-18.1-20280101-example-2.0-Official.zip'), '18.1');
  assert.equal(androidVersion('Synkaeon-19-20290101-example-3.0-Official.zip'), '19');
  assert.equal(androidVersion('Synkaeon-20270101-creek-1.0-Official.zip'), undefined);
  assert.equal(androidVersion('other.zip'), undefined);
  const page = await browser.newPage({viewport: {width: 1366, height: 768}, colorScheme: 'light'});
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
  // Exercise copy buttons without changing the developer's clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value: {
      writeText: async text => { window.copiedText = text; },
    }});
  });
  await page.goto(url);
  assert.equal(await page.locator('nav a[href="/downloads/"]').innerText(), 'Downloads');
  await page.getByRole('link', { name: 'Get Synkaeon', exact: true }).click();
  await page.waitForURL(new URL('downloads/', url).href);
  assert.equal(await page.locator('nav [aria-current="page"]').innerText(), 'Downloads');
  assert.equal(await page.locator('a[href$="#devices"]').count(), 0);
  await page.waitForSelector('.picker-options [data-code=marble]');
  await page.waitForSelector('[data-device=marble] .rom-action:visible');
  assert.equal(await page.locator('[data-code][aria-current]').getAttribute('data-code'), 'marble');
  assert.equal(await page.locator('[data-view=recovery]').getAttribute('href'), '#marble/recovery');
  const releases = await page.locator('article[data-device]').evaluateAll(articles =>
    articles.map(el => ({ code: el.dataset.device, name: el.dataset.name })));
  const alphabetical = releases.toSorted((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }));
  const expectedCodes = alphabetical.map(device => device.code);
  assert.deepEqual(await visibleCodes(page), expectedCodes);
  const vendorNames = await page.locator('.vendor-chip').allTextContents();
  assert.equal(vendorNames[0], 'All');
  for (const vendor of ['Motorola', 'Xiaomi', 'itel']) assert.ok(vendorNames.includes(vendor), vendor);
  await page.click('.vendor-chip[data-vendor=Xiaomi]');
  assert.equal(await page.locator('.vendor-chip[data-vendor=Xiaomi]').getAttribute('aria-pressed'), 'true');
  const xiaomiCodes = await visibleCodes(page);
  assert.ok(xiaomiCodes.includes('marble'));
  assert.ok(!xiaomiCodes.includes('mona'));
  await page.fill('.device-search input', 'POCO F5');
  assert.deepEqual(await visibleCodes(page), ['marble']);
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
  await page.goto(new URL('downloads/#mumba/recovery', url).href);
  await page.waitForSelector('[data-device=mumba] [data-panel=recovery]');
  assert.equal(await page.locator('[data-code][aria-current]').getAttribute('data-code'), 'mumba');
  await page.goto(new URL('downloads/', url).href);
  await page.waitForSelector('[data-device=marble] .rom-action:visible');
  for (const hash of ['raphael', 'venus/recovery', 'unknown', '/latest']) {
    await page.goto(new URL('downloads/#'+hash, url).href);
    await page.waitForSelector('.unavailable');
    assert.equal(await page.locator('.rom-action:visible, .view-links:visible, [data-code][aria-current]').count(), 0);
  }
  await page.click('[data-code=S666LN]');
  await page.waitForSelector('[data-device=S666LN] .rom-action');
  assert.equal(await page.locator('.current-model').textContent(), 'itel RS4');
  await page.goBack();
  await page.waitForSelector('.unavailable');
  assert.equal(await page.locator('.rom-action:visible').count(), 0);
  await page.goForward();
  await page.waitForSelector('[data-device=S666LN] .rom-action');
  await page.click('.picker-options [data-code=marble]');
  await page.waitForSelector('[data-device=marble] [data-panel=latest]');
  assert.equal(await page.locator('.swatches').count(),0);
  await page.evaluate(()=>document.fonts.ready);
  await audit(page, 'downloads');
  // The catalogue links straight to the OTA host, but nothing auto-downloads.
  const romLink = page.locator('[data-device=marble] .rom-action');
  assert.equal(await romLink.count(), 1);
  assert.match(await romLink.getAttribute('href') ?? '', /^https:\/\/pixeldrain\.com\//);
  assert.equal(await page.locator('.build-browser a[download]').count(),0);
  await page.context().setOffline(true);
  await page.fill('.device-search input', 'unlisted');
  await page.waitForSelector('.no-match');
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
  await page.fill('.device-search input', '');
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
  await page.click('[data-code=mumba]');
  await page.waitForSelector('[data-device=mumba] [data-panel=recovery]');
  await page.setViewportSize({width: 768,height: 375});
  await page.click('.mobile-picker');
  await page.waitForSelector('#device-sheet[open]');
  assert.ok(await page.locator('#device-sheet').evaluate(el => el.scrollHeight <= el.clientHeight),
    'Device choices should fit on a landscape phone');
  await page.keyboard.press('Escape');
  await page.locator('#device-sheet').waitFor({state:'hidden'});
  assert.ok(await page.locator('.mobile-picker:focus').count());
  await page.click('.mobile-picker');
  await page.fill('.device-search input', 'missing');
  await page.setViewportSize({width: 1300,height: 800});
  await page.waitForSelector('.device-picker [data-code=mumba]');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  for(const width of [1440,1024,901,841,768,390,320]) {
    await page.setViewportSize({width,height:844});
    await page.click('[data-view=latest]');
    await page.waitForSelector('[data-device=mumba] .rom-action');
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll(
      '.site-head,.catalogue,.mobile-picker,.view-links,.view-links a,.checksums,.checksums code,'+
      '.device-picker,.picker-controls,.device-search,.vendor-filter,.picker-options'
    )].every(el=>el.scrollWidth<=el.clientWidth+1)), 'Overflow at '+width);
  }
  await page.close();

  const phone = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true, isMobile:true, colorScheme:'dark'});
  monitor(phone);
  phone.setDefaultTimeout(4500);
  await phone.goto(url);
  await phone.tap('.menu-toggle');
  await phone.tap('nav a[href="/downloads/"]');
  await phone.waitForURL(new URL('downloads/', url).href);
  await phone.waitForSelector('[data-device=marble] .rom-action:visible');
  assert.equal(await phone.locator('.current-model').textContent(), 'POCO F5');
  await phone.tap('.mobile-picker');
  await phone.waitForSelector('#device-sheet[open]');
  assert.deepEqual(await visibleCodes(phone), expectedCodes);
  await phone.tap('#device-sheet .vendor-chip[data-vendor=Motorola]');
  const motoCodes = await visibleCodes(phone);
  assert.ok(motoCodes.includes('mumba'));
  assert.ok(!motoCodes.includes('marble'));
  await phone.tap('#device-sheet .vendor-chip[data-vendor=""]');
  await phone.tap('#device-sheet [data-code=mumba]');
  await phone.waitForSelector('[data-device=mumba] [data-panel=latest]');
  await phone.tap('[data-view=recovery]');
  await phone.tap('.mobile-picker');
  await phone.waitForSelector('#device-sheet[open]');
  await audit(phone,'device sheet');
  await phone.fill('.device-search input','note 12');
  assert.equal(await phone.locator('#device-sheet [data-code]:visible').count(),1);
  await phone.tap('#device-sheet [data-code=marble]');
  await phone.waitForSelector('[data-device=marble] [data-panel=recovery]');
  await phone.locator('#device-sheet').waitFor({state:'hidden'});
  assert.equal(await phone.locator('.current-model').textContent(), 'POCO F5');
  await phone.tap('.mobile-picker');
  // The catalogue is live OTA data: compare against the picker's own size.
  assert.equal(
    await phone.locator('#device-sheet [data-code]:visible').count(),
    await phone.locator('#device-sheet [data-code]').count(),
  );
  await phone.tap('#device-sheet [data-code=myron]');
  await phone.waitForSelector('[data-device=myron] [data-panel=recovery]');
  await phone.goto(new URL('downloads/#unreleased',url).href);
  await phone.reload();
  await phone.waitForSelector('.unavailable');
  assert.equal(await phone.locator('.rom-action:visible').count(), 0);
  await phone.tap('.mobile-picker');
  await phone.tap('#device-sheet [data-code=mona]');
  await phone.waitForSelector('[data-device=mona] .rom-action');
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  await phone.tap('[data-view=recovery]');
  await phone.waitForSelector('[data-device=mona] [data-panel=recovery]');
  assert.ok(await phone.locator('.view-links').evaluate(el =>
    parseFloat(getComputedStyle(el, '::before').height) === el.querySelector('[aria-current]').offsetHeight));
  assert.equal(await phone.evaluate(() => document.getAnimations().length), 0);
  assert.equal(await phone.locator('.current-model').textContent(), 'Moto G Stylus (2025)');
  await phone.tap('header .brand');
  await phone.waitForSelector('#headline');
  await phone.close();
  assert.deepEqual(errors,[]);
  console.log('Passed catalogue, checksum, navigation, offline and download-link checks.');
}
