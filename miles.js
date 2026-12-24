// Lyft mileage log: the sums, with no page and no storage, so they can be tested alone.
(function (root) {
  // Business rate in tenths of a cent a mile. Checked on irs.gov 2026-12-24. Add a line when the IRS sets a new rate.
  const RATES = [
    { from: '2026-01-01', to: '2026-06-30', tenths: 725 },
    { from: '2026-07-01', to: '2026-12-31', tenths: 760 },
  ];
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const realDay = (d) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const rate = (day) => (RATES.find((r) => day >= r.from && day <= r.to) || {}).tenths ?? null;

  // An odometer number, whole or with one decimal: "48,210" or "48210.4". Anything else is null.
  function odometer(text) {
    const t = String(text).trim().replace(/,(?=\d{3}(\D|$))/g, '');
    return /^\d{1,7}(\.\d)?$/.test(t) ? Number(t) : null;
  }
  const tenthMiles = (s) => Math.round(s.end * 10) - Math.round(s.start * 10);
  const miles = (s) => tenthMiles(s) / 10;
  const raw = (s) => { const r = rate(s.day); return r === null ? null : (tenthMiles(s) * r) / 10000; }; // dollars
  const dollars = (n) => (Math.round(n * 100 + 1e-6) / 100).toFixed(2);

  function year(shifts, y) {
    const rows = shifts.filter((s) => s.end !== null && s.day.startsWith(`${y}-`)).sort((a, b) => (a.day + String(a.start).padStart(9, '0') < b.day + String(b.start).padStart(9, '0') ? -1 : 1));
    const unpriced = rows.filter((s) => rate(s.day) === null).length;
    return { rows, unpriced, miles: rows.reduce((n, s) => n + tenthMiles(s), 0) / 10, amount: dollars(rows.reduce((n, s) => n + (raw(s) || 0), 0)) };
  }
  // A spreadsheet runs a cell that starts with = + - or @, so such a note gets a leading apostrophe.
  const cell = (v) => { let t = String(v); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  function csv(shifts, y) {
    const t = year(shifts, y);
    const lines = [['Date', 'Start odometer', 'End odometer', 'Miles', 'Purpose', 'Rate per mile', 'Amount']];
    for (const s of t.rows) { const r = rate(s.day); lines.push([s.day, s.start, s.end, miles(s), s.note || 'Lyft driving', r === null ? 'no rate yet' : (r / 1000).toFixed(3), r === null ? '' : dollars(raw(s))]); }
    lines.push(['Total', '', '', t.miles, '', '', t.amount]);
    return '\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // Reads a saved copy. Refuses the whole file if any part is wrong, so a bad copy never replaces good records.
  function read(text) {
    let d; try { d = JSON.parse(text); } catch { return null; }
    if (!d || d.app !== 'mileage-log' || d.v !== 1 || !Array.isArray(d.shifts) || d.shifts.length > 20000) return null;
    const num = (n) => typeof n === 'number' && n === odometer(n);
    const ok = d.shifts.every((s) => s && typeof s.id === 'string' && realDay(s.day) && num(s.start) && (s.end === null || (num(s.end) && s.end >= s.start)) && typeof s.note === 'string' && s.note.length <= 200);
    if (!ok || d.shifts.filter((s) => s.end === null).length > 1 || new Set(d.shifts.map((s) => s.id)).size !== d.shifts.length) return null;
    return d.shifts.map(({ id, day, start, end, note }) => ({ id, day, start, end, note }));
  }
  const write = (shifts) => JSON.stringify({ app: 'mileage-log', v: 1, shifts });
  const api = { RATES, realDay, today, rate, odometer, miles, dollars, raw, year, csv, read, write };
  if (typeof module === 'object') module.exports = api; else root.Miles = api;
})(this);
