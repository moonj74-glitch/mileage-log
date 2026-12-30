const test = require('node:test'), assert = require('node:assert/strict'), M = require('./miles.js');
const s = (day, start, end, note = '') => ({ id: day + start, day, start, end, note });
const g = (day, tenths, more = {}) => ({ id: `${day}g${more.began ?? 0}`, day, began: 1000, ended: 2000, tenths, gapMin: 0, note: '', how: 'phone', ...more });

// ---- A made-up car. It drives a route of straight pieces; the phone reads its place once a second, a little wrong each time.
const LAT = 33.4, LON = -111.8, UP = 111195, SIDE = UP * Math.cos(LAT * Math.PI / 180);
function random(seed) { let a = seed; const u = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; return () => Math.sqrt(-2 * Math.log(u() || 1e-9)) * Math.cos(2 * Math.PI * u()); }
// legs: [east meters, north meters, meters a second]. A leg [0, 0, seconds] is a stop.
function drive(legs, { wrong = 4, acc = 8, seed = 1, speed = true, skip = () => false, drift = 0.9, every = 1, bias = 1 } = {}) {
  const n = random(seed); let x = 0, y = 0, t = 0, ex = 0, ey = 0, real = 0, track = M.begin(0);
  const read = (v) => { // errors change slowly, the way a real receiver's do
    ex = drift * ex + Math.sqrt(1 - drift * drift) * wrong * n(); ey = drift * ey + Math.sqrt(1 - drift * drift) * wrong * n();
    if (t % every === 0 && !skip(t)) track = M.add(track, { lat: LAT + (y + ey) / UP, lon: LON + (x + ex) / SIDE, acc, speed: speed ? Math.max(0, v * bias + (v ? 0.4 * n() : 0)) : null, t: t * 1000 });
  };
  for (const [dx, dy, v] of legs) {
    const long = Math.hypot(dx, dy);
    if (!long) { for (let i = 0; i < v; i++) { t++; read(0); } continue; }
    const steps = Math.max(1, Math.round(long / v)); real += long;
    for (let i = 0; i < steps; i++) { x += dx / steps; y += dy / steps; t++; read(v); }
  }
  return { track: M.finish(track, t * 1000), real };
}
const block = (n) => Array.from({ length: n }, (_, i) => [[400, 0, 13], [0, 0, 20], [0, 400, 13], [0, 0, 5]].map((l) => (i % 2 && l[1] ? [l[0], -l[1], l[2]] : l))).flat();
const off = ({ track, real }) => (track.meters - real) / real;

