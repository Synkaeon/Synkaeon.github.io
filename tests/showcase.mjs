import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { preview } from 'astro';
import { chromium } from 'playwright-core';
import { checkDownloads } from './downloads.mjs';

const server = await preview({ server: { port: 4581, host: '127.0.0.1' } });
let browser;
const issues = [];
const audit = async (page, name) => {
  // Measure final text contrast, not a partially transparent dialog frame.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map(animation => animation.finished)));
  if (!await page.evaluate(() => !!window.axe)) {
    await page.addScriptTag({path: fileURLToPath(import.meta.resolve('axe-core'))});
  }
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    return result.violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
  });
  issues.push(...violations.map(v => [name, ...v]));
};

async function waitForSection(page, hash) {
  await page.waitForFunction(hash => {
    const section = document.querySelector(hash);
    const top = section.getBoundingClientRect().top;
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight;
    return location.hash === hash && (Math.abs(top - margin) <= .5 || (atEnd && top < innerHeight));
  }, hash).catch(async error => {
    const position = await page.evaluate(hash => ({
      fragment: location.hash, scrollY, top: document.querySelector(hash).getBoundingClientRect().top,
    }), hash);
    throw new Error(`Navigation to ${hash} did not settle: ${JSON.stringify(position)}`, { cause: error });
  });
  // Don't interrupt the last frame with Playwright's automatic scroll to the next link.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const geometry = locator => locator.evaluate(el => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height, scrollY };
});

async function checkStableHover(locator) {
  await locator.hover();
  const effects = await locator.evaluate(el => el.getAnimations({subtree: true})
    .map(animation => animation.transitionProperty ?? animation.animationName)
    .filter(property => !['color', 'background-color', 'border-color'].includes(property)));
  assert.deepEqual(effects, [], 'Hover should only animate colors on ' + locator);
}

async function checkFooterCredit(page, touch = false) {
  const credit = page.locator('footer .developer-credit');
  assert.equal((await credit.innerText()).replace(/\s+/g, ' ').trim(), 'Website developed by Deruroi · Contributors');
  for (const [name, href] of [
    ['Deruroi', 'https://delroy-pires.vercel.app/'],
    ['Contributors', 'https://github.com/Synkaeon/Synkaeon.github.io/graphs/contributors'],
  ]) {
    const link = credit.getByRole('link', { name, exact: true });
    assert.equal(await link.getAttribute('href'), href);
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.match(await link.getAttribute('rel'), /\bnoopener\b/);
    if (touch) await link.tap({ trial: true });
    else await link.click({ trial: true });
  }
}

