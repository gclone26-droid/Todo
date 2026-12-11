(() => {
  'use strict';

  const TASKS_KEY = 'todo.tasks.v1';
  const LISTS_KEY = 'todo.lists.v1';
  const VIEW_KEY = 'todo.view.v1';
  const $ = (id) => document.getElementById(id);

  const els = {
    list: $('list'), empty: $('empty'), emptyText: $('emptyText'),
    summary: $('summary'), bar: $('bar'), today: $('today'),
    listTitle: $('listTitle'), listMenuBtn: $('listMenuBtn'), lists: $('lists'),
    form: $('composer'), input: $('newTask'), due: $('newDue'), time: $('newTime'),
    dateBtn: $('dateBtn'), timeBtn: $('timeBtn'), duePreview: $('duePreview'),
    clear: $('clearDone'), toast: $('toast'), toastText: $('toastText'), toastUndo: $('toastUndo'),
    installBtn: $('installBtn'), iosHint: $('iosHint'), dismissHint: $('dismissHint'),
    filters: document.querySelectorAll('.filters button'),
    // receive sheet
    sheet: $('shareSheet'), sheetTitle: $('sheetTitle'), sheetDue: $('sheetDue'), sheetTime: $('sheetTime'),
    sheetList: $('sheetList'), sheetListRow: $('sheetListRow'),
    sheetAdd: $('sheetAdd'), sheetCal: $('sheetCal'), sheetClose: $('sheetClose'),
    sheetHint: $('sheetHint'), sheetCopy: $('sheetCopy'),
    // edit sheet
    editSheet: $('editSheet'), editForm: $('editForm'), editText: $('editText'), editDue: $('editDue'),
    editTime: $('editTime'), editList: $('editList'), editListRow: $('editListRow'),
    editCal: $('editCal'), editShare: $('editShare'), editDelete: $('editDelete'), editCancel: $('editCancel'),
    // list sheet
    listSheet: $('listSheet'), listForm: $('listForm'), listSheetTitle: $('listSheetTitle'), listName: $('listName'),
    listSave: $('listSave'), listDelete: $('listDelete'), listCancel: $('listCancel'), listSuggestions: $('listSuggestions'),
  };

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(navigator.userAgent);
  const isMobile = isIOS || isAndroid;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let lists = [];
  let tasks = [];
  let view = 'all';       // 'all' or a list id
  let filter = 'all';
  let undoState = null;
  let toastTimer = null;

  // ---------- storage ----------
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function loadAll() {
    lists = read(LISTS_KEY, []);
    tasks = read(TASKS_KEY, []);
    if (!Array.isArray(lists)) lists = [];
    if (!Array.isArray(tasks)) tasks = [];
    if (!lists.length) lists = [{ id: uid(), name: 'My tasks', created: Date.now() }];
    // Tasks from before lists existed (or whose list is gone) go into the first list.
    const ids = new Set(lists.map((l) => l.id));
    tasks.forEach((t) => {
      if (!ids.has(t.listId)) t.listId = lists[0].id;
      if (typeof t.time !== 'string') t.time = '';
    });
    view = localStorage.getItem(VIEW_KEY) || 'all';
    if (view !== 'all' && !ids.has(view)) view = 'all';
    save();
  }
  function save() {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    localStorage.setItem(LISTS_KEY, JSON.stringify(lists));
    localStorage.setItem(VIEW_KEY, view);
  }

  // With only one list, there is no "All" view: you are always in that list.
  const currentListId = () => (lists.length === 1 ? lists[0].id : view === 'all' ? null : view);
  const targetListId = () => currentListId() || lists[0].id;
  const listName = (id) => (lists.find((l) => l.id === id) || {}).name || '';

  // ---------- dates & times ----------
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const parseDay = (due) => { const [y, m, d] = due.split('-').map(Number); return new Date(y, m - 1, d); };
  function fmtTime(hm) {
    const [h, m] = hm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  function dueInfo(due, time) {
    if (!due) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const date = parseDay(due);
    const diff = Math.round((date - today) / 86400000);
    let label, cls = '';
    if (diff === 0) { label = 'Today'; cls = time && time < nowHM() ? 'overdue' : 'today'; }
    else if (diff === 1) label = 'Tomorrow';
    else if (diff === -1) { label = 'Yesterday'; cls = 'overdue'; }
    else if (diff < 0) { label = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); cls = 'overdue'; }
    else if (diff < 7) label = date.toLocaleDateString(undefined, { weekday: 'long' });
    else label = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
    if (time) label += ` · ${fmtTime(time)}`;
    return { label, cls };
  }
  const longDate = (due) => parseDay(due).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  // A time without a date means today.
  const normDate = (due, time) => (due || (time ? isoDay(new Date()) : ''));

  // ---------- task actions ----------
  function addTask(text, due, time, listId) {
    text = text.trim().slice(0, 200);
    if (!text) return;
    tasks.push({ id: uid(), text, due: normDate(due, time), time: time || '', done: false,
      created: Date.now(), doneAt: 0, listId: listId || targetListId() });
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
  function remove(id) {
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const [removed] = tasks.splice(idx, 1);
    save(); render();
    showToast('Task deleted', () => { tasks.splice(idx, 0, removed); save(); render(); });
  }
  function clearCompleted() {
    const before = tasks.slice();
    const inView = (t) => !currentListId() || t.listId === currentListId();
    const n = tasks.filter((t) => t.done && inView(t)).length;
    tasks = tasks.filter((t) => !(t.done && inView(t)));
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
  const dueKey = (t) => (t.due ? `${t.due} ${t.time || '99:99'}` : '');
  function visibleTasks() {
    const lid = currentListId();
    const scope = lid ? tasks.filter((t) => t.listId === lid) : tasks;
    const active = scope.filter((t) => !t.done).sort((a, b) => {
      const ka = dueKey(a), kb = dueKey(b);
      if (ka && kb) return ka.localeCompare(kb) || b.created - a.created;
      if (ka) return -1;
      if (kb) return 1;
      return b.created - a.created;
    });
    const done = scope.filter((t) => t.done).sort((a, b) => b.doneAt - a.doneAt);
    return { scope, items: filter === 'active' ? active : filter === 'done' ? done : active.concat(done) };
  }

  const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
  const X_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z"/></svg>';
  const SHARE_SVG = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';

  function renderLists() {
    const activeCount = (lid) => tasks.filter((t) => !t.done && (!lid || t.listId === lid)).length;
    const chip = (id, name, n) => `<button class="chip" data-list="${id}" aria-pressed="${(lists.length === 1 ? lists[0].id : view) === id}">` +
      `${esc(name)}${n ? ` <span class="count">${n}</span>` : ''}</button>`;
    let html = '';
    if (lists.length > 1) html += chip('all', 'All', activeCount(null));
    html += lists.map((l) => chip(l.id, l.name, activeCount(l.id))).join('');
    html += '<button class="chip add-chip" data-list="new" aria-label="New list">＋ New list</button>';
    els.lists.innerHTML = html;
    const lid = currentListId();
    els.listTitle.textContent = lid ? listName(lid) : 'All lists';
    els.listMenuBtn.hidden = !lid;
  }

  function render() {
    renderLists();
    const { scope, items } = visibleTasks();
    els.list.replaceChildren(...items.map(renderItem));

    const total = scope.length;
    const done = scope.filter((t) => t.done).length;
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
    const info = dueInfo(t.due, t.time);
    const showList = !currentListId();
    const meta = [
      showList ? `<span class="tag">${esc(listName(t.listId))}</span>` : '',
      info ? `<span class="due ${info.cls}">${esc(info.label)}</span>` : '',
    ].join('');
    li.innerHTML = `
      <div class="delete-bg" aria-hidden="true">Delete</div>
      <div class="row">
        <button class="check" aria-label="${t.done ? 'Mark as not done' : 'Mark as done'}">${CHECK_SVG}</button>
        <div class="body">
          <button class="text" aria-label="Edit task">${esc(t.text)}</button>
          ${meta ? `<div class="meta">${meta}</div>` : ''}
        </div>
        <button class="share" aria-label="Share task">${SHARE_SVG}</button>
        <button class="del" aria-label="Delete task">${X_SVG}</button>
      </div>`;
    attachSwipe(li);
    return li;
  }

  // ---------- sheets (pop-ups) ----------
  function openSheetEl(el) { el.hidden = false; document.body.classList.add('sheet-open'); }
  function closeSheetEl(el) {
    el.hidden = true;
    if ([els.sheet, els.editSheet, els.listSheet].every((s) => s.hidden)) document.body.classList.remove('sheet-open');
  }
  [els.sheet, els.editSheet, els.listSheet].forEach((s) =>
    s.addEventListener('click', (e) => { if (e.target === s) closeSheetEl(s); }));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els.editSheet.hidden) closeSheetEl(els.editSheet);
    else if (!els.listSheet.hidden) closeSheetEl(els.listSheet);
    else if (!els.sheet.hidden) closeReceive();
  });
  function fillListSelect(select, row, selected) {
    select.innerHTML = lists.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
    select.value = selected;
    row.hidden = lists.length < 2;
  }

  // Edit task
  let editingId = null;
  function openEdit(id) {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    editingId = id;
    els.editText.value = t.text;
    els.editDue.value = t.due;
    els.editTime.value = t.time;
    fillListSelect(els.editList, els.editListRow, t.listId);
    openSheetEl(els.editSheet);
  }
  function saveEdit() {
    const t = tasks.find((x) => x.id === editingId);
    if (!t) return;
    const text = els.editText.value.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!text) { closeSheetEl(els.editSheet); return remove(t.id); }
    t.text = text;
    t.time = els.editTime.value;
    t.due = normDate(els.editDue.value, t.time);
    t.listId = els.editList.value || t.listId;
    save(); render();
  }
  els.editForm.addEventListener('submit', (e) => { e.preventDefault(); saveEdit(); closeSheetEl(els.editSheet); });
  els.editText.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); els.editForm.requestSubmit(); } });
  els.editCancel.addEventListener('click', () => closeSheetEl(els.editSheet));
  els.editDelete.addEventListener('click', () => { closeSheetEl(els.editSheet); remove(editingId); });
  els.editCal.addEventListener('click', () => {
    const text = els.editText.value.trim();
    if (text) addToCalendar(text, normDate(els.editDue.value, els.editTime.value), els.editTime.value);
  });
  els.editShare.addEventListener('click', () => { saveEdit(); closeSheetEl(els.editSheet); shareTask(editingId); });
  document.querySelectorAll('.clear-field').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault(); $(b.dataset.clear).value = '';
  }));

  // New / rename / delete list
  let editingListId = null;
  function openListSheet(id) {
    editingListId = id || null;
    els.listSheetTitle.textContent = id ? 'Rename list' : 'New list';
    els.listSave.textContent = id ? 'Save' : 'Create list';
    els.listName.value = id ? listName(id) : '';
    els.listSuggestions.hidden = !!id;
    els.listDelete.hidden = !id || lists.length < 2;
    openSheetEl(els.listSheet);
    if (!isMobile) els.listName.focus();
  }
  els.listForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.listName.value.trim().slice(0, 40);
    if (!name) { els.listName.focus(); return; }
    if (editingListId) {
      const l = lists.find((x) => x.id === editingListId);
      if (l) l.name = name;
    } else {
      const l = { id: uid(), name, created: Date.now() };
      lists.push(l);
      view = l.id;
      filter = 'all'; syncFilterTabs();
    }
    save(); render();
    closeSheetEl(els.listSheet);
  });
  els.listSuggestions.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { els.listName.value = b.textContent; els.listForm.requestSubmit(); }
  });
  els.listCancel.addEventListener('click', () => closeSheetEl(els.listSheet));
  els.listDelete.addEventListener('click', () => {
    const id = editingListId;
    const l = lists.find((x) => x.id === id);
    if (!l || lists.length < 2) return;
    const n = tasks.filter((t) => t.listId === id).length;
    if (n && !confirm(`Delete "${l.name}" and its ${n} task${n === 1 ? '' : 's'}?`)) return;
    const before = { lists: lists.slice(), tasks: tasks.slice(), view };
    lists = lists.filter((x) => x.id !== id);
    tasks = tasks.filter((t) => t.listId !== id);
    view = 'all';
    save(); render();
    closeSheetEl(els.listSheet);
    showToast(`Deleted "${l.name}"`, () => { lists = before.lists; tasks = before.tasks; view = before.view; save(); render(); });
  });
  els.listMenuBtn.addEventListener('click', () => openListSheet(currentListId()));
  els.lists.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.dataset.list === 'new') return openListSheet(null);
    view = b.dataset.list;
    save(); render();
    b.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  });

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
      if (swiping) { li.dataset.justSwiped = '1'; setTimeout(() => delete li.dataset.justSwiped, 50); }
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
    else if (e.target.closest('.body')) openEdit(li.dataset.id);
  });

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    addTask(els.input.value, els.due.value, els.time.value);
    els.input.value = '';
    els.due.value = '';
    els.time.value = '';
    updateDuePreview();
    els.input.focus();
  });

  function updateDuePreview() {
    const time = els.time.value;
    const info = dueInfo(normDate(els.due.value, time), time);
    els.dateBtn.classList.toggle('set', !!els.due.value);
    els.timeBtn.classList.toggle('set', !!time);
    els.duePreview.hidden = !info;
    if (info) {
      els.duePreview.innerHTML = `Due ${esc(info.label)} <button type="button" aria-label="Clear date and time">✕</button>`;
      els.duePreview.querySelector('button').onclick = () => { els.due.value = ''; els.time.value = ''; updateDuePreview(); };
    }
  }
  ['change', 'input'].forEach((ev) => {
    els.due.addEventListener(ev, updateDuePreview);
    els.time.addEventListener(ev, updateDuePreview);
  });

  function syncFilterTabs() {
    els.filters.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.filter === filter)));
  }
  els.filters.forEach((btn) => btn.addEventListener('click', () => {
    filter = btn.dataset.filter;
    syncFilterTabs();
    render();
  }));

  els.clear.addEventListener('click', clearCompleted);
  els.toastUndo.addEventListener('click', () => { const u = undoState; hideToast(); if (u) u(); });

  // ---------- sharing ----------
  // A shared task travels inside the link itself (after the #), so no server
  // or account is needed: whoever opens the link can add it to their own list.
  const appUrl = () => new URL('./', location.href).href;

  function encodeShare(t) {
    const o = { t: t.text };
    if (t.due) o.d = t.due;
    if (t.time) o.h = t.time;
    const bin = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeShare(code) {
    try {
      const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const o = JSON.parse(new TextDecoder().decode(bytes));
      const text = typeof o.t === 'string' ? o.t.trim().slice(0, 200) : '';
      const due = typeof o.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.d) ? o.d : '';
      const time = typeof o.h === 'string' && /^\d{2}:\d{2}$/.test(o.h) ? o.h : '';
      return text ? { text, due, time } : null;
    } catch { return null; }
  }
  const shareLink = (t) => `${appUrl()}#share=${encodeShare(t)}`;
  function findShareCode(str) {
    const m = /#share=([A-Za-z0-9_-]+)/.exec(str || '');
    return m ? m[1] : null;
  }

  async function shareTask(id) {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    const url = shareLink(t);
    const when = t.due ? ` (due ${longDate(t.due)}${t.time ? ` at ${fmtTime(t.time)}` : ''})` : '';
    const text = `📝 Reminder: ${t.text}${when}\nTap to add it to your To Do list:`;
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
  function openReceive(shared) {
    incoming = shared;
    els.sheetTitle.textContent = shared.text;
    els.sheetDue.value = shared.due;
    els.sheetTime.value = shared.time;
    fillListSelect(els.sheetList, els.sheetListRow, targetListId());
    const exists = tasks.some((t) => t.text === shared.text && t.due === shared.due && (t.time || '') === shared.time);
    els.sheetAdd.textContent = exists ? 'Already in your list' : 'Add to my list';
    els.sheetAdd.disabled = exists;
    els.sheetCopy.textContent = 'Copy link';
    // On phones, a link opened from a message app opens in the browser, which
    // keeps a separate list from the installed app. Explain how to move it over.
    els.sheetHint.hidden = isStandalone() || !isMobile;
    openSheetEl(els.sheet);
  }
  function closeReceive() {
    closeSheetEl(els.sheet);
    incoming = null;
    if (findShareCode(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }
  function checkHash() {
    const code = findShareCode(location.hash);
    if (!code) return;
    const shared = decodeShare(code);
    if (shared) openReceive(shared);
    else { history.replaceState(null, '', location.pathname + location.search); showToast('That share link is not valid.'); }
  }

  els.sheetAdd.addEventListener('click', () => {
    if (!incoming) return;
    const listId = els.sheetList.value || targetListId();
    addTask(incoming.text, els.sheetDue.value, els.sheetTime.value, listId);
    closeReceive();
    showToast(lists.length > 1 ? `Added to ${listName(listId)}` : 'Added to your list');
  });
  els.sheetClose.addEventListener('click', closeReceive);
  els.sheetCal.addEventListener('click', () => {
    if (incoming) addToCalendar(incoming.text, normDate(els.sheetDue.value, els.sheetTime.value), els.sheetTime.value);
  });
  els.sheetCopy.addEventListener('click', async () => {
    if (!incoming) return;
    const link = shareLink({ text: incoming.text, due: els.sheetDue.value, time: els.sheetTime.value });
    try { await navigator.clipboard.writeText(link); els.sheetCopy.textContent = 'Copied ✓'; }
    catch { prompt('Copy this link:', link); }
  });
  window.addEventListener('hashchange', checkHash);

  // Pasting a share link into "Add a task…" imports it (useful inside the installed app).
  els.input.addEventListener('input', () => {
    const shared = decodeShare(findShareCode(els.input.value) || '');
    if (shared) { els.input.value = ''; els.input.blur(); openReceive(shared); }
  });

  // ---------- calendar reminder ----------
  // With a time: a 30-minute event with an alert at that time.
  // Without a time: an all-day event with an alert at 9:00 that day.
  function addToCalendar(text, due, time) {
    const day = due || isoDay(new Date());
    const [y, m, d] = day.split('-').map(Number);
    const ymd = (dt) => `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}`;
    const stampLocal = (dt) => `${ymd(dt)}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
    let startStr, endStr, dtLines, trigger;
    if (time) {
      const [hh, mm] = time.split(':').map(Number);
      const start = new Date(y, m - 1, d, hh, mm);
      const end = new Date(start.getTime() + 30 * 60000);
      startStr = stampLocal(start); endStr = stampLocal(end);
      dtLines = [`DTSTART:${startStr}`, `DTEND:${endStr}`];
      trigger = 'TRIGGER:PT0M';
    } else {
      startStr = ymd(new Date(y, m - 1, d)); endStr = ymd(new Date(y, m - 1, d + 1));
      dtLines = [`DTSTART;VALUE=DATE:${startStr}`, `DTEND;VALUE=DATE:${endStr}`];
      trigger = 'TRIGGER:PT9H';
    }

    if (isAndroid) {
      const g = new URL('https://calendar.google.com/calendar/render');
      g.searchParams.set('action', 'TEMPLATE');
      g.searchParams.set('text', text);
      g.searchParams.set('dates', `${startStr}/${endStr}`);
      g.searchParams.set('details', 'Reminder from To Do');
      try { g.searchParams.set('ctz', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch {}
      window.open(g.href, '_blank');
      return;
    }

    const icsEsc = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//To Do PWA//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${uid()}@todo-pwa`, `DTSTAMP:${stamp}`,
      ...dtLines,
      `SUMMARY:${icsEsc(text)}`, 'DESCRIPTION:Reminder from To Do',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(text)}`, trigger, 'END:VALARM',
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
  window.addEventListener('storage', (e) => {
    if (e.key === TASKS_KEY || e.key === LISTS_KEY) { loadAll(); render(); }
  });
  // Refresh "Today/Tomorrow" labels and overdue times when returning to the app.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { setToday(); render(); } });
  setInterval(() => { if (!document.hidden) render(); }, 60000);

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

  loadAll();
  setToday();
  render();
  checkHash();
})();
