// Mileage log: the sums, with no page, no storage and no phone, so they can be tested alone.
(function (root) {
  // Business rate in tenths of a cent a mile. Checked on irs.gov 2026-12-29. Add a line when the IRS sets a new rate.
  const RATES = [
    { from: '2026-01-01', to: '2026-06-30', tenths: 725 },
    { from: '2026-07-01', to: '2026-12-31', tenths: 760 },
    { from: '2027-01-01', to: '2027-12-31', tenths: 765 },
  ];
  const METERS = 1609.344, DAY = /^\d{4}-\d{2}-\d{2}$/;
  const realDay = (d) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const rate = (day) => (RATES.find((r) => day >= r.from && day <= r.to) || {}).tenths ?? null;

  // A number of miles or an odometer number, whole or with one decimal: "48,210" or "48210.4". Anything else is null.
  function number(text) {
    const t = String(text).trim().replace(/,(?=\d{3}(\D|$))/g, '');
    return /^\d{1,7}(\.\d)?$/.test(t) ? Number(t) : null;
  }

  // ---- The phone's location, turned into distance ----
  const POOR = 65;     // a spot vaguer than this many meters is not used
  const STEP = 30;     // the least movement that counts, so a parked car adds nothing
  const STEADY = 5000; // readings at least this often let the phone's own speed measure the road between two spots
  const FASTEST = 60;  // meters a second (134 mph): anything faster is a bad reading
  const BLIND = 30000; // more than this many milliseconds with no good reading is a gap in the tracking
  const apart = (a, b) => { // meters between two spots on the ground
    const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lon - a.lon) * r / 2);
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y)));
  };
  const begin = (t) => ({ meters: 0, gapMeters: 0, gapMs: 0, at: null, seen: t, run: null, v: 0 });
  // One reading {lat, lon, acc, speed, t} added to a track. Gives back a new track, or the same one if the reading is no use.
  // `at` is the last spot that counted. `seen` is when the last good reading came, or when the drive began.
  // `run` is the road since `at` by the phone's own speed, corners included, or null when the phone does not tell it. `v` is its last speed.
  function add(track, p) {
    if (![p.lat, p.lon, p.acc, p.t].every(Number.isFinite) || p.acc < 0 || p.acc > POOR || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return track;
    const spot = { lat: p.lat, lon: p.lon, t: p.t };
    const quiet = p.t - track.seen, gap = quiet > BLIND, told = Number.isFinite(p.speed) && p.speed >= 0 && p.speed <= FASTEST;
    const here = { at: spot, seen: p.t, run: told ? 0 : null, v: told ? p.speed : 0 };
    if (!track.at) return { ...track, ...here, gapMs: track.gapMs + (gap ? quiet : 0) };
    if (quiet <= 0) return track;
    const d = apart(track.at, p);
    if (d / ((p.t - track.at.t) / 1000) > FASTEST) return track.meters ? track : { ...track, ...here }; // nothing counted yet: the first spot may be the wrong one
    if (gap) { // straight across: the real road was at least this long
      const moved = d >= Math.max(STEP, 2 * p.acc);
      return { ...track, ...here, meters: track.meters + (moved ? d : 0), gapMeters: track.gapMeters + (moved ? d : 0), gapMs: track.gapMs + quiet, at: moved ? spot : track.at };
    }
    const run = told && track.run !== null && quiet <= STEADY ? track.run + (track.v + p.speed) / 2 * quiet / 1000 : null;
    // With no speed from the phone, a weak signal can wander like a slow car, so it must move much further.
    if (told && p.speed < 0.7 || d < Math.max(STEP, (told ? 1.5 : 3) * p.acc)) return { ...track, seen: p.t, run, v: here.v };
    // The speed measures the road; the two spots keep it honest.
    return { ...track, ...here, meters: track.meters + (run === null ? d : Math.min(Math.max(run, d - 2 * p.acc), 1.5 * d + STEP)) };
  }
  // Closes a track at time t: silence before Stop is a gap too.
  const finish = (track, t) => { const quiet = t - track.seen; return quiet > BLIND ? { ...track, gapMs: track.gapMs + quiet } : track; };
  const tenthsOf = (meters) => Math.round(meters / METERS * 10);

  // ---- The drives ----
  // By phone: { id, day, began, ended, tenths, gapMin, note, how: 'phone' | 'hand' }. From the first version: { id, day, start, end, note } with odometer numbers.
  const old = (s) => s.how === undefined;
  const finished = (s) => (old(s) ? s.end !== null : s.ended !== null);
  const tenthMiles = (s) => (old(s) ? Math.round(s.end * 10) - Math.round(s.start * 10) : s.tenths);
  const miles = (s) => tenthMiles(s) / 10;
  const raw = (s) => { const r = rate(s.day); return r === null ? null : (tenthMiles(s) * r) / 10000; }; // dollars
  const dollars = (n) => (Math.round(n * 100 + 1e-6) / 100).toFixed(2);
  const order = (a, b) => (a.day !== b.day ? (a.day < b.day ? -1 : 1) : old(a) !== old(b) ? (old(a) ? -1 : 1) : old(a) ? a.start - b.start : a.began - b.began);

  function year(shifts, y) {
    const rows = shifts.filter((s) => finished(s) && s.day.startsWith(`${y}-`)).sort(order);
    const unpriced = rows.filter((s) => rate(s.day) === null).length;
    return { rows, unpriced, gaps: rows.filter((s) => s.gapMin > 0).length, miles: rows.reduce((n, s) => n + tenthMiles(s), 0) / 10, amount: dollars(rows.reduce((n, s) => n + (raw(s) || 0), 0)) };
  }
  const clock = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const source = (s) => (old(s) ? `Odometer ${s.start} to ${s.end}` : s.how === 'hand' ? 'Typed by hand' : s.gapMin ? `Phone location, not tracked for ${s.gapMin} min` : 'Phone location');
  // A spreadsheet runs a cell that starts with = + - or @, so such a note gets a leading apostrophe.
  const cell = (v) => { let t = String(v); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  function csv(shifts, y) {
    const t = year(shifts, y);
    const lines = [['Date', 'Started', 'Stopped', 'Miles', 'Purpose', 'Rate per mile', 'Amount', 'How it was measured']];
    for (const s of t.rows) { const r = rate(s.day), timed = !old(s) && s.began !== s.ended; lines.push([s.day, timed ? clock(s.began) : '', timed ? clock(s.ended) : '', miles(s), s.note, r === null ? 'no rate yet' : (r / 1000).toFixed(3), r === null ? '' : dollars(raw(s)), source(s)]); }
    lines.push(['Total', '', '', t.miles, '', '', t.amount, '']);
    return '\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // Reads a saved copy, from this version or the first. Refuses the whole file if any part is wrong, so a bad copy never replaces good records.
  function read(text) {
    let d; try { d = JSON.parse(text); } catch { return null; }
    if (!d || d.app !== 'mileage-log' || (d.v !== 1 && d.v !== 2) || !Array.isArray(d.shifts) || d.shifts.length > 20000) return null;
    const num = (n) => typeof n === 'number' && n === number(n), whole = (n, top) => Number.isInteger(n) && n >= 0 && n <= top, time = (n) => whole(n, 8.64e15);
    const size = (n) => Number.isFinite(n) && n >= 0;
    const place = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.t);
    const track = (t) => t && size(t.meters) && size(t.gapMeters) && size(t.gapMs) && Number.isFinite(t.seen) && (t.at === null || place(t.at)) && (t.run === null || size(t.run)) && size(t.v);
    const ok = d.shifts.every((s) => s && typeof s.id === 'string' && realDay(s.day) && typeof s.note === 'string' && s.note.length <= 200 && (old(s)
      ? num(s.start) && (s.end === null || (num(s.end) && s.end >= s.start))
      : d.v === 2 && (s.how === 'phone' || s.how === 'hand') && time(s.began) && whole(s.gapMin, 1e6)
        && (s.ended === null ? s.how === 'phone' && s.tenths === null && track(s.track) : time(s.ended) && s.ended >= s.began && whole(s.tenths, 99999999))));
    if (!ok || d.shifts.filter((s) => old(s) && s.end === null).length > 1 || d.shifts.filter((s) => !old(s) && s.ended === null).length > 1 || new Set(d.shifts.map((s) => s.id)).size !== d.shifts.length) return null;
    return d.shifts.map((s) => (old(s) ? { id: s.id, day: s.day, start: s.start, end: s.end, note: s.note }
      : { id: s.id, day: s.day, began: s.began, ended: s.ended, tenths: s.tenths, gapMin: s.gapMin, note: s.note, how: s.how, ...(s.ended === null ? { track: { meters: s.track.meters, gapMeters: s.track.gapMeters, gapMs: s.track.gapMs, at: s.track.at && { lat: s.track.at.lat, lon: s.track.at.lon, t: s.track.at.t }, seen: s.track.seen, run: s.track.run, v: s.track.v } } : {}) }));
  }
  const write = (shifts) => JSON.stringify({ app: 'mileage-log', v: 2, shifts });
  const api = { RATES, BLIND, realDay, today, rate, number, apart, begin, add, finish, tenthsOf, old, finished, miles, dollars, raw, order, year, clock, csv, read, write };
  if (typeof module === 'object') module.exports = api; else root.Miles = api;
})(this);