test('distance on the ground', () => {
  assert.ok(Math.abs(M.apart({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 111195) < 1); assert.ok(Math.abs(M.apart({ lat: 60, lon: 10 }, { lat: 60, lon: 11 }) - 55597) < 20); assert.equal(M.apart({ lat: 5, lon: 5 }, { lat: 5, lon: 5 }), 0);
});
test('a highway drive is right within 2 percent', () => { for (let seed = 1; seed <= 20; seed++) { const r = drive([[30000, 0, 30], [0, 20000, 32]], { seed }); assert.ok(Math.abs(off(r)) < 0.02, `${seed}: ${off(r)}`); assert.equal(r.track.gapMs, 0); } });
test('city blocks with stops are right within 4 percent, with the phone giving its speed or not', () => { for (const speed of [true, false]) for (let seed = 1; seed <= 20; seed++) { const r = drive(block(20), { seed, speed }); assert.ok(Math.abs(off(r)) < 0.04, `${seed} ${speed}: ${off(r)}`); } });
test('a jumpy signal does not add miles, at city speed or in slow traffic', () => { for (let seed = 1; seed <= 20; seed++) for (const drift of [0, 0.5, 0.9]) for (const legs of [block(20), [[4000, 0, 3]]]) { const r = drive(legs, { seed, wrong: 8, acc: 12, drift }); assert.ok(Math.abs(off(r)) < 0.05, `${seed} ${drift}: ${off(r)}`); } });
test('a winding road and slow readings', () => { const wind = Array.from({ length: 600 }, (_, i) => [12 * Math.cos(Math.sin(i / 6) * 1.4), 12 * Math.sin(Math.sin(i / 6) * 1.4), 12]); for (let seed = 1; seed <= 20; seed++) { assert.ok(Math.abs(off(drive(wind, { seed }))) < 0.03); assert.ok(Math.abs(off(drive(block(20), { seed, every: 10 }))) < 0.10); } });
test('a weak signal between tall buildings stays within 10 percent', () => { for (let seed = 1; seed <= 20; seed++) { const r = drive(block(20), { seed, wrong: 12, acc: 25 }); assert.ok(Math.abs(off(r)) < 0.10, `${seed}: ${off(r)}`); } });
test('a parked car adds almost nothing in an hour', () => { for (const speed of [true, false]) for (let seed = 1; seed <= 20; seed++) { const m = drive([[0, 0, 3600]], { seed, speed }).track.meters; assert.ok(m < 100, `${seed} ${speed}: ${m}`); } });
test('one wild reading does not add miles', () => {
  let t = M.begin(0); for (let i = 1; i <= 100; i++) t = M.add(t, { lat: LAT, lon: LON + i * 20 / SIDE, acc: 8, speed: 20, t: i * 1000 });
  const before = t.meters; t = M.add(t, { lat: LAT + 0.5, lon: LON, acc: 8, speed: 20, t: 101000 }); assert.equal(t.meters, before);
  t = M.add(t, { lat: LAT, lon: LON + 102 * 20 / SIDE, acc: 8, speed: 20, t: 102000 }); assert.ok(Math.abs(t.meters - 101 * 20) < 25);
});
test('useless readings change nothing', () => {
  const t = M.add(M.begin(0), { lat: LAT, lon: LON, acc: 8, speed: 0, t: 1000 }), ok = { lat: LAT, lon: LON + 0.01, acc: 8, speed: 20, t: 60000 };
  for (const bad of [{ acc: 500 }, { acc: null }, { acc: NaN }, { acc: -1 }, { lat: null }, { lat: 95 }, { lon: undefined }, { t: 1000 }, { t: 500 }]) assert.equal(M.add(t, { ...ok, ...bad }), t, JSON.stringify(bad));
});
test('a pause is measured straight across, and is told', () => {
  const r = drive([[6000, 0, 20], [6000, 0, 20]], { skip: (t) => t > 100 && t < 400 }); assert.ok(Math.abs(off(r)) < 0.03); assert.ok(Math.abs(r.track.gapMs - 300000) < 3000); assert.ok(Math.abs(r.track.gapMeters - 6000) < 100);
  const round = drive([[6000, 0, 20], [-6000, 0, 20]], { skip: (t) => t > 10 && t < 590 }); assert.ok(round.track.meters < 1500, 'out and back while paused is short, which is why the page says so'); assert.ok(round.track.gapMs > 570000);
});
test('a short tunnel is not called a pause', () => { const r = drive([[6000, 0, 20]], { skip: (t) => t > 100 && t < 125 }); assert.equal(r.track.gapMs, 0); assert.ok(Math.abs(off(r)) < 0.03); });
test('silence at the start and at the end is told', () => {
  const late = M.add(M.begin(0), { lat: LAT, lon: LON, acc: 8, speed: 0, t: 90000 }); assert.equal(late.gapMs, 90000);
  assert.equal(M.finish(late, 100000).gapMs, 90000); assert.equal(M.finish(late, 390000).gapMs, 390000); assert.equal(M.finish(M.begin(0), 60000).gapMs, 60000);
});

// ---- The records
test('each drive is priced by its own date', () => {
  assert.equal(M.rate('2026-06-30'), 725); assert.equal(M.rate('2026-07-01'), 760); assert.equal(M.rate('2025-12-31'), null); assert.equal(M.rate('2026-12-31'), 760); assert.equal(M.rate('2027-01-01'), 765); assert.equal(M.rate('2027-12-31'), 765); assert.equal(M.rate('2028-01-01'), null);
  const y = M.year([g('2026-07-01', 1000), g('2026-06-30', 1000)], '2026'); assert.equal(y.miles, 200); assert.equal(y.amount, '148.50'); assert.equal(y.rows[0].day, '2026-06-30');
});
test('tenths of a mile add up exactly, old drives and new together', () => { const y = M.year([...Array.from({ length: 500 }, (_, i) => s('2026-07-02', i, i + 0.1)), ...Array.from({ length: 500 }, (_, i) => g('2026-07-02', 1, { began: i }))], '2026'); assert.equal(y.miles, 100); assert.equal(y.amount, '76.00'); });
test('drives of one day stay in order', () => { assert.deepEqual(M.year([s('2026-12-01', 48215, 48220), s('2026-12-01', 48210.4, 48214)], '2026').rows.map((r) => r.start), [48210.4, 48215]); assert.deepEqual(M.year([g('2026-12-01', 5, { began: 30, ended: 40 }), g('2026-12-01', 5, { began: 10, ended: 20 })], '2026').rows.map((r) => r.began), [10, 30]); });
test('a drive still open is not counted', () => { assert.equal(M.year([s('2026-08-01', 5, null)], '2026').miles, 0); assert.equal(M.year([g('2026-08-01', null, { ended: null, track: M.begin(1000) })], '2026').miles, 0); });
test('a 2027 drive gets the 2027 rate, and a purpose is only what was typed', () => { const c = M.csv([g('2027-01-01', 100), g('2027-01-02', 100, { note: 'Airport run' })], '2027'); assert.match(c, /2027-01-01,[^,]*,[^,]*,10,,0\.765,7\.65,/); assert.match(c, /2027-01-02,[^,]*,[^,]*,10,Airport run,0\.765,7\.65,/); assert.ok(!/Lyft/.test(c)); });
test('no rate: miles yes, dollars no, and it says so', () => { const y = M.year([g('2028-01-01', 100)], '2028'); assert.deepEqual([y.miles, y.amount, y.unpriced], [10, '0.00', 1]); assert.match(M.csv([g('2028-01-01', 100)], '2028'), /no rate yet/); });
test('typed numbers', () => { for (const [t, n] of [['48210', 48210], [' 48,210.4 ', 48210.4], ['1,234,567', 1234567], ['0', 0]]) assert.equal(M.number(t), n); for (const t of ['', 'abc', '-5', '1.25', '1e5', '12345678', '4,82', '48 210', 'NaN', null]) assert.equal(M.number(t), null, String(t)); });
test('days', () => { assert.ok(M.realDay('2028-02-29')); for (const d of ['2026-02-29', '2026-13-01', '', null, '2026-1-1']) assert.ok(!M.realDay(d)); assert.equal(M.today(new Date(2026, 11, 31, 23, 59)), '2026-12-31'); });
test('the spreadsheet says how each drive was measured, and cannot run a note', () => {
  const at = (h, m) => new Date(2026, 11, 1, h, m).getTime();
  const c = M.csv([s('2026-12-01', 1, 2, '=HYPERLINK("x"),y'), g('2026-12-01', 123, { began: at(9, 5), ended: at(10, 0), gapMin: 8 }), g('2026-12-02', 40, { how: 'hand', began: at(12, 0), ended: at(12, 0) })], '2026');
  assert.match(c, /"'=HYPERLINK\(""x""\),y".*Odometer 1 to 2\r\n/); assert.match(c, /2026-12-01,09:05,10:00,12\.3,,0\.760,9\.35,"Phone location, not tracked for 8 min"/); assert.match(c, /2026-12-02,,,4,,0\.760,3\.04,Typed by hand/); assert.match(c, /Total,,,17\.3,,,13\.15,\r\n$/);
});
test('a copy comes back the same, a damaged one is refused whole', () => {
  const a = [s('2026-12-01', 1, 2.5, 'x'), s('2026-12-02', 3, null), g('2026-12-03', 55, { gapMin: 2 }), g('2026-12-04', null, { began: 5000, ended: null, track: { meters: 5.5, gapMeters: 0, gapMs: 0, at: { lat: 1, lon: 2, t: 6000 }, seen: 6000, run: null, v: 0 } })]; assert.deepEqual(M.read(M.write(a)), a);
  const bad = (f) => { const d = JSON.parse(M.write(a)); f(d.shifts, d); return M.read(JSON.stringify(d)); };
  for (const f of [(x) => { x[0].end = 0; }, (x) => { x[0].day = '2026-02-30'; }, (x) => { x[0].start = '1'; }, (x) => { x[1].id = x[0].id; }, (x) => { x[0].end = null; }, (x, d) => { d.v = 3; }, (x, d) => { d.v = 1; }, (x, d) => { d.shifts = null; }, (x) => { x[0] = null; }, (x) => { delete x[0].note; },
    (x) => { x[2].tenths = 5.5; }, (x) => { x[2].tenths = -1; }, (x) => { x[2].tenths = null; }, (x) => { x[2].ended = 1; }, (x) => { x[2].how = 'guess'; }, (x) => { x[2].gapMin = '2'; }, (x) => { x[2].ended = null; }, (x) => { delete x[3].track; }, (x) => { x[3].track.meters = null; }, (x) => { x[3].track.at.lat = 'x'; }, (x) => { x[3].track.seen = null; }, (x) => { x[3].track.run = -1; }, (x) => { delete x[3].track.v; }]) assert.equal(bad(f), null, String(f));
  assert.equal(M.read('nope'), null); assert.equal(M.read(null), null);
});
test('records from the first version open as they are', () => assert.deepEqual(M.read('{"app":"mileage-log","v":1,"shifts":[{"id":"a","day":"2026-12-25","start":48210,"end":48214,"note":""},{"id":"b","day":"2026-12-25","start":48220,"end":null,"note":""}]}').map((x) => x.end), [48214, null]));
test('a parked car with a weak signal and no speed adds nothing, and corners are not cut', () => {
  const at = (x, y, t, more) => ({ lat: 33.45 + y / 110922, lon: -112.07 + x / 92880, acc: 8, speed: 12, t, ...more });
  const miles = (spots) => spots.reduce(M.add, M.begin(0)).meters / 1609.344;
  assert.equal(miles(Array.from({ length: 600 }, (_, i) => at(i % 2 ? 60 : 0, i % 3 ? 40 : 0, (i + 1) * 4000, { acc: 35, speed: null }))), 0);
  const zigzag = [at(0, 0, 0 + 1000)]; let x = 0, y = 0; for (let i = 0; i < 400; i++) { if (i % 16 < 8) x += 12; else y += 12; zigzag.push(at(x, y, (i + 2) * 1000)); }
  assert.ok(Math.abs(miles(zigzag) / (400 * 12 / 1609.344) - 1) < 0.03);
});
test('a first spot two miles off is dropped, not driven', () => {
  let t = M.add(M.begin(0), { lat: 33.45, lon: -112.03, acc: 10, speed: 20, t: 1000 });
  for (let i = 2; i < 300; i++) t = M.add(t, { lat: 33.45 + 20 * i / 110922, lon: -112.07, acc: 8, speed: 20, t: i * 1000 });
  assert.ok(Math.abs(t.meters - 20 * 297) < 40);
});
