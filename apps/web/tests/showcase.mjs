import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const server = await preview({ server: { port: 4581, host: '127.0.0.1' } });
let browser;
const issues = [];
const audit = async (page, name) => {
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

try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: {width: 1366, height: 768} });
  page.setDefaultTimeout(5000);
  page.on('pageerror', err => issues.push(err.message));
  page.on('response', res => { if (res.status() >= 400) issues.push([res.status(), res.url()]); });
  const url = server.urls?.local[0] ?? 'http://127.0.0.1:' + server.port;
  await page.goto(url, { waitUntil: 'networkidle' });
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
  await audit(page, 'dark');
  await page.click('.mode-button');
  await page.click('.showcase [title=Mint]');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('html[data-mode=light][data-color=Mint]');
  assert.equal(await page.locator('input[value=Mint]:checked').count(), 2);
  await page.click('.community summary');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.community[open]').count(), 0);
  await page.click('.hero-actions .secondary');
  await page.waitForSelector('#synk-lab .phones');
  await page.click('[name=clock][value=compact] + span');
  await page.click('[name=tiles][value=round] + span');
  await page.waitForSelector('html[data-clock=compact][data-tiles=round]');
  await audit(page, 'light');
  for (const id of ['development','marble','raphael','venus']) {
    await page.locator('[data-dialog='+id+']').first().click();
    const dialog = page.locator('dialog[open]');
    assert.equal(await dialog.getAttribute('id'), id);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
  }

  for (const width of [1920, 1440, 1280, 1024, 900, 841, 768, 412, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const ok = await page.evaluate(() => {
      const actions = [...document.querySelectorAll('.hero-actions a')];
      return document.body.scrollWidth <= innerWidth && actions.every(a => a.scrollWidth <= a.clientWidth + 1)
        && actions[0].offsetTop === actions[1].offsetTop;
    });
    if (!ok) issues.push(['Overflow or wrapped buttons',width]);
  }
  await page.focus('.menu-toggle');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('nav a:focus').count(), 1);
  await page.click('nav a[href="#devices"]');
  assert.equal(await page.locator('nav').isVisible(), false);
  await page.click('[data-dialog=marble]');
  await audit(page, 'mobile dialog');
  await page.click('#marble button');

  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await client.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 2 });
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto(url, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html.effects').count(), 0);
  await page.click('.showcase [title=Peach]');
  await page.waitForSelector('html[data-color=Peach]');
  await page.click('.hero-actions .primary');
  await page.click('[data-dialog=venus]');
  await page.waitForSelector('dialog#venus[open]');
  await page.keyboard.press('Escape');
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.locator('html.effects').count(), 0);
  const phone = await browser.newPage({ viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true });
  phone.setDefaultTimeout(5000);
  phone.on('pageerror', error => issues.push(error.message));
  await phone.goto(url);
  await phone.evaluate(() => document.fonts.ready);
  const palette = phone.locator('.showcase .swatches');
  const visible = locator => locator.evaluate(el => {
    const bounds = el.getBoundingClientRect();
    return bounds.top >= 0 && bounds.bottom <= innerHeight && bounds.left >= 0 && bounds.right <= innerWidth;
  });
  assert.ok(await visible(palette));
  await palette.locator('label[title=Rose]').tap();
  await phone.waitForSelector('html[data-color=Rose]');
  await phone.tap('.menu-toggle');
  await phone.tap('.community summary');
  await phone.locator('.community-list').waitFor();
  assert.ok(await visible(phone.locator('.menu-toggle')));
  await phone.tap('nav a[href="#synk-lab"]');
  await phone.locator('nav').waitFor({state: 'hidden'});
  await phone.tap('[name=clock][value=thin] + span');
  await phone.waitForSelector('html[data-clock=thin]');
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  await phone.tap('[name=tiles][value=compact] + span');
  assert.equal(await phone.evaluate(() => document.getAnimations().length), 0);
  await phone.tap('[data-dialog=raphael]');
  assert.ok(await visible(phone.locator('#raphael .btn')));
  await phone.tap('#raphael button');
  const credit = phone.locator('.developer-credit').getByRole('link', { name: /\S/ });
  assert.match(await credit.innerText(), /\S/);
  assert.equal(await credit.getAttribute('href'), 'https://delroy-pires.vercel.app/');
  await credit.scrollIntoViewIfNeeded();
  assert.ok(await visible(credit));
  await phone.tap('.back-top');
  assert.ok(await visible(phone.locator('.site-head')));
  await phone.setViewportSize({width: 720, height: 375});
  assert.ok(await visible(palette));
  assert.ok(await visible(phone.locator('.hero-actions .primary')));
  await phone.close();
  assert.deepEqual(issues, []);
  console.log('Passed layout, keyboard, theme, device, accessibility and reduced-effects checks.');
} finally {
  await browser?.close();
  await server.stop();
}
