(() => {
  const $ = (id) => document.getElementById(id), KEY = 'mileage-log', COPIED = 'mileage-log-copied', UNREAD = 'mileage-log-unreadable';
  let shifts = [], editing = null, locked = false, watch = null, lock = null, trouble = '', good = 0, acc = null, unsaved = false;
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
    try { localStorage.setItem(KEY, Miles.write(next)); if (localStorage.getItem(COPIED)) localStorage.setItem(COPIED, 'old'); } catch { say('The phone could not save that. Free some space, then try again.', true); return false; }
    shifts = next; unsaved = false; return true;
  }
  const open = () => shifts.find((s) => s.how === 'phone' && s.ended === null);
  const nice = (day) => new Date(`${day}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const hour = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const num = (n) => n.toLocaleString('en-US');
  const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const span = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`; };
  const gapMin = (ms) => (ms > 0 ? Math.max(1, Math.round(ms / 60000)) : 0);

  // ---- While driving ----
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const blocked = () => (navigator.standalone === true
    ? 'The phone did not share its location. Open this page in Safari instead of from the Home Screen icon, and tap Allow.'
    : apple ? 'The phone did not share its location. Open Settings, Privacy & Security, Location Services, Safari Websites, choose While Using the App, then come back and tap Start.'
      : 'The phone did not share its location. Allow location for this page in the browser settings, then tap Start.');
  async function stayOn() {
    if (!navigator.wakeLock || document.hidden || !open()) return;
    try { const got = await navigator.wakeLock.request('screen'); if (!open()) return got.release(); lock = got; got.addEventListener('release', () => { if (lock === got) lock = null; live(); }); } catch { lock = null; }
    live();
  }
  function follow() {
    if (watch !== null || !open()) return;
    if (!navigator.geolocation) { trouble = 'This browser cannot give a location.'; return live(); }
    watch = navigator.geolocation.watchPosition((p) => {
      const o = open(); if (!o) return;
      const c = p.coords, was = o.track, t = Date.now(), next = Miles.add(was, { lat: c.latitude, lon: c.longitude, acc: c.accuracy, speed: c.speed, t });
      acc = c.accuracy; if (next !== was) { good = t; trouble = ''; }
      if (next === was) return live();
      const list = shifts.map((s) => (s === o ? { ...o, track: next } : s));
      // Written down when the car has moved, or every ten seconds, so a closed page loses nothing.
      if (next.at !== was.at || next.gapMs !== was.gapMs || t - (follow.saved || 0) > 10000) { if (save(list)) follow.saved = t; else { shifts = list; unsaved = true; } } else { shifts = list; unsaved = true; }
      live();
    }, (err) => {
      const o = open();
      if (err.code === 1) {
        leave(); trouble = blocked();
        if (o && !o.track.at && save(shifts.filter((s) => s !== o))) { say(blocked(), true); show(); return; }
      }
      live();
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function leave() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; if (lock) { const l = lock; lock = null; l.release().catch(() => {}); } }
  function live() {
    const o = open(); document.body.classList.toggle('driving', !!o); $('live').hidden = !o; if (!o) return;
    $('dist').textContent = (Miles.tenthsOf(o.track.meters) / 10).toFixed(1);
    $('since').textContent = `Started at ${hour(o.began)}, ${span(Date.now() - o.began)} ago`;
    const quiet = Date.now() - good, on = good && quiet < 15000;
    $('light').className = on ? 'on' : '';
    $('signal').textContent = trouble || (on ? 'Tracking' : o.track.at ? 'Waiting for the location signal' : acc !== null ? 'Finding your spot. The signal is still weak.' : 'Finding your spot');
    $('screen').textContent = lock ? 'Leave this page on the screen. It keeps the screen on.' : 'Leave this page on the screen, and do not let the screen turn off.';
    const g = gapMin(o.track.gapMs); $('gap').hidden = !g; $('gap').textContent = g ? `Tracking stopped for ${span(o.track.gapMs)} while this page was not on the screen. That part is measured in a straight line, so the miles may be short.` : '';
  }
  $('go').onclick = () => {
    const o = open();
    if (!o) {
      const t = Date.now(); good = 0; acc = null; trouble = '';
      if (!save([...shifts, { id: newId(), day: Miles.today(), began: t, ended: null, tenths: null, gapMin: 0, note: '', how: 'phone', track: Miles.begin(t) }])) return;
      say(''); show(); follow(); stayOn(); return; // the ask for the location comes straight from the tap
    }
    const t = Date.now(), track = Miles.finish(o.track, t), done = { id: o.id, day: o.day, began: o.began, ended: t, tenths: Miles.tenthsOf(track.meters), gapMin: gapMin(track.gapMs), note: o.note, how: 'phone' };
    const nothing = done.tenths === 0 && !done.gapMin;
    if (!save(nothing ? shifts.filter((s) => s !== o) : shifts.map((s) => (s === o ? done : s)))) return;
    leave();
    say(nothing ? 'The car did not move, so there is nothing to save.' : `Saved: ${num(Miles.miles(done))} miles.${done.gapMin ? ` The phone did not track ${span(done.gapMin * 60000)} of it. If the miles look short, tap Fix.` : ''}`, !nothing && done.gapMin > 0);
    show();
  };
  setInterval(() => { if (!document.hidden && open()) live(); }, 1000);

  // ---- The records ----
  function show() {
    const o = open();
    $('state').textContent = o ? 'Driving' : 'Not driving';
    $('hint').hidden = !!o; $('hint').textContent = locked ? 'Your saved records could not be read. They have not been erased. Use "Bring back a copy" below.' : 'Tap Start when you begin driving. The phone counts the miles.';
    $('go').textContent = o ? 'Stop' : 'Start'; $('go').className = o ? 'go stop' : 'go';
    const years = [...new Set([Miles.today().slice(0, 4), ...shifts.map((s) => s.day.slice(0, 4))])].sort().reverse(), was = $('yr').value;
    $('yr').replaceChildren(...years.map((y) => new Option(y, y))); $('yr').value = years.includes(was) ? was : years[0];
    const t = Miles.year(shifts, $('yr').value);
    $('tot').textContent = `${num(t.miles)} miles`; $('amt').textContent = `$${Number(t.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })} at the IRS mileage rate`;
    $('unpriced').hidden = !t.unpriced; $('unpriced').textContent = `${t.unpriced} drive${t.unpriced === 1 ? ' has' : 's have'} no IRS rate in this log yet. The miles are counted, not the dollars.`;
    const unfinished = shifts.filter((s) => Miles.old(s) && s.end === null && s.day.startsWith($('yr').value));
    $('list').replaceChildren(...[...unfinished, ...t.rows.slice().reverse()].map(line));
    if (!$('list').children.length) { const li = document.createElement('li'); li.textContent = 'No finished drives yet.'; $('list').append(li); }
    const c = localStorage.getItem(COPIED);
    $('saved').textContent = !shifts.length ? 'Nothing to copy yet.' : c === null ? 'You have not saved a copy yet. If the phone is lost, so are the records.' : c === 'new' ? 'Your copy is up to date.' : 'Your drives have changed since your last copy.';
    live();
  }
  function line(s) {
    const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('button'), done = Miles.finished(s);
    d.textContent = `${nice(s.day)}: ${done ? `${num(Miles.miles(s))} miles` : 'not finished'}`;
    const sm = document.createElement('small'), about = Miles.old(s) ? `Odometer ${num(s.start)} to ${done ? num(s.end) : '...'}` : s.how === 'hand' ? 'Typed by hand' : `${hour(s.began)} to ${hour(s.ended)}${s.gapMin ? `, not tracked for ${span(s.gapMin * 60000)}` : ''}`;
    sm.textContent = `${about}${s.note ? `, ${s.note}` : ''}`; d.append(document.createElement('br'), sm);
    b.textContent = 'Fix'; b.className = 'noprint'; b.setAttribute('aria-label', `Fix ${nice(s.day)}`); b.onclick = () => edit(s); li.append(d, b); return li;
  }

  function edit(s) {
    editing = s; const odo = s.id !== null && Miles.old(s);
    $('edit').hidden = false; $('etitle').textContent = s.id === null ? 'Add a drive you missed' : 'Fix this drive'; $('del').hidden = s.id === null;
    $('odobox').hidden = !odo; $('mbox').hidden = odo; $('ed').value = s.day; $('en').value = s.note;
    if (odo) { $('es').value = s.start; $('ee').value = s.end ?? ''; } else $('em').value = s.id === null ? '' : Miles.miles(s);
    $('emsg').textContent = ''; $('edit').scrollIntoView({ block: 'center' }); $(odo || s.id === null ? 'ed' : 'em').focus();
  }
  $('add').onclick = () => edit({ id: null, day: Miles.today(), note: '', how: 'hand' });
  const done = () => { editing = null; $('edit').hidden = true; show(); };
  $('cancel').onclick = done;
  $('del').onclick = () => { if (confirm('Delete this drive? This cannot be undone.') && save(shifts.filter((s) => s.id !== editing.id))) { say('Deleted.'); done(); } };
  $('ef').onsubmit = (e) => {
    e.preventDefault();
    const day = $('ed').value, note = $('en').value.trim(), wrong = (t) => { $('emsg').textContent = t; };
    if (!Miles.realDay(day)) return wrong('Pick a date.');
    let next;
    if (editing.id !== null && Miles.old(editing)) {
      const start = Miles.number($('es').value), end = Miles.number($('ee').value);
      if (start === null) return wrong('Check the start number.'); if (end === null) return wrong('Check the end number.'); if (end < start) return wrong('The end is lower than the start.');
      next = shifts.map((s) => (s.id === editing.id ? { ...s, day, start, end, note } : s));
    } else {
      const m = Miles.number($('em').value); if (m === null || m === 0) return wrong('Type the miles, like 12.4.');
      const tenths = Math.round(m * 10), noon = new Date(`${day}T12:00`).getTime();
      if (editing.id === null) next = [...shifts, { id: newId(), day, began: noon, ended: noon, tenths, gapMin: 0, note, how: 'hand' }];
      else { const same = tenths === editing.tenths; next = shifts.map((s) => (s.id === editing.id ? { ...s, day, tenths, note, how: same ? s.how : 'hand', gapMin: same ? s.gapMin : 0 } : s)); }
    }
    if (save(next)) { say(editing.id === null ? 'Added.' : 'Fixed.'); done(); } else wrong($('msg').textContent);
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
    if (open()) return say('Stop the drive first, then save a copy.', true);
    if (await hand(`Mileage copy ${Miles.today()}.json`, 'application/json', Miles.write(shifts))) { try { localStorage.setItem(COPIED, 'new'); } catch { /* only a reminder */ } show(); }
  };
  $('restore').onclick = () => (open() ? say('Stop the drive first, then bring back a copy.', true) : $('file').click());
  $('file').onchange = async () => {
    const f = $('file').files[0]; $('file').value = ''; if (!f) return;
    const got = Miles.read(await f.text());
    if (!got || got.some((s) => !Miles.old(s) && s.ended === null)) return say('That file is not a mileage copy, or it is damaged. Nothing was changed.', true);
    if (!confirm(`The copy has ${got.length} drives. This phone has ${locked ? 'records it cannot read' : `${shifts.length} drives`}. Replace what is on this phone?`)) return;
    try { if (locked) localStorage.setItem(UNREAD, localStorage.getItem(KEY)); } catch { return say('There was no room to keep the old records, so nothing was changed.', true); }
    const was = locked; locked = false;
    if (save(got)) { say('Your copy is back.'); show(); } else locked = was;
  };
  $('yr').onchange = show;
  // Another open copy of this page changed the records. The copy on the screen goes on; the other one lets go and reads them again.
  addEventListener('storage', (e) => { if (e.key === KEY && (document.hidden || watch === null)) { leave(); load(); show(); } });
  addEventListener('pagehide', () => { if (open()) save(shifts); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (open()) save(shifts); return; }
    if (!unsaved) load();
    leave(); follow(); stayOn(); // iPhones stop a page that is not on the screen; ask again on return
    if (!editing) show();
  });

  $('home').hidden = !apple;
  try { load(); } catch { locked = true; }
  show(); follow(); stayOn(); // a drive that was still open goes on
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
})();