try {
  // Headless Chrome normally hides the scrollbar, masking scroll-lock layout shifts.
  browser = await chromium.launch({
    channel: process.env.CHROME_PATH ? undefined : (process.env.CHROME_CHANNEL || 'chrome'),
    executablePath: process.env.CHROME_PATH,
    ignoreDefaultArgs: ['--hide-scrollbars'],
  });
  const page = await browser.newPage({ viewport: {width: 1366, height: 768}, colorScheme: 'dark' });
  page.setDefaultTimeout(5000);
  page.on('pageerror', err => issues.push(err.message));
  page.on('response', res => { if (res.status() >= 400) issues.push([res.status(), res.url()]); });
  const url = server.urls?.local[0] ?? 'http://127.0.0.1:' + server.port;
  await page.goto(url, { waitUntil: 'networkidle' });
  assert.match(await page.locator('#headline').evaluate(el => getComputedStyle(el).fontFamily),
    /^Lexend, sans-serif$/);
  const footprint = await page.evaluate(() => {
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
      .filter(entry => new URL(entry.name).origin === location.origin);
    return {
      decodedBytes: entries.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
      inlineJS: [...document.scripts].reduce((sum, el) => sum + el.textContent.length, 0),
      externalJS: entries.filter(e => e.initiatorType === 'script' || new URL(e.name).pathname.endsWith('.js')).length,
    };
  });
  console.log('Initial production page', footprint);
  assert.equal(footprint.externalJS, 0);
  assert.ok(footprint.inlineJS < 5000);
  assert.ok(await page.locator('.scene .wallpaper').evaluate(img => img.naturalWidth > 0));
  await page.waitForSelector('html[data-mode=dark]');
  await audit(page, 'dark');
  await page.emulateMedia({colorScheme: 'light'});
  await page.waitForSelector('html[data-mode=light]');
  await page.emulateMedia({colorScheme: 'dark'});
  await page.waitForSelector('html[data-mode=dark]');
  await page.click('.mode-button');
  // An old accent preference must not override the fixed violet theme.
  await page.evaluate(() => localStorage.setItem('synk:color', 'Mint'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('html[data-mode=light]');
  assert.equal(await page.locator('.swatches, [aria-label="Accent color"]').count(), 0);
  assert.equal(await page.locator('h1 em').evaluate(el => getComputedStyle(el).color), 'rgb(84, 62, 177)');
  const download = page.getByRole('link', { name: 'Get Synkaeon', exact: true });
  assert.equal(await download.locator('svg').count(), 0);
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Meet Synkaeon' }).count(), 1);
  const intro = await page.locator('.intro p').textContent();
  assert.match(intro, /custom Android ROM/);
  assert.doesNotMatch(intro, /Android \d+/);
  assert.equal(await page.locator('.hero a').count(), 1);
  assert.equal(await download.getAttribute('href'), '/downloads/');
  assert.deepEqual(await page.locator('nav > a').allTextContents(), ['Home', 'Gallery', 'Downloads']);
  assert.equal(await page.locator('#devices, a[href$="#devices"], .device-list, [data-dialog]').count(), 0);
  assert.equal(await page.locator('nav [aria-current="page"]').innerText(), 'Home');
  assert.match(await download.evaluate(el => getComputedStyle(el).transitionProperty), /background-color/);
  await checkFooterCredit(page);
  for (const control of [download, page.locator('.feature.gallery'), page.locator('.back-top'), page.locator('.github')]) {
    await checkStableHover(control);
  }
  await page.click('.community summary');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.community[open]').count(), 0);
  await page.click('nav a[href="#screenshots"]');
  await waitForSection(page, '#screenshots');
  assert.equal(await page.locator('#screens-title').innerText(), 'Gallery');
  assert.equal(await page.locator('.feature.gallery h2').innerText(), 'Gallery');
  const shots = page.locator('.screens a');
  assert.equal(await shots.count(), 7);
  await page.click('.gallery-controls button:last-child');
  await page.waitForFunction(() => {
    const strip = document.querySelector('.screens');
    return strip.scrollLeft >= strip.children[1].offsetLeft - strip.children[0].offsetLeft - 1;
  });
  await page.click('.gallery-controls button:first-child');
  await page.waitForSelector('.gallery-controls button:first-child:disabled');
  await audit(page, 'light');
  // Bring the whole thumbnail into view before measuring scroll lock and focus restoration.
  await shots.first().scrollIntoViewIfNeeded();
  await shots.first().focus();
  const beforeViewer = await geometry(shots.first());
  await page.keyboard.press('Enter');
  const viewer = page.locator('#screen-viewer');
  await viewer.waitFor();
  await audit(page, 'gallery viewer');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await viewer.locator('.viewer-bar span').textContent(), 'Notifications');
  for (let i = 0; i < await shots.count(); i++) {
    await page.keyboard.press('ArrowRight');
    const image = viewer.locator('img');
    await image.evaluate(img => img.decode());
    assert.equal(await image.getAttribute('src'), await shots.nth(i).getAttribute('href'));
    assert.ok(await image.getAttribute('alt'));
  }
  await page.keyboard.press('Escape');
  await viewer.waitFor({state:'hidden'});
  assert.ok(await shots.first().evaluate(el => el === document.activeElement));
  assert.deepEqual(await geometry(shots.first()), beforeViewer);
  await audit(page, 'light');
  const development = page.locator('.feature[href="#development"]');
  assert.equal(await development.locator('h2').innerText(), 'Development');
  assert.equal(await development.locator('p').innerText(), 'See what we’re working on.');
  assert.equal(await page.locator('#development .eyebrow').innerText(), 'In development');
  assert.match(await page.locator('#development h2').innerText(), /^Android \d+/);
  for (let visit = 0; visit < 2; visit++) {
    await development.click();
    await waitForSection(page, '#development');
    assert.equal(await page.locator('dialog[open]').count(), 0);
  }
  for (const width of [1920, 1440, 1280, 1201, 1200, 1024, 981, 900, 841, 840, 768, 621, 620, 412, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const footerFits = await page.locator('footer').evaluate(footer => {
      const [author, contributors] = footer.querySelectorAll('.developer-credit a');
      return footer.scrollWidth <= footer.clientWidth + 1
        && author.getBoundingClientRect().top === contributors.getBoundingClientRect().top
        && [...footer.querySelectorAll('.footer-links a')].every(link => link.offsetHeight <= parseFloat(getComputedStyle(link).lineHeight));
    });
    assert.ok(footerFits, 'Overflow or unexpected footer wrapping at ' + width);
    const ok = await page.evaluate(() => {
      const action = document.querySelector('.hero-download');
      const label = document.createRange();
      label.selectNodeContents(action);
      const header = document.querySelector('.site-head');
      const galleryHead = document.querySelector('.gallery-head');
      const copy = document.querySelector('.intro p');
      const headline = document.querySelector('#headline');
      const lines = Math.round(headline.offsetHeight / parseFloat(getComputedStyle(headline).lineHeight));
      const copyRect = copy.getBoundingClientRect();
      const copySize = parseFloat(getComputedStyle(copy).fontSize);
      const buttonSize = parseFloat(getComputedStyle(action).fontSize);
      return document.body.scrollWidth <= innerWidth && galleryHead.scrollWidth <= galleryHead.clientWidth + 1
        && header.scrollWidth <= header.clientWidth + 1
        && (innerWidth > 620 || (copySize >= 14 && copySize < buttonSize))
        && headline.scrollWidth <= headline.clientWidth + 1 && lines === (innerWidth <= 620 ? 2 : 1)
        && headline.getBoundingClientRect().bottom <= copyRect.top && copyRect.bottom <= action.getBoundingClientRect().top
        && action.scrollWidth <= action.clientWidth + 1 && label.getClientRects().length === 1;
    });
    if (!ok) issues.push(['Overflow or unexpected hero wrapping', width]);
  }
  await page.focus('.menu-toggle');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('nav a:focus').count(), 1);
  await page.click('.community summary');
  await page.setViewportSize({width: 1024, height: 800});
  await page.waitForSelector('.menu-toggle[aria-expanded=false]', {state: 'attached'});
  assert.equal(await page.locator('.community[open]').count(), 0);
  await page.setViewportSize({width: 320, height: 800});
  assert.equal(await page.locator('nav').isVisible(), false);
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden');
  await page.click('.menu-toggle');
  await page.click('nav a[href="#screenshots"]');
  assert.equal(await page.locator('nav').isVisible(), false);
  await waitForSection(page, '#screenshots');
  await shots.first().click();
  await audit(page, 'mobile gallery viewer');
  await page.click('.viewer-bar button');

  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await client.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 2 });
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto(url, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html.effects').count(), 0);
  await page.click('.mode-button');
  await page.waitForSelector('html[data-mode=dark]');
  await page.locator('h1 em').evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  assert.equal(await page.locator('h1 em').evaluate(el => getComputedStyle(el).color), 'rgb(191, 177, 255)');
  await page.click('.feature.gallery');
  await waitForSection(page, '#screenshots');
  await shots.first().click();
  await viewer.waitFor();
  await page.keyboard.press('Escape');
  await viewer.waitFor({state: 'hidden'});
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.locator('html.effects').count(), 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
  assert.equal(await download.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  const phone = await browser.newPage({ viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, colorScheme: 'light' });
  phone.setDefaultTimeout(5000);
  phone.on('pageerror', error => issues.push(error.message));
  await phone.goto(url);
  await phone.evaluate(() => document.fonts.ready);
  await phone.waitForSelector('html[data-mode=light]');
  assert.equal(await phone.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'smooth');
  await phone.tap('.mode-button');
  await phone.reload();
  await phone.waitForSelector('html[data-mode=dark]');
  await phone.tap('.mode-button');
  assert.equal(await phone.evaluate(() => localStorage.getItem('synk:mode')), null);
  const heroPhones = phone.locator('.scene .phones');
  const visible = locator => locator.evaluate(el => {
    const bounds = el.getBoundingClientRect();
    return bounds.top >= 0 && bounds.bottom <= innerHeight && bounds.left >= 0 && bounds.right <= innerWidth;
  });
  assert.ok(await visible(heroPhones));
  await phone.tap('.menu-toggle');
  await phone.tap('.community summary');
  await phone.locator('.community-list').waitFor();
  assert.ok(await visible(phone.locator('.menu-toggle')));
  await phone.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Gallery' }).tap();
  await phone.locator('nav').waitFor({state: 'hidden'});
  await waitForSection(phone, '#screenshots');
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  await phone.locator('.screens a').first().tap();
  await phone.tap('.viewer-nav button:last-child');
  assert.equal(await phone.locator('.viewer-bar span').textContent(), 'Home screen');
  assert.ok(await visible(phone.locator('#screen-viewer img')));
  await phone.setViewportSize({width: 768, height: 375});
  assert.ok(await visible(phone.locator('#screen-viewer img')));
  assert.ok(await phone.locator('#screen-viewer').evaluate(el => el.scrollHeight <= el.clientHeight));
  await phone.tap('.viewer-bar button');
  await phone.setViewportSize({width: 390, height: 844});
  assert.equal(await phone.evaluate(() => document.getAnimations().length), 0);
  await checkFooterCredit(phone, true);
  assert.ok(await visible(phone.locator('.developer-credit')));
  await phone.tap('.back-top');
  assert.ok(await visible(phone.locator('.site-head')));
  await phone.setViewportSize({width: 720, height: 375});
  assert.ok(await visible(heroPhones));
  assert.ok(await visible(phone.locator('.hero-download')));
  await phone.close();
  await checkDownloads(browser, url, audit);
  const keys = await browser.newPage({ viewport: {width: 1366, height: 768} });
  keys.on('pageerror', error => issues.push(error.message));
  const downloadsUrl = new URL('downloads/', url).href;
  await keys.goto(downloadsUrl);
  await keys.waitForSelector('[data-device=marble]');
  await keys.focus('.device-search input');
  await keys.keyboard.press('1');
  assert.equal(keys.url(), downloadsUrl);
  await keys.locator('.device-search input').blur();
  await keys.keyboard.press('1');
  await keys.waitForURL(url);
  assert.equal(new URL(keys.url()).pathname, '/');
  await keys.keyboard.press('2');
  await keys.waitForURL(url + '#screenshots');
  await keys.keyboard.press('3');
  await keys.waitForURL(downloadsUrl);
  await keys.close();
  assert.deepEqual(issues, []);
  console.log('Passed layout, keyboard, theme, gallery, accessibility and reduced-effects checks.');
} finally {
  await browser?.close();
  await server.stop();
}
