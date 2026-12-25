(() => {
  const $ = (id) => document.getElementById(id), KEY = 'mileage-log', COPIED = 'mileage-log-copied', UNREAD = 'mileage-log-unreadable';
  let shifts = [], editing = null, locked = false;
  const load = () => {
    const text = localStorage.getItem(KEY);
    if (text === null) { shifts = []; return; }
    const got = Miles.read(text);
    if (got) { shifts = got; return; }
    locked = true; // never write over records this version cannot read
  };
  const say = (t, bad) => { $('msg').textContent = t; $('msg').className = `msg${bad ? ' bad' : ''}`; };
  function save(next) {
    if (locked) { say('Your saved records could not be read, so nothing was changed. Bring back a copy first.', true); return false; }
    try { localStorage.setItem(KEY, Miles.write(next)); if (localStorage.getItem(COPIED)) localStorage.setItem(COPIED, 'old'); } catch { say('The phone could not save that. Nothing was changed. Free some space, then try again.', true); return false; }
    shifts = next; return true;
  }
  const open = () => shifts.find((s) => s.end === null);
  const nice = (day) => new Date(`${day}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const num = (n) => n.toLocaleString('en-US');

  function show() {
    const o = open();
    $('state').textContent = o ? 'Driving' : 'Not driving';
    $('hint').textContent = locked ? 'Your saved records could not be read. They have not been erased. Use "Bring back a copy" below.'
      : o ? `Started ${o.day === Miles.today() ? 'today' : nice(o.day)} at ${num(o.start)}.${o.day === Miles.today() ? '' : ' Type the number from when you stopped.'}` : 'Type the number on the dashboard when you start.';
    $('go').textContent = o ? 'Stop' : 'Start'; $('go').className = o ? 'go stop' : 'go';
    const years = [...new Set([Miles.today().slice(0, 4), ...shifts.map((s) => s.day.slice(0, 4))])].sort().reverse(), was = $('yr').value;
    $('yr').replaceChildren(...years.map((y) => new Option(y, y))); $('yr').value = years.includes(was) ? was : years[0];
    const t = Miles.year(shifts, $('yr').value);
    $('tot').textContent = `${num(t.miles)} miles`; $('amt').textContent = `$${num(Number(t.amount)).replace(/(\.\d)$/, '$10')} at the IRS mileage rate`;
    $('unpriced').hidden = !t.unpriced; $('unpriced').textContent = `${t.unpriced} drive${t.unpriced === 1 ? ' has' : 's have'} no IRS rate in this log yet. The miles are counted, not the dollars.`;
    $('list').replaceChildren(...t.rows.slice().reverse().map(line));
    if (!t.rows.length) { const li = document.createElement('li'); li.textContent = 'No finished drives yet.'; $('list').append(li); }
    if (o) $('list').prepend(line(o));
    const c = localStorage.getItem(COPIED);
    $('saved').textContent = !shifts.length ? 'Nothing to copy yet.' : c === null ? 'You have not saved a copy yet. If the phone is lost, so are the records.' : c === 'new' ? 'Your copy is up to date.' : 'Your drives have changed since your last copy.';
  }
  function line(s) {
    const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('button');
    d.textContent = `${nice(s.day)}: ${s.end === null ? 'driving now' : `${num(Miles.miles(s))} miles`}`;
    const sm = document.createElement('small'); sm.textContent = `${num(s.start)} to ${s.end === null ? '...' : num(s.end)}${s.note ? `, ${s.note}` : ''}`; d.append(document.createElement('br'), sm);
    b.textContent = 'Fix'; b.className = 'noprint'; b.setAttribute('aria-label', `Fix ${nice(s.day)}`); b.onclick = () => edit(s); li.append(d, b); return li;
  }

  $('f').onsubmit = (e) => {
    e.preventDefault();
    const n = Miles.odometer($('odo').value), o = open();
    if (n === null) return say('Type the odometer number, like 48210.', true);
    if (o) {
      if (n < o.start) return say(`That is lower than your start, ${num(o.start)}. Check the number.`, true);
      if (n - o.start > 1000 && !confirm(`That is ${num(Math.round((n - o.start) * 10) / 10)} miles for one drive. Is that right?`)) return;
      if (!save(shifts.map((s) => (s === o ? { ...s, end: n } : s)))) return;
      say(`Saved: ${num(Miles.miles({ ...o, end: n }))} miles.`);
    } else {
      const last = Math.max(0, ...shifts.map((s) => s.end));
      if (n < last && !confirm(`Your last number was ${num(last)}. This one is lower. Use it anyway?`)) return;
      if (!save([...shifts, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, day: Miles.today(), start: n, end: null, note: '' }])) return;
      say('Started. Drive safe.');
    }
    $('odo').value = ''; $('odo').blur(); show();
  };

  function edit(s) { editing = s; $('edit').hidden = false; $('ed').value = s.day; $('es').value = s.start; $('eebox').hidden = s.end === null; $('ee').value = s.end ?? ''; $('en').value = s.note; $('emsg').textContent = ''; $('edit').scrollIntoView({ block: 'center' }); $('ed').focus(); }
  const done = () => { editing = null; $('edit').hidden = true; show(); };
  $('cancel').onclick = done;
  $('del').onclick = () => { if (confirm('Delete this drive? This cannot be undone.') && save(shifts.filter((s) => s.id !== editing.id))) { say('Deleted.'); done(); } };
  $('ef').onsubmit = (e) => {
    e.preventDefault();
    const start = Miles.odometer($('es').value), end = editing.end === null ? null : Miles.odometer($('ee').value), day = $('ed').value;
    const wrong = !Miles.realDay(day) ? 'Pick a date.' : start === null ? 'Check the start number.' : editing.end !== null && end === null ? 'Check the end number.' : end !== null && end < start ? 'The end is lower than the start.' : '';
    if (wrong) { $('emsg').textContent = wrong; return; }
    if (save(shifts.map((s) => (s.id === editing.id ? { ...s, day, start, end, note: $('en').value.trim() } : s)))) { say('Fixed.'); done(); } else $('emsg').textContent = $('msg').textContent;
  };

  // The phone's own share sheet first (Files, Mail, Dropbox); a plain download where there is none.
  async function hand(name, type, text) {
    const file = new File([text], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return true; } catch (err) { if (err.name === 'AbortError') return false; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
  }
  $('csv').onclick = () => hand(`Mileage ${$('yr').value}.csv`, 'text/csv', Miles.csv(shifts, $('yr').value));
  $('print').onclick = () => print();
  $('copy').onclick = async () => {
    if (locked) return hand('Mileage unreadable records.json', 'application/json', localStorage.getItem(KEY));
    if (await hand(`Mileage copy ${Miles.today()}.json`, 'application/json', Miles.write(shifts))) { try { localStorage.setItem(COPIED, 'new'); } catch { /* only a reminder */ } show(); }
  };
  $('restore').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const f = $('file').files[0]; $('file').value = ''; if (!f) return;
    const got = Miles.read(await f.text());
    if (!got) return say('That file is not a mileage copy, or it is damaged. Nothing was changed.', true);
    if (!confirm(`The copy has ${got.length} drives. This phone has ${locked ? 'records it cannot read' : `${shifts.length} drives`}. Replace what is on this phone?`)) return;
    try { if (locked) localStorage.setItem(UNREAD, localStorage.getItem(KEY)); } catch { return say('There was no room to keep the old records, so nothing was changed.', true); }
    const was = locked; locked = false;
    if (save(got)) { say('Your copy is back.'); show(); } else locked = was;
  };
  $('yr').onchange = show;
  addEventListener('storage', (e) => { if (e.key === KEY) { load(); show(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !editing) show(); }); // the day may have changed

  // On an iPhone, Safari and the Home Screen app keep separate records, and Safari may clear its own after a while.
  $('home').hidden = !(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) || navigator.standalone === true;
  try { load(); } catch { locked = true; }
  show();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
