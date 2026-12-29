import assert from 'node:assert/strict';

export async function checkDownloads(browser, url, audit) {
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
  await page.click('nav a[href="/downloads/"]');
  await page.waitForSelector('[data-device=marble] [data-panel=latest]');
  assert.equal(await page.locator('.swatches').count(),0);
  await page.evaluate(()=>document.fonts.ready);
  await audit(page, 'downloads');
  assert.equal(await page.locator('.build-browser a:not([href^="#"]), [download]').count(),0);
  await page.context().setOffline(true);
  await page.fill('.device-search input', 'unlisted');
  await page.waitForSelector('.no-match');
  await page.fill('.device-search input', 'mi 9t');
  assert.equal(await page.locator('.picker-options a:visible').count(), 1);
  await page.click('[data-code=raphael]');
  await page.waitForSelector('[data-device=raphael] .rom-action');
  await page.fill('.device-search input', '');
  await page.click('[data-code=marble]');
  await page.waitForSelector('[data-device=marble] .rom-action');
  const modal = page.locator('#file-preview');
  async function checkFile(button) {
    const filename = await button.getAttribute('data-file');
    await button.click();
    await modal.waitFor();
    assert.equal(await modal.locator('strong').textContent(),filename);
    for (const [hash,size] of [['sha256',64],['md5',32]]) {
      const text = await modal.locator('[data-hash='+hash+']').textContent();
      assert.equal(text.length,size);
      assert.equal(text, await button.getAttribute('data-'+hash));
      await modal.locator('dd:has([data-hash='+hash+']) button').click();
      assert.equal(await page.evaluate(()=>window.copiedText),text);
    }
    await page.keyboard.press('Escape');
    await modal.waitFor({state:'hidden'});
  }
  await checkFile(page.locator('.rom-action:visible'));
  await page.click('[data-view=recovery]');
  await checkFile(page.locator('[data-file="recovery.img"]:visible'));
  await page.click('[data-view=archive]');
  await checkFile(page.locator('[data-panel=archive] [data-file]:visible').first());
  await page.goBack();
  await page.waitForSelector('[data-panel=recovery]:visible');
  await page.click('[data-view=changelog]');
  await page.waitForSelector('.release-notes:visible');
  await page.context().setOffline(false);
  await page.goto(new URL('recovery/',url).href);
  await page.waitForSelector('[data-view=recovery][aria-current=page]');
  await page.click('[data-code=venus]');
  await page.waitForSelector('[data-device=venus] [data-panel=recovery]');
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
  await page.waitForSelector('.device-picker [data-code=venus]');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  for(const width of [1440,1024,901,841,768,390,320]) {
    await page.setViewportSize({width,height:844});
    await page.click('[data-view=latest]');
    await page.waitForSelector('[data-device=venus] .rom-action');
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll(
      '.site-head,.catalogue,.mobile-picker,.view-links,.view-links a,.checksums,.checksums code'
    )].every(el=>el.scrollWidth<=el.clientWidth+1)), 'Overflow at '+width);
  }
  await page.close();

  const phone = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true, isMobile:true, colorScheme:'dark'});
  monitor(phone);
  phone.setDefaultTimeout(4500);
  await phone.goto(url);
  await phone.tap('[data-dialog=venus]');
  await phone.tap('#venus .btn');
  await phone.waitForSelector('[data-device=venus] .rom-action');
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
  assert.equal(await phone.locator('#device-sheet [data-code]:visible').count(),3);
  await phone.tap('#device-sheet [data-code=marble]');
  await phone.locator('#device-sheet').waitFor({state:'hidden'});
  await phone.locator('.file-list:visible li').filter({hasText: 'dtbo.img'}).tap({position:{x:60,y:28}});
  await phone.waitForSelector('#file-preview[open]');
  assert.equal(await phone.locator('#file-preview strong').textContent(), 'dtbo.img');
  await audit(phone,'recovery preview');
  await phone.tap('#file-preview button[aria-label="Close preview"]');
  await phone.tap('header .brand');
  await phone.waitForSelector('#headline');
  await phone.close();
  assert.deepEqual(errors,[]);
  console.log('Passed catalogue, recovery, checksum, navigation and mock-only download checks.');
}
