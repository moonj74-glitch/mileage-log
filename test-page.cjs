// The page on a simulated phone. Needs Playwright: node test-page.cjs
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'), { chromium, devices } = require('playwright');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
(async () => {
  const srv = http.createServer((q, r) => { let f = path.join(__dirname, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith(path.sep)) f += 'index.html'; fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'text/plain' }); r.end(d); }); });
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(), { defaultBrowserType, ...phone } = devices['iPhone 13']; let n = 0; const ok = (name, v) => { assert.ok(v, name); n++; console.log('PASS', name); };
  const fresh = async (when) => { const c = await b.newContext({ ...phone, timezoneId: 'America/Phoenix', acceptDownloads: true }), p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e))); p.answers = []; p.on('dialog', (d) => { p.said = d.message(); p.answers.shift() === false ? d.dismiss() : d.accept(); }); await p.clock.install({ time: new Date(when) }); await p.goto(url); return p; };
  const type = async (p, v) => { await p.fill('#odo', v); await p.tap('#go'); }, text = (p, s) => p.textContent(s), saved = (p) => p.evaluate(() => localStorage.getItem('mileage-log'));

  let p = await fresh('2026-12-24T18:00:00-07:00');
  ok('starts with Start', (await text(p, '#go')) === 'Start');
  ok('an iPhone is told to add it to the Home Screen first', await p.isVisible('#home'));
  await type(p, 'abc'); ok('words are refused', /Type the odometer/.test(await text(p, '#msg')) && (await saved(p)) === null);
  await type(p, '48,210'); ok('a drive starts', (await text(p, '#state')) === 'Driving');
  await p.reload(); ok('closing the page keeps the open drive', (await text(p, '#go')) === 'Stop');
  await type(p, '48000'); ok('a stop below the start is refused', /lower than your start/.test(await text(p, '#msg')));
  p.answers = [false]; await type(p, '58210'); ok('a huge drive asks first', /10,000 miles/.test(p.said) && (await text(p, '#state')) === 'Driving');
  await type(p, '48310'); ok('100 miles is 76 dollars', (await text(p, '#tot')) === '100 miles' && (await text(p, '#amt')).startsWith('$76 '));
  p.answers = [false]; await type(p, '48000'); ok('a start below the last stop asks first', /last number was 48,310/.test(p.said) && (await text(p, '#state')) === 'Not driving');
  await type(p, '48310'); await p.clock.setFixedTime(new Date('2026-12-26T09:00:00-07:00')); await p.reload();
  ok('a forgotten stop is asked for the next day', /Thu, Dec 24.*when you stopped/.test(await text(p, '#hint')));
  await type(p, '48330.5'); ok('it counts on the day it started', (await text(p, '#list li:first-child')).includes('Thu, Dec 24: 20.5 miles'));
  let [d] = await Promise.all([p.waitForEvent('download'), p.tap('#csv')]); ok('the spreadsheet has both drives and a total', /2026-12-24,48210,48310,100,Lyft driving,0\.760,76\.00[\s\S]*Total,,,120\.5,,,91\.58/.test(fs.readFileSync(await d.path(), 'utf8')));
  ok('it reminds about a copy', /not saved a copy/.test(await text(p, '#saved')));
  [d] = await Promise.all([p.waitForEvent('download'), p.tap('#copy')]); const copy = fs.readFileSync(await d.path(), 'utf8'); await p.waitForFunction(() => /up to date/.test(document.getElementById('saved').textContent)); ok('a copy is saved and noted', true);
  await p.tap('#list li:first-child button'); await p.fill('#es', '48320'); await p.fill('#ee', '48300'); await p.tap('#ef button'); ok('a wrong fix is refused', /lower than the start/.test(await text(p, '#emsg')));
  await p.fill('#ee', '48330'); await p.fill('#en', '<b>airport</b>'); await p.tap('#ef button'); ok('a fix is saved, and a note is only text', (await text(p, '#tot')) === '110 miles' && (await p.locator('#list b').count()) === 0);
  ok('a change after a copy asks for a new copy', /changed since your last copy/.test(await text(p, '#saved')));
  await p.screenshot({ path: 'shot.png', fullPage: true });
  ok('nothing runs off the side', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const before = await saved(p); await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await type(p, '48400'); ok('a full phone says so and changes nothing', /could not save/.test(await text(p, '#msg')) && (await text(p, '#state')) === 'Not driving' && (await saved(p)) === before);
  await p.evaluate(() => navigator.serviceWorker.ready); await p.context().setOffline(true); srv.closeAllConnections(); await new Promise((r) => srv.close(r)); await p.reload(); ok('it opens with no signal and the records are there', (await text(p, '#tot')) === '110 miles'); ok('no page errors', p.errs.length === 0);
  await new Promise((r) => srv.listen(new URL(url).port, r));

  p = await fresh('2026-12-24T18:00:00-07:00'); await p.evaluate(() => localStorage.setItem('mileage-log', '{"damaged')); await p.reload();
  await type(p, '5'); ok('damaged records are never written over', (await saved(p)) === '{"damaged' && /could not be read/.test(await text(p, '#hint')));
  const give = (t) => p.setInputFiles('#file', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(t) });
  await give('{}'); await p.waitForFunction(() => /not a mileage copy/.test(document.getElementById('msg').textContent)); ok('a wrong file is refused', (await saved(p)) === '{"damaged');
  await give(copy); await p.waitForFunction(() => /120\.5/.test(document.getElementById('tot').textContent)); ok('a copy comes back, and the damaged records are kept aside', (await p.evaluate(() => localStorage.getItem('mileage-log-unreadable'))) === '{"damaged'); ok('no page errors there', p.errs.length === 0);
  { const c = await b.newContext({ ...phone }), q = await c.newPage(); await q.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true })); await q.goto(url); ok('the Home Screen app does not repeat it', !(await q.isVisible('#home'))); await c.close(); }
  await b.close(); srv.close(); console.log(`${n} passed`);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
