const test = require('node:test'), assert = require('node:assert/strict'), M = require('./miles.js');
const s = (day, start, end, note = '') => ({ id: day + start, day, start, end, note });
test('each drive is priced by its own date', () => {
  assert.equal(M.rate('2026-06-30'), 725); assert.equal(M.rate('2026-07-01'), 760); assert.equal(M.rate('2025-12-31'), null); assert.equal(M.rate('2027-01-01'), null);
  const y = M.year([s('2026-07-01', 100, 200), s('2026-06-30', 0, 100)], '2026'); assert.equal(y.miles, 200); assert.equal(y.amount, '148.50'); assert.equal(y.rows[0].day, '2026-06-30');
});
test('tenths of a mile add up exactly', () => { const y = M.year(Array.from({ length: 1000 }, (_, i) => s('2026-07-02', i, i + 0.1)), '2026'); assert.equal(y.miles, 100); assert.equal(y.amount, '76.00'); });
test('drives of one day stay in order, tenths or not', () => assert.deepEqual(M.year([s('2026-12-01', 48215, 48220), s('2026-12-01', 48210.4, 48214)], '2026').rows.map((r) => r.start), [48210.4, 48215]));
test('a drive still open is not counted', () => assert.equal(M.year([s('2026-08-01', 5, null)], '2026').miles, 0));
test('no rate: miles yes, dollars no, and it says so', () => { const y = M.year([s('2027-01-01', 0, 10)], '2027'); assert.deepEqual([y.miles, y.amount, y.unpriced], [10, '0.00', 1]); assert.match(M.csv([s('2027-01-01', 0, 10)], '2027'), /no rate yet/); });
test('odometer numbers', () => { for (const [t, n] of [['48210', 48210], [' 48,210.4 ', 48210.4], ['1,234,567', 1234567], ['0', 0]]) assert.equal(M.odometer(t), n); for (const t of ['', 'abc', '-5', '1.25', '1e5', '12345678', '4,82', '48 210', 'NaN', null]) assert.equal(M.odometer(t), null, String(t)); });
test('days', () => { assert.ok(M.realDay('2028-02-29')); for (const d of ['2026-02-29', '2026-13-01', '', null, '2026-1-1']) assert.ok(!M.realDay(d)); assert.equal(M.today(new Date(2026, 11, 31, 23, 59)), '2026-12-31'); });
test('the spreadsheet cannot run a note', () => { const c = M.csv([s('2026-12-01', 1, 2, '=HYPERLINK("x"),y')], '2026'); assert.match(c, /"'=HYPERLINK\(""x""\),y"/); assert.match(c, /Total,,,1,,,0\.76\r\n$/); });
test('a copy comes back the same, a damaged one is refused whole', () => {
  const a = [s('2026-12-01', 1, 2.5, 'x'), s('2026-12-02', 3, null)]; assert.deepEqual(M.read(M.write(a)), a);
  const bad = (f) => { const d = JSON.parse(M.write(a)); f(d); return M.read(JSON.stringify(d)); };
  for (const f of [(d) => { d.shifts[0].end = 0; }, (d) => { d.shifts[0].day = '2026-02-30'; }, (d) => { d.shifts[0].start = '1'; }, (d) => { d.shifts[1].id = d.shifts[0].id; }, (d) => { d.shifts[0].end = null; }, (d) => { d.v = 2; }, (d) => { d.shifts = null; }, (d) => { d.shifts[0] = null; }, (d) => { delete d.shifts[0].note; }]) assert.equal(bad(f), null);
  assert.equal(M.read('nope'), null); assert.equal(M.read(null), null);
});
