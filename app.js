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
  };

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
    text = text.trim();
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
    showUndo('Task deleted', () => { tasks.splice(idx, 0, removed); save(); render(); });
  }
  function clearCompleted() {
    const before = tasks.slice();
    const n = tasks.filter((t) => t.done).length;
    tasks = tasks.filter((t) => !t.done);
    save(); render();
    showUndo(`Cleared ${n} task${n === 1 ? '' : 's'}`, () => { tasks = before; save(); render(); });
  }

  function showUndo(message, undo) {
    undoState = undo;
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
      <div class="delete-bg">Delete</div>
      <div class="row">
        <button class="check" aria-label="${t.done ? 'Mark as not done' : 'Mark as done'}">${CHECK_SVG}</button>
        <div class="body">
          <button class="text" aria-label="Edit task"></button>
          ${info ? `<span class="due ${info.cls}">${info.label}</span>` : ''}
        </div>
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

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (isIOS && !standalone && !localStorage.getItem('todo.iosHintDismissed')) {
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
})();
