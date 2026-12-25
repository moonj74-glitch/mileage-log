// The page on a simulated phone, with a made-up car. Needs Playwright: node test-page.cjs
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'), { chromium, devices } = require('playwright');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
(async () => {
  const srv = http.createServer((q, r) => { let f = path.join(__dirname, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith(path.sep)) f += 'index.html'; fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'text/plain' }); r.end(d); }); });
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}), { defaultBrowserType, ...phone } = devices['iPhone 13']; let n = 0; const ok = (name, v) => { assert.ok(v, name); n++; console.log('PASS', name); };
  // The phone's parts the page talks to, replaced by ones the test drives.
  const parts = () => {
    window.watchers = new Map(); window.asks = 0; let id = 0;
    const geo = { watchPosition: (good, bad) => { window.asks++; watchers.set(++id, { good, bad }); if (window.refuse || localStorage.getItem('test-refuse')) setTimeout(() => bad({ code: 1 }), 0); return id; }, clearWatch: (i) => watchers.delete(i) };
    Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => geo });
    window.locks = 0; Object.defineProperty(navigator, 'wakeLock', { configurable: true, get: () => (window.nolock ? undefined : { request: async () => { window.locks++; const e = new EventTarget(); window.lastLock = e; e.release = async () => { window.locks--; e.dispatchEvent(new Event('release')); }; return e; } }) });
    window.hide = (v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); if (v && window.lastLock) lastLock.release(); document.dispatchEvent(new Event('visibilitychange')); };
    window.at = (east, more = {}) => { for (const w of watchers.values()) w.good({ coords: { latitude: 33.4, longitude: -111.8 + east / (111195 * Math.cos(33.4 * Math.PI / 180)), accuracy: 8, speed: 20, ...more } }); };
  };
  const fresh = async (when, before) => { const c = await b.newContext({ ...phone, timezoneId: 'America/Phoenix', acceptDownloads: true }), p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e))); p.answers = []; p.on('dialog', (d) => { p.said = d.message(); p.answers.shift() === false ? d.dismiss() : d.accept(); }); await p.addInitScript(parts); await p.clock.install({ time: new Date(when) }); if (before) { await p.goto(`${url}icon-180.png`); await p.evaluate(before); } await p.goto(url); return p; };
  const text = (p, s) => p.textContent(s), saved = (p) => p.evaluate(() => localStorage.getItem('mileage-log'));
  // Drives from one place to another, one reading a second, with the clock moving.
  const go = async (p, from, to, speed = 25) => { for (let x = from; Math.abs(to - x) > 1; ) { x += Math.sign(to - x) * Math.min(speed, Math.abs(to - x)); await p.clock.fastForward(1000); await p.evaluate(([v, s]) => at(v, { speed: s }), [x, speed]); } };

  let p = await fresh('2026-12-24T18:00:00-07:00');
  ok('one button, and nothing to type', (await text(p, '#go')) === 'Start' && (await p.locator('input:visible').count()) === 0);
  ok('the location is not asked for before Start', (await p.evaluate(() => asks)) === 0);
  ok('it says plainly that another app stops the counting', /only while this page is on the screen/.test(await text(p, '#home')));
  await p.tap('#go'); ok('one tap starts it and asks for the location', (await text(p, '#state')) === 'Driving' && (await p.evaluate(() => asks)) === 1 && /Finding your spot/.test(await text(p, '#signal')));
  await p.waitForFunction(() => locks === 1); ok('the screen is kept on', /It keeps the screen on/.test(await text(p, '#screen')));
  await p.evaluate(() => at(0, { speed: 0 })); await go(p, 0, 1609 * 2); ok('two miles show as two miles while driving', (await text(p, '#dist')) === '2.0' && (await text(p, '#signal')) === 'Tracking');
  await p.screenshot({ path: 'shot-driving.png' }); ok('nothing runs off the side while driving', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.clock.runFor(20000); ok('a lost signal shows', /Waiting for the location signal/.test(await text(p, '#signal'))); await p.evaluate(() => at(1609 * 2, { speed: 0 }));
  await p.reload(); ok('a page that was closed goes on with the same drive', (await text(p, '#go')) === 'Stop' && (await text(p, '#dist')) === '2.0' && (await p.evaluate(() => asks)) === 1);
  await p.evaluate(() => at(1609 * 2)); await go(p, 1609 * 2, 1609 * 5); await p.tap('#go');
  ok('one tap stops it and saves', /Saved: 5 miles\.$/.test(await text(p, '#msg')) && (await text(p, '#tot')) === '5 miles' && (await text(p, '#amt')).startsWith('$3.80 '));
  ok('after Stop the location and the screen are let go', (await p.evaluate(() => watchers.size)) === 0 && (await p.evaluate(() => locks)) === 0);
  ok('only miles and times are kept, not places', !/lat|lon|track/.test(await saved(p)));
  ok('the drive shows its times', /6:0\d PM to 6:0\d PM/.test(await text(p, '#list li:first-child small')));

  await p.tap('#go'); await p.evaluate(() => at(0, { speed: 0 })); await go(p, 0, 1609);
  await p.evaluate(() => hide(true)); await p.clock.fastForward(8 * 60000); await p.evaluate(() => hide(false)); await p.waitForFunction(() => locks === 1);
  ok('coming back from another app asks for the location and the screen again', (await p.evaluate(() => watchers.size)) === 1);
  await p.evaluate(() => at(1609 * 4)); ok('the pause is told while driving', /stopped for 8 min/.test(await text(p, '#gap')) && (await text(p, '#dist')) === '4.0'); await go(p, 1609 * 4, 1609 * 5); await p.tap('#go');
  ok('and again on the saved drive', /did not track 8 min/.test(await text(p, '#msg')) && /not tracked for 8 min/.test(await text(p, '#list li:first-child small')));
  await p.tap('#go'); await p.evaluate(() => at(0, { speed: 0 })); await p.clock.fastForward(5000); await p.evaluate(() => at(1, { speed: 0 })); await p.tap('#go'); ok('a drive that never moved is not saved', /did not move/.test(await text(p, '#msg')) && JSON.parse(await saved(p)).shifts.length === 2);

  let [d] = await Promise.all([p.waitForEvent('download'), p.tap('#csv')]); const sheet = fs.readFileSync(await d.path(), 'utf8'); ok('the spreadsheet has date, times, miles and how it was measured', /2026-12-24,18:0\d,18:0\d,5,Lyft driving,0\.760,3\.80,Phone location\r\n[\s\S]*,5,Lyft driving,0\.760,3\.80,"Phone location, not tracked for 8 min"[\s\S]*Total,,,10,,,7\.60/.test(sheet));
  [d] = await Promise.all([p.waitForEvent('download'), p.tap('#copy')]); const copy = fs.readFileSync(await d.path(), 'utf8'); await p.waitForFunction(() => /up to date/.test(document.getElementById('saved').textContent)); ok('a copy is saved and noted', true);
  await p.tap('#list li:first-child button'); await p.fill('#em', 'abc'); await p.tap('#ef button'); ok('a wrong fix is refused', /Type the miles/.test(await text(p, '#emsg')));
  await p.fill('#em', '9.5'); await p.fill('#en', '<b>airport</b>'); await p.tap('#ef button'); ok('short miles can be corrected, and a note is only text', (await text(p, '#tot')) === '14.5 miles' && (await p.locator('#list b').count()) === 0 && /Typed by hand/.test(await text(p, '#list li:first-child')));
  await p.tap('#add'); await p.fill('#ed', '2026-12-20'); await p.fill('#em', '12.4'); await p.tap('#ef button'); ok('a missed drive can be added', (await text(p, '#tot')) === '26.9 miles');
  p.answers = [false]; await p.tap('#list li:first-child button'); await p.tap('#del'); ok('deleting asks first', /cannot be undone/.test(p.said) && JSON.parse(await saved(p)).shifts.length === 3); await p.tap('#cancel');
  await p.screenshot({ path: 'shot.png', fullPage: true }); ok('nothing runs off the side', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.tap('#go'); await p.evaluate(() => at(0)); await go(p, 0, 1609); await p.evaluate(() => { window.keep = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await go(p, 1609, 3218); await p.tap('#go');
  ok('a full phone says so and keeps the drive running', /could not save/.test(await text(p, '#msg')) && (await text(p, '#dist')) === '2.0'); await p.evaluate(() => { Storage.prototype.setItem = keep; }); await p.tap('#go'); ok('and saves it once there is room', (await text(p, '#tot')) === '28.9 miles');
  await p.evaluate(() => navigator.serviceWorker.ready); await p.context().setOffline(true); srv.closeAllConnections(); await new Promise((r) => srv.close(r)); await p.reload(); ok('it opens with no signal and the records are there', (await text(p, '#tot')) === '28.9 miles'); ok('no page errors', p.errs.length === 0);
  await new Promise((r) => srv.listen(new URL(url).port, r));

  p = await fresh('2026-12-24T18:00:00-07:00'); await p.evaluate(() => { window.refuse = true; }); await p.tap('#go'); await p.waitForFunction(() => document.getElementById('state').textContent === 'Not driving');
  ok('when the location is refused it says what to do, and no empty drive is left', /Location Services/.test(await text(p, '#msg')) && JSON.parse(await saved(p)).shifts.length === 0);
  p = await fresh('2026-12-24T18:00:00-07:00', () => localStorage.setItem('mileage-log', '{"app":"mileage-log","v":1,"shifts":[{"id":"a","day":"2026-12-25","start":100,"end":104,"note":""},{"id":"b","day":"2026-12-25","start":110,"end":null,"note":""}]}'));
  ok('odometer drives from the first version are still there', (await text(p, '#tot')) === '4 miles' && /not finished/.test(await text(p, '#list'))); await p.tap('#go'); await p.evaluate(() => at(0)); await go(p, 0, 1609); await p.tap('#go'); ok('and do not get in the way of a new drive', (await text(p, '#tot')) === '5 miles');
  await p.locator('#list li', { hasText: 'not finished' }).getByRole('button').tap(); await p.fill('#ee', '112'); await p.tap('#ef button'); ok('an unfinished one can be finished', (await text(p, '#tot')) === '7 miles'); ok('no page errors there', p.errs.length === 0);
  p = await fresh('2026-12-24T18:00:00-07:00', () => localStorage.setItem('mileage-log', '{"damaged'));
  await p.tap('#go'); ok('damaged records are never written over', (await saved(p)) === '{"damaged' && /could not be read/.test(await text(p, '#hint')) && (await text(p, '#state')) === 'Not driving');
  const give = (t) => p.setInputFiles('#file', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(t) });
  await give('{}'); await p.waitForFunction(() => /not a mileage copy/.test(document.getElementById('msg').textContent)); ok('a wrong file is refused', (await saved(p)) === '{"damaged');
  await give(copy); await p.waitForFunction(() => document.getElementById('tot').textContent === '10 miles'); ok('a copy comes back, and the damaged records are kept aside', (await p.evaluate(() => localStorage.getItem('mileage-log-unreadable'))) === '{"damaged'); ok('no page errors there either', p.errs.length === 0);

  { // two open copies of the page
    const c = await b.newContext({ ...phone }); await c.addInitScript(parts); const q = await c.newPage(), r = await c.newPage(); await q.goto(url); await q.evaluate(() => document.getElementById('go').click()); await q.evaluate(() => { at(0); hide(true); }); await r.goto(url);
    ok('a second copy of the page shows the same drive', (await text(r, '#go')) === 'Stop'); await r.evaluate(() => { at(0); }); await r.waitForTimeout(1100); await r.evaluate(() => { at(30); document.getElementById('go').click(); }); await q.waitForFunction(() => watchers.size === 0); await q.evaluate(() => { at(5000); hide(false); }); ok('and a drive stopped in one does not come back from the other', (await text(q, '#go')) === 'Start' && !/"ended":null/.test(await saved(q))); await c.close();
  }
  await b.close(); srv.close(); console.log(`${n} passed`);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
