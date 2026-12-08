// Checks the prepared web app in a headless browser:
//   1. the game's built-in self-tests pass (phone and desktop size)
//   2. Chrome sees it as an installable app
//   3. it still opens with no internet after the first visit
// Usage: node app/test/selftest.cjs <siteDir>     (needs the "playwright" package and its Chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const site = path.resolve(process.argv[2] || 'site');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(site, p);
  if (!f.startsWith(site)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
});

(async () => {
  await new Promise((ok) => server.listen(0, ok));
  const base = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let failed = false;
  const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failed = true; };

  for (const vp of [{ width: 412, height: 860, isMobile: true, hasTouch: true }, { width: 1280, height: 800 }]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch });
    await page.goto(base + '/knight-math-arena/index.html#selftest');
    const started = Date.now();
    const done = await page.waitForFunction(() => /TESTS/.test(document.title), null, { timeout: 360000 }).then(() => true, () => false);
    const title = await page.title();
    const where = vp.width + 'x' + vp.height;
    check(done && /TESTS PASS/.test(title), 'game self-tests at ' + where + ': ' + (done ? title : 'did not finish') + ' in ' + Math.round((Date.now() - started) / 1000) + ' s');
    if (!done || !/TESTS PASS/.test(title)) {
      // list the failing checks as annotations, which show on the run page without signing in
      const fails = await page.evaluate(() => { const r = document.getElementById('test-results'); return r ? r.textContent.split('\n').filter((l) => /^FAIL/.test(l)) : []; }).catch(() => []);
      fails.forEach((l) => console.log('::error title=Self-test failed at ' + where + '::' + l.replace(/[\r\n%]/g, ' ')));
      if (!done) console.log('::error title=Self-tests did not finish at ' + where + '::still running after 6 minutes; page title: ' + title);
    }
    await page.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(base + '/knight-math-arena/');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60000 });
  const cdp = await ctx.newCDPSession(page);
  const inst = await cdp.send('Page.getInstallabilityErrors');
  check(inst.installabilityErrors.length === 0, 'installable as an app ' + JSON.stringify(inst.installabilityErrors));
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('intro').classList.contains('hidden'), null, { timeout: 60000 }).catch(() => {});
  check(await page.evaluate(() => !document.getElementById('intro').classList.contains('hidden')), 'opens offline after the first visit');

  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
