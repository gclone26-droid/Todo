(() => {
  'use strict';

  const STORE_KEY = 'todo.tasks.v1';
  const $ = (id) => document.getElementById(id);

  const els = {
    list: $('list'), empty: $('empty'), emptyText: $('emptyText'),
    summary: $('summary'), bar: $('bar'), today: $('today'),
    form: $('composer'), input: $('newTask'), due: $('newDue'), duePreview: $('duePreview'),
    clear: $('clearDone'), toast: $('toast'), toastText: $('toastText'), toastUndo: $('toastUndo'),
    installBtn: $('installBtn'), iosHint: $('iosHint'), dismissHint: $('dismissHint'),
    filters: document.querySelectorAll('.filters button'),
    sheet: $('shareSheet'), sheetTitle: $('sheetTitle'), sheetDue: $('sheetDue'),
    sheetAdd: $('sheetAdd'), sheetCal: $('sheetCal'), sheetClose: $('sheetClose'),
    sheetHint: $('sheetHint'), sheetCopy: $('sheetCopy'),
  };

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(navigator.userAgent);
  const isMobile = isIOS || isAndroid;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  let tasks = load();
  let filter = 'all';
  let undoState = null;
  let toastTimer = null;

  // ---------- storage ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; }
    catch { return []; }
  }
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(tasks)); }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------- dates ----------
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function dueInfo(due) {
    if (!due) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const [y, m, d] = due.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const diff = Math.round((date - today) / 86400000);
    let label, cls = '';
    if (diff === 0) { label = 'Today'; cls = 'today'; }
    else if (diff === 1) label = 'Tomorrow';
    else if (diff === -1) { label = 'Yesterday'; cls = 'overdue'; }
    else if (diff < 0) { label = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); cls = 'overdue'; }
    else if (diff < 7) label = date.toLocaleDateString(undefined, { weekday: 'long' });
    else label = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
    return { label, cls };
  }

  // ---------- actions ----------
  function addTask(text, due) {
    text = text.trim().slice(0, 200);
    if (!text) return;
    tasks.push({ id: uid(), text, due: due || '', done: false, created: Date.now(), doneAt: 0 });
    save(); render();
  }
  function toggle(id) {
    const t = tasks.find((t) => t.id === id);
    if (!t) return;
    t.done = !t.done;
    t.doneAt = t.done ? Date.now() : 0;
    if (t.done && navigator.vibrate) navigator.vibrate(10);
    save(); render();
  }
  function updateText(id, text) {
    const t = tasks.find((t) => t.id === id);
    if (!t) return;
    if (!text.trim()) return remove(id);
    t.text = text.trim();
    save(); render();
  }
  function remove(id) {
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const [removed] = tasks.splice(idx, 1);
    save(); render();
    showToast('Task deleted', () => { tasks.splice(idx, 0, removed); save(); render(); });
  }
  function clearCompleted() {
    const before = tasks.slice();
    const n = tasks.filter((t) => t.done).length;
    tasks = tasks.filter((t) => !t.done);
    save(); render();
    showToast(`Cleared ${n} task${n === 1 ? '' : 's'}`, () => { tasks = before; save(); render(); });
  }

  function showToast(message, undo) {
    undoState = undo || null;
    els.toastUndo.hidden = !undo;
    els.toastText.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 4000);
  }
  function hideToast() { els.toast.hidden = true; undoState = null; }

  // ---------- rendering ----------
  function sorted() {
    const active = tasks.filter((t) => !t.done).sort((a, b) => {
      if (a.due && b.due) return a.due.localeCompare(b.due) || b.created - a.created;
      if (a.due) return -1;
      if (b.due) return 1;
      return b.created - a.created;
    });
    const done = tasks.filter((t) => t.done).sort((a, b) => b.doneAt - a.doneAt);
    if (filter === 'active') return active;
    if (filter === 'done') return done;
    return active.concat(done);
  }

  const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
  const X_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z"/></svg>';

  const SHARE_SVG = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';

  function render() {
    const items = sorted();
    els.list.replaceChildren(...items.map(renderItem));

    const total = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    const left = total - done;
    els.bar.style.width = total ? `${(done / total) * 100}%` : '0';
    els.summary.textContent = total === 0 ? 'No tasks yet'
      : left === 0 ? `All ${total} done 🎉`
      : `${left} left · ${done} of ${total} done`;

    els.empty.hidden = items.length > 0;
    els.emptyText.textContent =
      filter === 'done' ? 'No completed tasks yet.'
      : filter === 'active' && total ? 'All caught up!'
      : 'Nothing to do. Add a task below.';
    els.clear.hidden = done === 0 || filter === 'active';
  }

  function renderItem(t) {
    const li = document.createElement('li');
    li.className = 'item' + (t.done ? ' done' : '');
    li.dataset.id = t.id;

    const info = dueInfo(t.due);
    li.innerHTML = `
      <div class="delete-bg" aria-hidden="true">Delete</div>
      <div class="row">
        <button class="check" aria-label="${t.done ? 'Mark as not done' : 'Mark as done'}">${CHECK_SVG}</button>
        <div class="body">
          <button class="text" aria-label="Edit task"></button>
          ${info ? `<span class="due ${info.cls}">${info.label}</span>` : ''}
        </div>
        <button class="share" aria-label="Share task">${SHARE_SVG}</button>
        <button class="del" aria-label="Delete task">${X_SVG}</button>
      </div>`;
    li.querySelector('.text').textContent = t.text;
    attachSwipe(li);
    return li;
  }

  function startEdit(li) {
    const t = tasks.find((x) => x.id === li.dataset.id);
    const btn = li.querySelector('.text');
    const input = document.createElement('input');
    input.className = 'edit';
    input.value = t.text;
    input.maxLength = 200;
    input.setAttribute('enterkeyhint', 'done');
    btn.replaceWith(input);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      commit ? updateText(t.id, input.value) : render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  // ---------- swipe left to delete ----------
  function attachSwipe(li) {
    const row = li.querySelector('.row');
    let startX = 0, startY = 0, dx = 0, tracking = false, swiping = false;

    row.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || e.target.closest('input')) return;
      tracking = true; swiping = false; dx = 0;
      startX = e.clientX; startY = e.clientY;
    });
    row.addEventListener('pointermove', (e) => {
      if (!tracking) return;
      const mx = e.clientX - startX, my = e.clientY - startY;
      if (!swiping) {
        if (Math.abs(my) > 10) { tracking = false; return; }
        if (Math.abs(mx) > 10) { swiping = true; li.classList.add('dragging'); try { row.setPointerCapture(e.pointerId); } catch {} }
      }
      if (swiping) {
        dx = Math.min(0, mx);
        row.style.transform = `translateX(${dx}px)`;
      }
    });
    const end = () => {
      if (!tracking) return;
      tracking = false;
      li.classList.remove('dragging');
      if (swiping && dx < -Math.min(120, row.offsetWidth * 0.35)) {
        li.classList.add('removing');
        row.style.transform = 'translateX(-100%)';
        setTimeout(() => remove(li.dataset.id), 180);
      } else {
        row.style.transform = '';
      }
      // Swallow the click that follows a swipe.
      if (swiping) li.dataset.justSwiped = '1', setTimeout(() => delete li.dataset.justSwiped, 50);
    };
    row.addEventListener('pointerup', end);
    row.addEventListener('pointercancel', () => { tracking = false; li.classList.remove('dragging'); row.style.transform = ''; });
  }

  // ---------- events ----------
  els.list.addEventListener('click', (e) => {
    const li = e.target.closest('.item');
    if (!li || li.dataset.justSwiped) return;
    if (e.target.closest('.check')) toggle(li.dataset.id);
    else if (e.target.closest('.share')) shareTask(li.dataset.id);
    else if (e.target.closest('.del')) remove(li.dataset.id);
    else if (e.target.closest('.text')) startEdit(li);
  });

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    addTask(els.input.value, els.due.value);
    els.input.value = '';
    els.due.value = '';
    updateDuePreview();
    els.input.focus();
  });

  function updateDuePreview() {
    const info = dueInfo(els.due.value);
    els.due.parentElement.classList.toggle('set', !!info);
    els.duePreview.hidden = !info;
    if (info) {
      els.duePreview.innerHTML = `Due ${info.label} <button type="button" aria-label="Clear due date">✕</button>`;
      els.duePreview.querySelector('button').onclick = () => { els.due.value = ''; updateDuePreview(); };
    }
  }
  els.due.addEventListener('change', updateDuePreview);
  els.due.addEventListener('input', updateDuePreview);

  els.filters.forEach((btn) => btn.addEventListener('click', () => {
    filter = btn.dataset.filter;
    els.filters.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    render();
  }));

  els.clear.addEventListener('click', clearCompleted);
  els.toastUndo.addEventListener('click', () => { const u = undoState; hideToast(); if (u) u(); });

  // ---------- sharing ----------
  // A shared task travels inside the link itself (after the #), so no server
  // or account is needed: whoever opens the link can add it to their own list.
  const appUrl = () => new URL('./', location.href).href;

  function encodeShare(t) {
    const json = JSON.stringify(t.due ? { t: t.text, d: t.due } : { t: t.text });
    const bin = String.fromCharCode(...new TextEncoder().encode(json));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeShare(code) {
    try {
      const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const o = JSON.parse(new TextDecoder().decode(bytes));
      const text = typeof o.t === 'string' ? o.t.trim().slice(0, 200) : '';
      const due = typeof o.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.d) ? o.d : '';
      return text ? { text, due } : null;
    } catch { return null; }
  }
  const shareLink = (t) => `${appUrl()}#share=${encodeShare(t)}`;
  function findShareCode(str) {
    const m = /#share=([A-Za-z0-9_-]+)/.exec(str || '');
    return m ? m[1] : null;
  }

  function longDate(due) {
    const [y, m, d] = due.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  async function shareTask(id) {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    const url = shareLink(t);
    const text = `📝 Reminder: ${t.text}${t.due ? ` (due ${longDate(t.due)})` : ''}\nTap to add it to your To Do list:`;
    if (navigator.share) {
      try { await navigator.share({ title: 'To Do reminder', text, url }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      showToast('Link copied. Paste it in a message.');
    } catch {
      prompt('Copy this link and send it:', url);
    }
  }

  // Receiving a shared task
  let incoming = null;
  function openSheet(shared) {
    incoming = shared;
    els.sheetTitle.textContent = shared.text;
    els.sheetDue.value = shared.due;
    const exists = tasks.some((t) => t.text === shared.text && t.due === shared.due);
    els.sheetAdd.textContent = exists ? 'Already in your list' : 'Add to my list';
    els.sheetAdd.disabled = exists;
    // On phones, a link opened from a message app opens in the browser, which
    // keeps a separate list from the installed app. Explain how to move it over.
    els.sheetHint.hidden = isStandalone() || !isMobile;
    els.sheet.hidden = false;
  }
  function closeSheet() {
    els.sheet.hidden = true;
    incoming = null;
    if (findShareCode(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }
  function checkHash() {
    const code = findShareCode(location.hash);
    if (!code) return;
    const shared = decodeShare(code);
    if (shared) openSheet(shared);
    else { history.replaceState(null, '', location.pathname + location.search); showToast('That share link is not valid.'); }
  }

  els.sheetAdd.addEventListener('click', () => {
    if (!incoming) return;
    addTask(incoming.text, els.sheetDue.value);
    closeSheet();
    showToast('Added to your list');
  });
  els.sheetClose.addEventListener('click', closeSheet);
  els.sheet.addEventListener('click', (e) => { if (e.target === els.sheet) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !els.sheet.hidden) closeSheet(); });
  els.sheetCal.addEventListener('click', () => {
    if (incoming) addToCalendar(incoming.text, els.sheetDue.value);
  });
  els.sheetCopy.addEventListener('click', async () => {
    if (!incoming) return;
    try { await navigator.clipboard.writeText(shareLink(incoming)); els.sheetCopy.textContent = 'Copied ✓'; }
    catch { prompt('Copy this link:', shareLink(incoming)); }
  });
  window.addEventListener('hashchange', checkHash);

  // Pasting a share link into "Add a task…" imports it (useful inside the installed app).
  els.input.addEventListener('input', () => {
    const shared = decodeShare(findShareCode(els.input.value) || '');
    if (shared) { els.input.value = ''; els.input.blur(); openSheet(shared); }
  });

  // ---------- calendar reminder ----------
  function addToCalendar(text, due) {
    const day = due || isoDay(new Date());
    const [y, m, d] = day.split('-').map(Number);
    const ymd = (dt) => `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}`;
    const start = ymd(new Date(y, m - 1, d));
    const end = ymd(new Date(y, m - 1, d + 1));

    if (isAndroid) {
      const g = new URL('https://calendar.google.com/calendar/render');
      g.searchParams.set('action', 'TEMPLATE');
      g.searchParams.set('text', text);
      g.searchParams.set('dates', `${start}/${end}`);
      g.searchParams.set('details', 'Reminder from To Do');
      window.open(g.href, '_blank');
      return;
    }

    const esc = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//To Do PWA//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${uid()}@todo-pwa`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${esc(text)}`, 'DESCRIPTION:Reminder from To Do',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');

    if (isIOS) {
      // iOS opens calendar data URLs straight into an "Add to Calendar" screen.
      location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'reminder.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // Keep in sync if the app is open in two tabs.
  window.addEventListener('storage', (e) => { if (e.key === STORE_KEY) { tasks = load(); render(); } });
  // Refresh "Today/Tomorrow" labels when returning to the app on a new day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { setToday(); render(); } });

  function setToday() {
    els.today.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  // ---------- install ----------
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    els.installBtn.hidden = false;
  });
  els.installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    els.installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { els.installBtn.hidden = true; });

  if (isIOS && !isStandalone() && !localStorage.getItem('todo.iosHintDismissed')) {
    els.iosHint.hidden = false;
  }
  els.dismissHint.addEventListener('click', () => {
    localStorage.setItem('todo.iosHintDismissed', '1');
    els.iosHint.hidden = true;
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
  }

  setToday();
  render();
  checkHash();
})();
