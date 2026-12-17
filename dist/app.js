/* 나의 인생 아카이브 — 브라우저 IndexedDB에만 저장하는 개인 기록실 */
(function () {
  'use strict';

  // ───────── 상수 ─────────
  const DB_NAME = 'my-life-journal';
  const DB_VERSION = 2;   // 2: 돈 기록(money) 저장소 추가 — 기존 entries·items는 그대로
  const FORMAT = 'my-life-journal';
  const KINDS = ['task', 'work', 'idea', 'event'];
  const KIND_LABEL = { task: '할 일', work: '주요 업무', idea: '아이디어', event: '일정' };
  const CHECKABLE = new Set(['task', 'work']);
  const MOODS = ['😊 좋음', '🙂 무난', '😌 평온', '🔥 의욕', '😔 우울', '😤 짜증', '😴 피곤'];
  const WD = '일월화수목금토';
  // 1년 기분 지도용: 기분을 다섯 단계로 (2 아주 좋음 ~ -2 아주 힘듦)
  const MOOD_LEVEL = { '😊': 2, '🔥': 2, '🙂': 1, '😌': 1, '😴': -1, '😤': -1, '😔': -2 };
  const moodLevel = m => (m ? MOOD_LEVEL[m.split(' ')[0]] : undefined);
  const PAGE = 200;

  // ───────── 날짜 도우미 (항상 기기 현지 시간 기준) ─────────
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parse(s));
  const fmtDate = s => { const d = parse(s); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`; };
  const fmtShort = s => { const d = parse(s); const y = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}. `; return `${y}${d.getMonth() + 1}. ${d.getDate()}. (${WD[d.getDay()]})`; };
  const fmtTime = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ───────── IndexedDB ─────────
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'date' });
        if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' }).createIndex('date', 'date');
        if (!db.objectStoreNames.contains('money')) db.createObjectStore('money', { keyPath: 'id' });
      };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('다른 탭에서 앱이 열려 있어 저장소를 열 수 없어요.'));
    });
    return dbPromise;
  }
  async function run(stores, mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let out;
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('저장이 취소되었어요.'));
      out = fn(t);
    });
  }
  const getAll = store => run([store], 'readonly', t => t.objectStore(store).getAll());
  const putAll = (store, list) => run([store], 'readwrite', t => { const s = t.objectStore(store); list.forEach(v => s.put(v)); });
  const del = (store, key) => run([store], 'readwrite', t => { t.objectStore(store).delete(key); });

  // ───────── 상태 ─────────
  const S = { entries: new Map(), items: [], money: new Map(), tab: 'diary', diaryDate: today(), calMode: 'month', calCursor: today(), shown: PAGE, aShown: PAGE };

  async function load() {
    const [entries, items, money] = await Promise.all([getAll('entries'), getAll('items'), getAll('money')]);
    S.entries = new Map(entries.map(e => [e.date, e]));
    S.items = items;
    S.money = new Map(money.map(m => [m.id, m]));
  }

  // ───────── DOM 도우미 ─────────
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'checked' || k === 'value' || k === 'hidden') n[k] = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
    return n;
  }
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  async function guard(fn) {
    try { return await fn(); }
    catch (err) { console.error(err); toast('저장 중 문제가 생겼어요: ' + (err && err.message || err)); }
  }

  // ───────── 빠른 기록 ─────────
  const quickKind = () => $('input[name=kind]:checked').value;
  function setQuickKind(kind, focus) {
    const r = $(`input[name=kind][value=${kind}]`);
    if (r) r.checked = true;
    syncQuickKind();
    if (focus) $('#quickText').focus();
  }
  function syncQuickKind() {
    const k = quickKind();
    $('#quickTimeWrap').hidden = k !== 'event';
    $('#quickText').placeholder = {
      task: '해야 할 일을 적어 주세요', work: '오늘 한 주요 업무를 적어 주세요',
      idea: '떠오른 아이디어를 적어 주세요', event: '일정 내용을 적어 주세요 (예: 치과 예약)'
    }[k];
  }
  async function saveQuick(e) {
    e.preventDefault();
    const raw = $('#quickText').value;
    const kind = quickKind();
    const date = isDate($('#quickDate').value) ? $('#quickDate').value : today();
    const time = kind === 'event' ? $('#quickTime').value : '';
    const parts = $('#quickSplit').checked ? raw.split('\n').map(s => s.trim()).filter(Boolean) : [raw.trim()].filter(Boolean);
    if (!parts.length) { toast('내용을 먼저 적어 주세요'); $('#quickText').focus(); return; }
    const created = new Date().toISOString();
    const items = parts.map(text => ({ id: uid(), kind, text, date, time, done: false, created, revision: 1 }));
    await guard(async () => {
      await putAll('items', items);
      S.items.push(...items);
      $('#quickText').value = '';
      $('#quickTime').value = '';
      toast(`${KIND_LABEL[kind]} ${items.length}개를 ${date === today() ? '오늘' : fmtShort(date)}에 저장했어요`);
      window.Desk && Desk.react('save');
      hideWelcome();
      renderAll();
    });
  }

  // ───────── 항목 수정·완료·삭제 ─────────
  const findItem = id => S.items.find(i => i.id === id);
  async function updateItem(id, patch) {
    const cur = findItem(id);
    if (!cur) return;
    const next = Object.assign({}, cur, patch, { revision: (Number(cur.revision) || 1) + 1 });
    await putAll('items', [next]);
    Object.assign(cur, next);
  }
  async function toggleDone(id) {
    const it = findItem(id);
    if (!it) return;
    await guard(async () => {
      await updateItem(id, { done: !it.done });
      if (it.done) { window.Desk && Desk.react('done'); toast('완료로 표시했어요'); }
      else toast('미완료로 되돌렸어요');
      renderAll();
    });
  }
  async function forwardItem(id) {
    const it = findItem(id);
    if (!it) return;
    const to = addDays(it.date, 1);
    await guard(async () => {
      await updateItem(id, { date: to });
      toast(`‘${it.text.split('\n')[0].slice(0, 20)}’ → ${fmtShort(to)}로 넘겼어요`);
      window.Desk && Desk.react('forward');
      renderAll();
    });
  }
  async function deleteItem(id) {
    const it = findItem(id);
    if (!it || !confirm(`이 기록을 삭제할까요?\n\n“${it.text.slice(0, 60)}”`)) return;
    await guard(async () => {
      await del('items', id);
      S.items = S.items.filter(i => i.id !== id);
      toast('삭제했어요');
      renderAll();
    });
  }

  function itemRow(it, opts = {}) {
    const late = CHECKABLE.has(it.kind) && !it.done && it.date < today();
    const li = el('li', { class: 'item' + (it.done ? ' done' : ''), 'data-id': it.id });
    if (CHECKABLE.has(it.kind)) {
      li.append(el('input', {
        type: 'checkbox', class: 'tick', checked: !!it.done, 'aria-label': (it.done ? '미완료로 되돌리기: ' : '완료하기: ') + it.text,
        onchange: () => toggleDone(it.id)
      }));
    } else if (opts.schedule) li.append(el('span', { class: 'slot', text: it.time || '종일' }));
    else li.append(el('span', { class: 'tick-space kind-' + it.kind, 'aria-hidden': 'true' }));
    const meta = el('div', { class: 'meta' },
      opts.hideKind ? null : el('span', { class: 'badge ' + it.kind, text: KIND_LABEL[it.kind] || it.kind }),
      opts.hideDate ? null : el('span', { text: fmtShort(it.date) }),
      it.time && !opts.schedule ? el('span', { text: it.time }) : null,
      late ? el('span', { class: 'badge late', text: '지난 미완료' }) : null
    );
    li.append(el('div', { class: 'body' }, el('p', { class: 'text', text: it.text }), meta));
    if (!opts.readonly) {
      li.append(el('div', { class: 'actions' },
        opts.forward && CHECKABLE.has(it.kind) && !it.done
          ? el('button', { type: 'button', class: 'link fwd', text: '→ 내일', title: '다음 날로 넘기기', 'aria-label': '다음 날로 넘기기: ' + it.text, onclick: () => forwardItem(it.id) }) : null,
        el('button', { type: 'button', class: 'link', text: '수정', onclick: () => editRow(li, it) }),
        el('button', { type: 'button', class: 'link danger', text: '삭제', onclick: () => deleteItem(it.id) })
      ));
    }
    return li;
  }

  function editRow(li, it) {
    const kind = el('select', { 'aria-label': '종류' }, KINDS.map(k => el('option', { value: k, text: KIND_LABEL[k] })));
    kind.value = it.kind;
    const text = el('textarea', { rows: 2, 'aria-label': '내용' }); text.value = it.text;
    const date = el('input', { type: 'date', 'aria-label': '날짜', value: it.date });
    const time = el('input', { type: 'time', 'aria-label': '시간', value: it.time || '' });
    const form = el('form', { class: 'editbox' }, text, el('div', { class: 'row2' }, kind, date, time),
      el('div', { class: 'btnrow' },
        el('button', { type: 'submit', class: 'primary', text: '수정 저장' }),
        el('button', { type: 'button', class: 'ghost', text: '취소', onclick: () => renderAll() })));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const t = text.value.trim();
      if (!t) { toast('내용이 비어 있어요'); return; }
      await guard(async () => {
        await updateItem(it.id, { text: t, kind: kind.value, date: isDate(date.value) ? date.value : it.date, time: kind.value === 'event' ? time.value : (time.value || '') });
        toast('수정했어요');
        renderAll();
      });
    });
    li.replaceChildren(form);
    text.focus();
  }

  // ───────── 기록 목록 ─────────
  function filteredItems() {
    const q = $('#fText').value.trim().toLowerCase();
    const kind = $('#fKind').value, status = $('#fStatus').value, scope = $('#fScope').value;
    const t = today();
    let list = S.items.filter(i => {
      if (kind && i.kind !== kind) return false;
      if (status === 'open' && (i.done || !CHECKABLE.has(i.kind))) return false;
      if (status === 'done' && !i.done) return false;
      if (scope === 'today' && i.date !== t) return false;
      if (scope === 'future' && i.date < t) return false;
      if (scope === 'overdue' && !(i.date < t && !i.done && CHECKABLE.has(i.kind))) return false;
      if (q && !i.text.toLowerCase().includes(q)) return false;
      return true;
    });
    const asc = scope === 'overdue' || scope === 'future';
    list.sort((a, b) => {
      const k = a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || (a.created || '').localeCompare(b.created || '');
      return asc ? k : -k;
    });
    return list;
  }
  function renderList() {
    const list = filteredItems();
    const ul = $('#itemList');
    ul.replaceChildren(...list.slice(0, S.shown).map(i => itemRow(i)));
    if (!list.length) ul.append(el('li', { class: 'empty', text: S.items.length ? '조건에 맞는 기록이 없어요.' : '아직 기록이 없어요. 위 입력창에 첫 기록을 남겨 보세요.' }));
    const open = S.items.filter(i => CHECKABLE.has(i.kind) && !i.done).length;
    $('#listMeta').textContent = `${list.length}개 표시 · 전체 ${S.items.length}개 · 미완료 할 일·업무 ${open}개`;
    $('#moreBtn').hidden = list.length <= S.shown;
  }
  function renderUpcoming() {
    const t = today();
    const list = S.items.filter(i => i.kind === 'event' && i.date >= t)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99')).slice(0, 8);
    const ul = $('#upcoming');
    ul.replaceChildren(...list.map(i => itemRow(i)));
    if (!list.length) ul.append(el('li', { class: 'empty', text: '예정된 일정이 없어요.' }));
  }

  // ───────── 일기 ─────────
  let diaryDirty = false, diaryTimer = 0, currentMood = '';
  function renderMoods() {
    $('#moodList').replaceChildren(...MOODS.map(m => el('button', {
      type: 'button', 'aria-pressed': String(m === currentMood), text: m,
      onclick: () => { currentMood = currentMood === m ? '' : m; renderMoods(); markDirty(); }
    })));
  }
  function dayOfYear(ds) {
    const d = parse(ds), y = d.getFullYear();
    const n = Math.round((Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    const total = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
    return { n, left: total - n };
  }
  // 오늘의 질문: 날짜마다 바뀌는 일기 첫 문장 도우미
  const PROMPTS = ['오늘 가장 기억에 남는 순간은?', '오늘 나를 웃게 한 것은?', '오늘 고마웠던 사람은 누구인가요?', '오늘 배운 것 하나는?', '오늘 가장 힘들었던 일은?', '내일의 나에게 한마디 한다면?',
    '오늘 먹은 것 중 가장 맛있었던 것은?', '요즘 자주 떠오르는 생각은?', '오늘 잘한 일 하나를 칭찬해 주세요.', '오늘 아쉬웠던 점은?', '지금 마음의 날씨는 어떤가요?', '오늘 새로 알게 된 사람이나 장소가 있나요?',
    '이번 주에 꼭 하고 싶은 일은?', '최근에 나를 설레게 한 것은?', '오늘 쓴 돈 중 가장 만족스러운 것은?', '오늘 나를 지치게 한 것은?', '1년 뒤의 나는 오늘을 어떻게 기억할까요?', '오늘 들은 말 중 마음에 남은 것은?',
    '요즘 가장 감사한 것은?', '오늘 미뤄 둔 일과 그 이유는?', '오늘의 나를 한 단어로 표현한다면?', '오늘 몸 상태는 어땠나요?', '오늘 누군가에게 도움이 되었나요?', '최근 읽거나 본 것 중 좋았던 것은?',
    '오늘 하루를 다시 산다면 바꾸고 싶은 것은?', '오늘 가장 집중했던 시간은?', '요즘 나를 걱정하게 하는 것은?', '오늘 혼자만의 시간은 어땠나요?', '이번 달 나에게 주고 싶은 선물은?', '오늘 하루의 제목을 붙인다면?'];
  const promptFor = d => PROMPTS[(dayOfYear(d).n + Number(d.slice(0, 4))) % PROMPTS.length];

  // 백업 알림: 기록이 쌓였는데 오래 백업하지 않았으면 하루 페이지에서 알려 줌
  function backupDue() {
    const total = S.entries.size + S.items.length;
    if (total < 10) return null;
    let last = null, snooze = null;
    try { last = localStorage.getItem('lastBackup'); snooze = localStorage.getItem('backupSnooze'); } catch (e) { /* 무시 */ }
    if (snooze && snooze > today()) return null;
    const days = last ? Math.floor((parse(today()) - parse(last.slice(0, 10))) / 864e5) : null;
    if (days !== null && days < 14) return null;
    return { total, days };
  }

  // 오늘(아직 안 썼으면 어제)부터 거꾸로 일기가 이어진 날 수
  function streak() {
    let d = today();
    if (!S.entries.has(d)) d = addDays(d, -1);
    let n = 0;
    while (S.entries.has(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  // N년 전 오늘: 같은 월·일의 지난 기록
  function onThisDay(d) {
    const md = d.slice(5), y = Number(d.slice(0, 4)), out = [];
    for (const e of S.entries.values()) if (e.date.slice(5) === md && Number(e.date.slice(0, 4)) < y) out.push(e);
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }
  function loadDiaryForm() {
    const d = S.diaryDate;
    const e = S.entries.get(d) || {};
    const dd = parse(d), doy = dayOfYear(d);
    $('#dDate').value = d;
    $('#dayNum').textContent = dd.getDate();
    $('#dHeading').textContent = `${dd.getFullYear()}년 ${dd.getMonth() + 1}월 ${dd.getDate()}일 ${WD[dd.getDay()]}요일` + (d === today() ? ' · 오늘' : '');
    const st = d === today() ? streak() : 0;
    $('#dayCount').textContent = `${dd.getFullYear()}년의 ${doy.n}번째 날 · ${doy.left}일 남음` + (st >= 2 ? ` · 일기 ${st}일 연속` : '');
    $('#dTitle').value = e.title || '';
    $('#dBody').value = e.body || '';
    $('#dBody').placeholder = `오늘의 질문 — ${promptFor(d)}`;
    currentMood = e.mood || '';
    renderMoods();
    diaryDirty = false;
    $('#dStatus').textContent = e.updated && !isNaN(new Date(e.updated)) ? `마지막 저장 ${fmtShort(ymd(new Date(e.updated)))} ${fmtTime(e.updated)}` : (S.entries.has(d) ? '저장된 일기' : '아직 작성하지 않았어요');
    renderDiaryItems();
    window.Interview && Interview.reset();
  }
  function sect(cls, en, ko, meta, rows, empty) {
    return el('section', { class: 'sect ' + cls },
      el('h3', { class: 'sect-title' }, el('span', { class: 'en', text: en }), el('span', { class: 'ko', text: ko }), meta ? el('span', { class: 'sect-meta', text: meta }) : null),
      rows.length ? el('ul', { class: 'items compact' }, rows) : el('p', { class: 'empty', text: empty }));
  }
  function renderMini() {
    const box = $('#dMini');
    if (!box) return;
    const cur = parse(S.diaryDate), y = cur.getFullYear(), m = cur.getMonth();
    const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), t = today();
    const cells = [...WD].map(w => el('span', { class: 'w', text: w }));
    for (let i = 0; i < first; i++) cells.push(el('span', {}));
    for (let d = 1; d <= days; d++) {
      const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
      cells.push(el('button', {
        type: 'button', text: d, 'aria-label': `${m + 1}월 ${d}일`,
        class: [ds === S.diaryDate ? 'sel' : '', ds === t ? 'today' : '', S.entries.has(ds) ? 'has' : ''].join(' ').trim() || null,
        onclick: () => openDiary(ds)
      }));
    }
    box.replaceChildren(el('div', { class: 'mm-title', text: `${y}. ${m + 1}` }), el('div', { class: 'mm-grid' }, cells));
  }
  function renderDiaryItems() {
    const d = S.diaryDate;
    const list = S.items.filter(i => i.date === d);
    const byTime = (a, b) => (a.time || '').localeCompare(b.time || '') || (a.created || '').localeCompare(b.created || '');
    const tasks = list.filter(i => CHECKABLE.has(i.kind)).sort((a, b) => (a.done - b.done) || (a.created || '').localeCompare(b.created || ''));
    const events = list.filter(i => i.kind === 'event').sort(byTime);
    const ideas = list.filter(i => i.kind === 'idea').sort(byTime);
    const doneN = tasks.filter(i => i.done).length;
    const parts = [];
    const md = moneyDaysOn(d);
    if (md.length) parts.push(el('button', {
      type: 'button', class: 'money-day', text: `₩ 오늘은 ${md.join(' · ')} — 돈 기록 열기 →`.replace('오늘은', d === today() ? '오늘은' : '이날은'),
      onclick: () => { window.Money && Money.openMonth(d.slice(0, 7)); showTab('money'); }
    }));
    const due = d === today() && backupDue();
    if (due) parts.push(el('div', { class: 'backup-due', role: 'note' },
      el('p', { text: due.days === null ? `기록 ${due.total}개가 이 기기에만 있어요. 백업 파일을 한 번 받아 두세요.` : `마지막 백업이 ${due.days}일 전이에요. 기록 ${due.total}개를 백업해 두세요.` }),
      el('div', { class: 'btnrow' },
        el('button', { type: 'button', class: 'primary', text: '지금 백업', onclick: () => { exportJson(); renderDiaryItems(); } }),
        el('button', { type: 'button', class: 'link', text: '일주일 뒤에', onclick: () => { try { localStorage.setItem('backupSnooze', addDays(today(), 7)); } catch (e) { /* 무시 */ } renderDiaryItems(); } }))));
    if (d === today()) {
      const overdue = S.items.filter(i => CHECKABLE.has(i.kind) && !i.done && i.date < d).length;
      if (overdue) parts.push(el('button', {
        type: 'button', class: 'carry', text: `지난 미완료 ${overdue}개 보기 →`,
        onclick: () => { $('#fScope').value = 'overdue'; S.shown = PAGE; renderList(); showTab('log'); }
      }));
    }
    parts.push(
      sect('tasks', 'PRIORITY TASKS', '할 일 · 업무', tasks.length ? `${doneN}/${tasks.length} 완료` : '', tasks.map(i => itemRow(i, { hideDate: true, forward: true })), '이날의 할 일이 없어요. 위 입력칸에 적어 보세요.'),
      sect('sched', 'SCHEDULE', '일정', '', events.map(i => itemRow(i, { hideDate: true, hideKind: true, schedule: true })), '일정이 없어요.'),
      sect('notes', 'NOTES', '메모 · 아이디어', '', ideas.map(i => itemRow(i, { hideDate: true, hideKind: true })), '떠오른 생각을 적어 두세요.'));
    const past = onThisDay(d);
    if (past.length) parts.push(sect('past', 'ON THIS DAY', '지난 해 오늘', '', past.map(e => {
      const ago = Number(d.slice(0, 4)) - Number(e.date.slice(0, 4));
      return el('li', {}, el('button', { type: 'button', class: 'past-entry', onclick: () => openDiary(e.date) },
        el('span', { class: 'ago', text: `${ago}년 전` }),
        el('span', { class: 'pt', text: e.title || (e.body || '').split('\n')[0].slice(0, 40) || '(제목 없음)' }),
        e.mood ? el('span', { class: 'pm', text: e.mood.split(' ')[0] }) : null));
    }), ''));
    $('#dItems').replaceChildren(...parts);
    renderMini();
  }
  function markDirty() {
    diaryDirty = true;
    $('#dStatus').textContent = '작성 중…';
    clearTimeout(diaryTimer);
    diaryTimer = setTimeout(() => saveDiary(false), 1200);
  }
  async function saveDiary(explicit) {
    clearTimeout(diaryTimer);
    const date = S.diaryDate;
    const title = $('#dTitle').value.trim();
    const body = $('#dBody').value.replace(/\s+$/, '');
    const mood = currentMood;
    if (!diaryDirty && !explicit) return;
    await guard(async () => {
      if (!title && !body && !mood) {
        if (S.entries.has(date)) { await del('entries', date); S.entries.delete(date); }
        diaryDirty = false;
        $('#dStatus').textContent = '빈 일기라 저장하지 않았어요';
        if (explicit) toast('내용이 비어 있어 저장하지 않았어요');
      } else {
        const entry = { date, title, body, mood, updated: new Date().toISOString() };
        await putAll('entries', [entry]);
        S.entries.set(date, entry);
        diaryDirty = false;
        $('#dStatus').textContent = `저장됨 · ${fmtTime(entry.updated)}`;
        if (explicit) { toast('일기를 저장했어요'); window.Desk && Desk.react('diary'); }
      }
      renderCalendar(); renderArchive(); renderCounts();
    });
  }
  async function openDiary(date) {
    if (diaryDirty) await saveDiary(false);
    S.diaryDate = isDate(date) ? date : today();
    if (!$('#quickText').value.trim()) $('#quickDate').value = S.diaryDate;
    loadDiaryForm();
    showTab('diary');
  }

  // ───────── 달력 ─────────
  function dayMarks() {
    const itemCount = new Map();
    for (const i of S.items) itemCount.set(i.date, (itemCount.get(i.date) || 0) + 1);
    return itemCount;
  }
  // 돈 관련 날(월급날·배당일 등): 매달 같은 날. 31일처럼 없는 날은 그달 마지막 날로.
  function moneyDaysOn(ds) {
    const p = S.money.get('profile');
    if (!p || !Array.isArray(p.moneyDays)) return [];
    const d = parse(ds), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return p.moneyDays.filter(m => m && m.label && Math.min(Number(m.day) || 0, last) === d.getDate()).map(m => m.label);
  }
  // 기분 통계: prefix('2026-12' 또는 '2026')에 해당하는 일기의 기분 분포와 요일별 평균
  function moodStats(prefix) {
    const list = [...S.entries.values()].filter(e => e.date.startsWith(prefix));
    const byMood = new Map(MOODS.map(m => [m, 0]));
    const wd = Array.from({ length: 7 }, () => ({ sum: 0, n: 0 }));
    let rated = 0, good = 0, low = 0;
    for (const e of list) {
      const lv = moodLevel(e.mood);
      if (lv === undefined) continue;
      rated++; if (lv > 0) good++; else if (lv < 0) low++;
      const key = MOODS.find(m => m.split(' ')[0] === e.mood.split(' ')[0]);
      byMood.set(key, byMood.get(key) + 1);
      const w = wd[parse(e.date).getDay()]; w.sum += lv; w.n++;
    }
    return { total: list.length, rated, good, low, byMood, wd: wd.map(w => (w.n ? w.sum / w.n : null)) };
  }
  function renderMoodStats(prefix, label) {
    const st = moodStats(prefix);
    const head = el('h3', { class: 'sect-title' }, el('span', { class: 'en', text: 'MOOD' }), el('span', { class: 'ko', text: label + ' 기분' }));
    if (!st.rated) return el('div', { class: 'page mood-stats' }, head, el('p', { class: 'muted small', text: '일기에 기분을 고르면 여기에 모아서 보여 줘요.' }));
    const max = Math.max(...st.byMood.values());
    const rows = [...st.byMood].filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([m, n]) => {
      const lv = moodLevel(m);
      return el('div', { class: 'mrow-bar' },
        el('span', { class: 'mb-label', text: m }),
        el('span', { class: 'mb-track' }, el('i', { class: 'mb-fill mood' + (lv < 0 ? 'n' : 'p') + Math.abs(lv), style: `width:${Math.round(n / max * 100)}%` })),
        el('span', { class: 'mb-n', text: `${n}일 · ${Math.round(n / st.rated * 100)}%` }));
    });
    const avg = st.wd;
    const best = avg.reduce((bi, v, i) => (v !== null && (bi < 0 || v > avg[bi]) ? i : bi), -1);
    const worst = avg.reduce((bi, v, i) => (v !== null && (bi < 0 || v < avg[bi]) ? i : bi), -1);
    const cls = v => (v === null ? ' none' : v >= 1.5 ? ' moodp2' : v >= 0.5 ? ' moodp1' : v > -0.5 ? ' mood0' : v > -1.5 ? ' moodn1' : ' moodn2');
    const week = el('div', { class: 'wd-mood', 'aria-label': '요일별 평균 기분' },
      ...[...WD].map((w, i) => el('span', { class: 'wd-cell' + cls(avg[i]), title: avg[i] === null ? '기록 없음' : `평균 ${avg[i].toFixed(1)}` }, el('b', { text: w }))));
    const note = best >= 0 && best !== worst ? `${WD[best]}요일에 기분이 가장 좋고, ${WD[worst]}요일에 가장 지쳐요.` : '';
    return el('div', { class: 'page mood-stats' }, head,
      el('p', { class: 'small', text: `일기 ${st.total}편 중 기분 ${st.rated}일 · 좋은 날 ${st.good}일 · 지친 날 ${st.low}일` }),
      el('div', { class: 'mbars' }, rows),
      el('p', { class: 'muted small', text: '요일별 평균' }), week,
      note ? el('p', { class: 'small mood-note', text: note }) : null);
  }
  function renderCalendar() {
    const cur = parse(S.calCursor);
    const body = $('#calBody');
    const counts = dayMarks();
    const t = today();
    $$('[data-cmode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cmode === S.calMode)));
    if (S.calMode === 'month') {
      const y = cur.getFullYear(), m = cur.getMonth();
      $('#cTitle').textContent = `${y}년 ${m + 1}월`;
      const first = new Date(y, m, 1).getDay();
      const days = new Date(y, m + 1, 0).getDate();
      const cells = [...WD].map(w => el('div', { class: 'wd', text: w }));
      for (let i = 0; i < first; i++) cells.push(el('div', { class: 'day out', 'aria-hidden': 'true' }));
      for (let d = 1; d <= days; d++) {
        const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
        const e = S.entries.get(ds), n = counts.get(ds) || 0;
        const md = moneyDaysOn(ds);
        const label = `${m + 1}월 ${d}일${e ? ', 일기 있음' : ''}${n ? `, 기록 ${n}개` : ''}${md.length ? ', ' + md.join('·') : ''}`;
        cells.push(el('button', { type: 'button', class: 'day' + (ds === t ? ' today' : ''), 'aria-label': label, onclick: () => openDiary(ds) },
          el('span', { class: 'n', text: d }),
          el('span', { class: 'marks' }, e ? el('span', { class: 'dot entry' }) : null, n ? el('span', { class: e ? '' : 'dot todo', text: e ? `+${n}` : '' }) : null, e && e.mood ? el('span', { text: e.mood.split(' ')[0] }) : null),
          md.length ? el('span', { class: 'money-tag', title: md.join(', '), text: '₩ ' + md[0] + (md.length > 1 ? ` +${md.length - 1}` : '') }) : null));
      }
      body.replaceChildren(el('div', { class: 'month' }, cells), renderMoodStats(`${y}-${pad(m + 1)}`, `${m + 1}월`));
    } else {
      const y = cur.getFullYear();
      const total = [...S.entries.keys()].filter(k => k.startsWith(y + '-')).length;
      $('#cTitle').textContent = `${y}년 · 일기 ${total}편`;
      const months = [];
      for (let m = 0; m < 12; m++) {
        const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
        const g = [];
        for (let i = 0; i < first; i++) g.push(el('span', { class: 'c blank' }));
        for (let d = 1; d <= days; d++) {
          const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
          const en = S.entries.get(ds), lv = en && moodLevel(en.mood);
          const cls = 'c' + (en ? ' has-entry' + (lv !== undefined ? ' mood' + (lv < 0 ? 'n' : 'p') + Math.abs(lv) : '') : counts.has(ds) ? ' has-item' : '') + (ds === t ? ' today' : '');
          g.push(el('button', { type: 'button', class: cls, 'aria-label': `${m + 1}월 ${d}일`, title: `${m + 1}/${d}`, onclick: () => openDiary(ds) }));
        }
        months.push(el('div', { class: 'mini' },
          el('h3', {}, el('button', { type: 'button', text: `${m + 1}월`, onclick: () => { S.calMode = 'month'; S.calCursor = `${y}-${pad(m + 1)}-01`; renderCalendar(); } })),
          el('div', { class: 'g' }, g)));
      }
      body.replaceChildren(el('div', { class: 'year' }, months),
        el('p', { class: 'legend muted small mood-legend' }, '1년 기분 지도: ',
          ...[['p2', '아주 좋음'], ['p1', '좋음'], ['0', '기분 없음'], ['n1', '지침'], ['n2', '힘듦']].map(([c, l]) => el('span', {}, el('i', { class: 'sw mood' + c }), l)),
          el('span', {}, el('i', { class: 'sw has-item' }), '업무·메모만')),
        renderMoodStats(String(y), `${y}년`));
    }
  }
  function moveCal(dir) {
    const d = parse(S.calCursor);
    if (S.calMode === 'month') d.setMonth(d.getMonth() + dir, 1); else d.setFullYear(d.getFullYear() + dir, 0, 1);
    S.calCursor = ymd(d);
    renderCalendar();
  }

  // ───────── 보관함 ─────────
  function renderArchive() {
    const q = $('#aText').value.trim().toLowerCase();
    const list = [...S.entries.values()]
      .filter(e => !q || (e.title || '').toLowerCase().includes(q) || (e.body || '').toLowerCase().includes(q) || e.date.includes(q))
      .sort((a, b) => b.date.localeCompare(a.date));
    $('#aMeta').textContent = q ? `“${q}” 검색 결과 ${list.length}편` : `일기 ${list.length}편`;
    const ul = $('#aList');
    const rows = [];
    let month = '';
    for (const e of list.slice(0, S.aShown)) {
      const d = parse(e.date), mk = e.date.slice(0, 7);
      if (mk !== month) { month = mk; rows.push(el('li', { class: 'month-head', text: `${d.getFullYear()}년 ${d.getMonth() + 1}월` })); }
      rows.push(el('li', {},
        el('button', { type: 'button', class: 'entry', onclick: () => openDiary(e.date), 'aria-label': `${fmtDate(e.date)} ${e.title || '제목 없음'}` },
          el('span', { class: 'dblock' }, el('span', { class: 'dd', text: d.getDate() }), el('span', { class: 'dw', text: WD[d.getDay()] })),
          el('span', { class: 'ebody' },
            el('span', { class: 't', text: e.title || '(제목 없음)' }),
            el('span', { class: 's', text: (e.body || '').slice(0, 200) })),
          e.mood ? el('span', { class: 'mood', text: e.mood.split(' ')[0], title: e.mood }) : null)));
    }
    ul.replaceChildren(...rows);
    const rest = list.length - S.aShown;
    $('#aMore').hidden = rest <= 0;
    if (rest > 0) $('#aMore').textContent = `이전 일기 더 보기 (${rest}편 남음)`;
    if (!list.length) ul.append(el('li', { class: 'empty', text: q ? '검색 결과가 없어요.' : '아직 일기가 없어요. ‘하루’에서 오늘의 기록을 남겨 보세요.' }));
  }

  // ───────── 백업 ─────────
  function countsOf() {
    const c = { entries: S.entries.size };
    for (const k of KINDS) c[k] = S.items.filter(i => i.kind === k).length;
    c.money = [...S.money.values()].filter(m => m.kind === 'month').length;
    return c;
  }
  function renderCounts() {
    const c = countsOf();
    const rows = [['일기', c.entries], ['할 일', c.task], ['주요 업무', c.work], ['아이디어', c.idea], ['일정', c.event], ['돈 기록(달)', c.money]];
    $('#counts').replaceChildren(...rows.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))));
    const last = localStorage.getItem('lastBackup');
    $('#lastBackup').textContent = last ? `마지막 JSON 내보내기: ${fmtDate(last.slice(0, 10))} ${fmtTime(last)}` : '아직 JSON 백업을 내보낸 적이 없어요.';
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function buildBackup() {
    return {
      format: FORMAT, version: 2, exportedAt: new Date().toISOString(),
      entries: [...S.entries.values()].sort((a, b) => a.date.localeCompare(b.date)),
      items: [...S.items].sort((a, b) => a.date.localeCompare(b.date) || (a.created || '').localeCompare(b.created || '')),
      money: [...S.money.values()].sort((a, b) => a.id.localeCompare(b.id))
    };
  }
  function exportJson() {
    download(`my-life-journal-${today()}.json`, JSON.stringify(buildBackup(), null, 2), 'application/json');
    localStorage.setItem('lastBackup', new Date().toISOString());
    renderCounts();
    toast('JSON 백업 파일을 만들었어요');
  }
  function buildMarkdown() {
    const dates = new Set([...S.entries.keys(), ...S.items.map(i => i.date)]);
    const out = ['# 나의 인생 아카이브', '', `내보낸 날: ${fmtDate(today())}`, ''];
    for (const d of [...dates].sort().reverse()) {
      const e = S.entries.get(d);
      out.push(`## ${fmtDate(d)}${e && e.mood ? ' ' + e.mood : ''}`, '');
      if (e) {
        if (e.title) out.push(`### ${e.title}`, '');
        if (e.body) out.push(e.body, '');
      }
      for (const k of KINDS) {
        const g = S.items.filter(i => i.date === d && i.kind === k).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
        if (!g.length) continue;
        out.push(`**${KIND_LABEL[k]}**`, '');
        for (const i of g) {
          const lines = i.text.split('\n');
          const head = CHECKABLE.has(k) ? `- [${i.done ? 'x' : ' '}] ` : '- ';
          out.push(head + (i.time ? i.time + ' ' : '') + lines[0], ...lines.slice(1).map(l => '  ' + l));
        }
        out.push('');
      }
    }
    if (window.Money) out.push(...Money.markdown());
    return out.join('\n');
  }
  function exportMd() {
    download(`my-life-journal-${today()}.md`, buildMarkdown(), 'text/markdown');
    toast('Markdown 파일을 만들었어요');
  }

  // 가져오기: 버전 1(entries) · 버전 2(entries + items) 모두 지원
  function normEntry(e) {
    if (!e || !isDate(e.date)) return null;
    return { date: e.date, title: String(e.title || ''), body: String(e.body || ''), mood: String(e.mood || ''), updated: String(e.updated || '') };
  }
  function normItem(i) {
    if (!i || i.id == null || !KINDS.includes(i.kind) || typeof i.text !== 'string' || !isDate(i.date)) return null;
    return {
      id: String(i.id), kind: i.kind, text: i.text, date: i.date, time: typeof i.time === 'string' ? i.time : '',
      done: !!i.done, created: String(i.created || ''), revision: Number(i.revision) || 1
    };
  }
  const MONEY_ID = /^(profile|year:\d{4}|month:\d{4}-\d{2})$/;
  function normMoney(m) {
    if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !MONEY_ID.test(m.id)) return null;
    const kind = m.id.split(':')[0];
    if (m.kind !== kind) return null;
    try { return JSON.parse(JSON.stringify(m)); } catch (e) { return null; }
  }
  const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => (o[key] = x[key], o), {}) : x));
  const sameMoney = (a, b) => { const strip = o => Object.assign({}, o, { updated: '' }); return stable(strip(a)) === stable(strip(b)); };
  const sameEntry = (a, b) => a.title === b.title && a.body === b.body && (a.mood || '') === (b.mood || '');
  const sameItem = (a, b) => a.kind === b.kind && a.text === b.text && a.date === b.date && (a.time || '') === (b.time || '') && !!a.done === !!b.done;

  function planImport(data) {
    if (!data || typeof data !== 'object') throw new Error('JSON 형식이 아니에요.');
    if (data.format !== FORMAT) throw new Error(`이 앱의 백업 파일이 아니에요 (format: ${data.format || '없음'}).`);
    const version = Number(data.version) || (data.items ? 2 : 1);
    if (version > 2) throw new Error(`더 새로운 버전(${version})의 백업이에요. 앱을 업데이트해 주세요.`);
    const rawEntries = Array.isArray(data.entries) ? data.entries : (data.entries && typeof data.entries === 'object' ? Object.entries(data.entries).map(([date, v]) => Object.assign({ date }, v)) : []);
    const rawItems = version >= 2 && Array.isArray(data.items) ? data.items : [];
    const rawMoney = version >= 2 && Array.isArray(data.money) ? data.money : [];
    const r = { version, entries: { add: [], same: 0, conflict: 0, invalid: 0 }, items: { add: [], same: 0, conflict: 0, invalid: 0 }, money: { add: [], same: 0, conflict: 0, invalid: 0 } };
    const seenE = new Set(), seenI = new Set();
    for (const raw of rawEntries) {
      const e = normEntry(raw);
      if (!e || seenE.has(e.date)) { r.entries.invalid++; continue; }
      seenE.add(e.date);
      const cur = S.entries.get(e.date);
      if (!cur) r.entries.add.push(e); else if (sameEntry(cur, e)) r.entries.same++; else r.entries.conflict++;
    }
    for (const raw of rawItems) {
      const i = normItem(raw);
      if (!i || seenI.has(i.id)) { r.items.invalid++; continue; }
      seenI.add(i.id);
      const cur = findItem(i.id);
      if (!cur) r.items.add.push(i); else if (sameItem(cur, i)) r.items.same++; else r.items.conflict++;
    }
    const seenM = new Set();
    for (const raw of rawMoney) {
      const m = normMoney(raw);
      if (!m || seenM.has(m.id)) { r.money.invalid++; continue; }
      seenM.add(m.id);
      const cur = S.money.get(m.id);
      if (!cur) r.money.add.push(m); else if (sameMoney(cur, m)) r.money.same++; else r.money.conflict++;
    }
    return r;
  }
  async function importFile(file) {
    const box = $('#importReport');
    let plan;
    try { plan = planImport(JSON.parse(await file.text())); }
    catch (err) { box.replaceChildren(el('p', { class: 'err', text: '가져오지 못했어요: ' + (err.message || err) })); return; }
    await guard(async () => {
      await run(['entries', 'items', 'money'], 'readwrite', t => {
        const es = t.objectStore('entries'), is = t.objectStore('items'), ms = t.objectStore('money');
        plan.entries.add.forEach(e => es.add(e));   // add: 이미 있으면 실패 → 덮어쓰기 방지
        plan.items.add.forEach(i => is.add(i));
        plan.money.add.forEach(m => ms.add(m));
      });
      await load();
      const row = (name, p) => el('tr', {}, el('td', { text: name }), el('td', { text: p.add.length }), el('td', { text: p.same }), el('td', { text: p.conflict }), el('td', { text: p.invalid }));
      box.replaceChildren(
        el('p', { text: `“${file.name}” (백업 버전 ${plan.version})을 가져왔어요.` }),
        el('table', {}, el('thead', {}, el('tr', {}, ...['구분', '새로 추가', '이미 같음', '충돌(현재 유지)', '건너뜀'].map(h => el('th', { text: h })))),
          el('tbody', {}, row('일기', plan.entries), row('업무·메모', plan.items), row('돈 기록', plan.money))));
      const added = plan.entries.add.length + plan.items.add.length + plan.money.add.length;
      toast(added ? `${added}개 기록을 복원했어요` : '새로 추가할 기록이 없었어요 (중복 없음)');
      if (added) window.Desk && Desk.react('import');
      renderAll();
    });
  }

  // ───────── 화면 전환 ─────────
  function showTab(name) {
    S.tab = name;
    $$('[role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    $$('.panel').forEach(p => { p.hidden = p.id !== 'tab-' + name; });
    // 하루·할 일 외 화면에서는 입력칸만 한 줄로 (누르면 종류·날짜 옵션이 펼쳐짐)
    $('#quick').classList.toggle('compact', !['diary', 'log'].includes(name));
    if (name === 'diary') loadDiaryForm();
    if (name === 'money' && window.Money) Money.render();
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  }
  function renderAll() {
    renderList(); renderUpcoming(); renderCalendar(); renderArchive(); renderCounts();
    if (S.tab === 'diary') renderDiaryItems();
    if (window.Money) Money.render();
  }

  // ───────── 처음 온 사람 안내 ─────────
  function hideWelcome() {
    try { localStorage.setItem('welcomed', '1'); } catch (e) { /* 무시 */ }
    $('#welcome').hidden = true;
  }
  function showWelcome() {
    let done = null;
    try { done = localStorage.getItem('welcomed'); } catch (e) { /* 무시 */ }
    $('#welcome').hidden = !!done || S.items.length > 0 || S.entries.size > 0;
  }

  // ───────── 시작 ─────────
  async function init() {
    if ($('#todayLabel')) $('#todayLabel').textContent = fmtDate(today());
    $('#quickDate').value = today();
    window.Desk && Desk.init($('#desk'));

    $('#quick').addEventListener('submit', saveQuick);
    $('#quickText').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#quick').requestSubmit(); } });
    $$('input[name=kind]').forEach(r => r.addEventListener('change', syncQuickKind));
    syncQuickKind();

    ['#fText', '#fKind', '#fStatus', '#fScope'].forEach(s => $(s).addEventListener('input', () => { S.shown = PAGE; renderList(); }));
    $('#moreBtn').addEventListener('click', () => { S.shown += PAGE; renderList(); });

    $$('[role=tab]').forEach(b => b.addEventListener('click', async () => { if (diaryDirty) await saveDiary(false); showTab(b.dataset.tab); }));
    $('#diaryForm').addEventListener('submit', e => { e.preventDefault(); saveDiary(true); });
    $('#dTitle').addEventListener('input', markDirty);
    $('#dBody').addEventListener('input', markDirty);
    $('#dDate').addEventListener('change', e => openDiary(e.target.value));
    $('#dPrev').addEventListener('click', () => openDiary(addDays(S.diaryDate, -1)));
    $('#dNext').addEventListener('click', () => openDiary(addDays(S.diaryDate, 1)));
    $('#dToday').addEventListener('click', () => openDiary(today()));
    window.addEventListener('pagehide', () => { if (diaryDirty) saveDiary(false); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && diaryDirty) saveDiary(false); });

    $('#cPrev').addEventListener('click', () => moveCal(-1));
    $('#cNext').addEventListener('click', () => moveCal(1));
    $('#cToday').addEventListener('click', () => { S.calCursor = today(); renderCalendar(); });
    $$('[data-cmode]').forEach(b => b.addEventListener('click', () => { S.calMode = b.dataset.cmode; renderCalendar(); }));

    $('#aText').addEventListener('input', () => { S.aShown = PAGE; renderArchive(); });
    $('#aMore').addEventListener('click', () => { S.aShown += PAGE; renderArchive(); });
    $('#exportJson').addEventListener('click', exportJson);
    $('#exportMd').addEventListener('click', exportMd);
    $('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; });

    window.Money && Money.init();
    try { await load(); }
    catch (err) { toast('저장소를 열지 못했어요: ' + (err.message || err)); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    const start = location.hash.slice(1);
    $('#welcomeClose').addEventListener('click', hideWelcome);
    showWelcome();
    showTab(['log', 'diary', 'cal', 'archive', 'money', 'backup'].includes(start) ? start : 'diary');
    renderAll();
    document.documentElement.dataset.ready = '1';

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW 등록 실패', err));
    }
  }

  // 테스트·디버깅용 (UI에는 영향 없음)
  window.Archive = {
    buildBackup, buildMarkdown, planImport, counts: countsOf, toast, fmtDate, KIND_LABEL,
    diaryDate: () => S.diaryDate,
    itemsOn: d => S.items.filter(i => i.date === d),
    entryOn: d => S.entries.get(d) || null,
    moneyGet: id => S.money.get(id) || null,
    moneyAll: () => [...S.money.values()],
    async moneyPut(doc) { doc.updated = new Date().toISOString(); await putAll('money', [doc]); S.money.set(doc.id, doc); },
    moneyDaysOn,
    refreshCalendar: () => { renderCalendar(); if (S.tab === 'diary') renderDiaryItems(); }
  };
  document.addEventListener('DOMContentLoaded', init);
})();
