/* 돈 기록 — 올해 목표, 매달 투자·자산·회고, 리밸런싱, 노후 준비.
   직접 적는 방식이라 은행·증권사와 연결하지 않고, 외부로 아무것도 보내지 않습니다. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const pad = n => String(n).padStart(2, '0');
  const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const GOALS = [['finance', '재정', '이번에 모으거나 투자할 금액은?'], ['culture', '문화', '나의 성장을 위해 해 볼 것은?'], ['hobby', '취미', '나를 즐겁게 할 것은?'], ['love', '사랑', '소중한 사람과 함께할 것은?'], ['career', '커리어', '일에서 이루고 싶은 것은?']];
  const DEFAULT_ACCOUNTS = [['isa', 'ISA'], ['pension1', '연금저축'], ['irp', 'IRP'], ['brokerage', '종합(위탁)'], ['savings', '예금·적금']];
  const SUBS = [['month', '이달'], ['year', '올해'], ['retire', '노후'], ['setup', '계좌·날짜']];

  const M = { sub: 'month', ym: now(), pending: new Set(), timer: 0, calc: [] };

  // ───────── 숫자 ─────────
  // "120만", "1.5억", "1,200,000", "3만 5천" 모두 원 단위 숫자로
  function parseWon(v) {
    let s = String(v == null ? '' : v).replace(/[,\s원]/g, '');
    if (!s) return null;
    const neg = s.startsWith('-') || s.startsWith('−');
    s = s.replace(/^[-−+]/, '');
    let total = 0, m, matched = false;
    const re = /(\d+(?:\.\d+)?)(억|천만|백만|만|천)?/g;
    const unit = { 억: 1e8, 천만: 1e7, 백만: 1e6, 만: 1e4, 천: 1e3 };
    let rest = s;
    while ((m = re.exec(s))) { if (!m[0]) break; matched = true; total += parseFloat(m[1]) * (unit[m[2]] || 1); rest = rest.replace(m[0], ''); }
    if (!matched || rest) return null;
    total = Math.round(total);
    return neg ? -total : total;
  }
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const has = v => typeof v === 'number' && isFinite(v);
  const won = v => (has(v) ? Math.round(v).toLocaleString('ko-KR') : '');
  function short(v) { // 그래프 눈금용
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e8) return s + (+(a / 1e8).toFixed(a >= 1e9 ? 0 : 1)) + '억';
    if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString('ko-KR') + '만';
    return s + Math.round(a).toLocaleString('ko-KR');
  }
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + won(Math.abs(v)) + '원';

  // ───────── 문서 ─────────
  function blank(id) {
    const kind = id.split(':')[0];
    if (kind === 'profile') return {
      id, kind, accounts: DEFAULT_ACCOUNTS.map(([i, name]) => ({ id: i, name })), moneyDays: [],
      birthYear: null, retireAge: null, pensionAge: null,
      pension: { national: { monthly: null, years: '', start: '' }, retirement: { monthly: null, balance: null, goal: null }, personal: { monthly: null, balance: null, goal: null } }
    };
    if (kind === 'year') return { id, kind, word: '', color: '#8c3b3b', colorName: '', life: '', startAssets: '', bucket: [], goals: {}, goalsDone: {}, reward: {}, penalty: {}, rebalanceDate: '', rebalance: {}, yearReview: '' };
    return { id, kind, income: null, expense: null, goals: {}, trades: [], assets: {}, spend: '', review: { journal: '', good: '', improve: '' } };
  }
  const cache = new Map(); // 아직 저장 전인 빈 문서
  function doc(id) {
    const saved = Archive.moneyGet(id);
    if (saved) return saved;
    if (!cache.has(id)) cache.set(id, blank(id));
    return cache.get(id);
  }
  const profile = () => doc('profile');
  const accounts = () => profile().accounts || [];

  function save(d) {
    cache.delete(d.id);
    M.pending.add(d);
    setStatus('저장 중…');
    clearTimeout(M.timer);
    M.timer = setTimeout(flush, 500);
  }
  async function flush() {
    clearTimeout(M.timer);
    const list = [...M.pending]; M.pending.clear();
    if (!list.length) return;
    try {
      for (const d of list) await Archive.moneyPut(d);
      setStatus('저장됨');
      if (list.some(d => d.kind === 'profile')) Archive.refreshCalendar();
    } catch (e) { setStatus('저장 실패: ' + (e.message || e)); }
  }
  function setStatus(t) { const s = $('#mStatus'); if (s) s.textContent = t; }

  // ───────── DOM 도우미 ─────────
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'value' || k === 'checked') n[k] = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
    return n;
  }
  const NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, ...kids) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) n.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) n.append(c);
    return n;
  }
  const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
  const getP = (o, path) => path.reduce((a, k) => (a == null ? a : a[k]), o);
  function setP(o, path, v) {
    let t = o;
    for (const k of path.slice(0, -1)) { if (t[k] == null || typeof t[k] !== 'object') t[k] = {}; t = t[k]; }
    t[path[path.length - 1]] = v;
  }
  function recalc() { M.calc.forEach(f => f()); }
  const live = fn => { const n = el('span', { class: 'calc' }); const f = () => { const r = fn(); if (r instanceof Node) n.replaceChildren(r); else n.textContent = r; }; M.calc.push(f); f(); return n; };

  // 입력 칸: 값이 바뀌면 문서에 넣고 잠시 뒤 저장
  function input(d, path, o = {}) {
    const type = o.type || 'text';
    const cur = getP(d, path);
    let n;
    if (type === 'area') n = el('textarea', { rows: o.rows || 3, placeholder: o.ph || '', 'aria-label': o.label, value: cur || '' });
    else if (type === 'won') n = el('input', { inputmode: 'numeric', class: 'won', placeholder: o.ph || '0', 'aria-label': o.label, value: has(cur) ? won(cur) : '' });
    else n = el('input', { type: type === 'int' ? 'number' : type, inputmode: type === 'int' ? 'numeric' : null, min: o.min, max: o.max, placeholder: o.ph || '', 'aria-label': o.label, value: cur == null ? '' : cur });
    n.addEventListener('input', () => {
      let v = n.value;
      if (type === 'won') { v = parseWon(v); n.classList.toggle('bad', n.value.trim() !== '' && v == null); }
      else if (type === 'int') v = v === '' ? null : Number(v);
      setP(d, path, v);
      save(o.owner || d); recalc();
      if (o.after) o.after();
    });
    if (type === 'won') n.addEventListener('blur', () => { const v = getP(d, path); if (has(v)) n.value = won(v); });
    return n;
  }
  const row = (label, ...kids) => el('label', { class: 'mrow' }, el('span', { class: 'mlabel', text: label }), ...kids);
  function sect(en, ko, ...kids) {
    return el('section', { class: 'msect' }, el('h3', { class: 'sect-title' }, el('span', { class: 'en', text: en }), el('span', { class: 'ko', text: ko })), ...kids);
  }
  const hint = t => el('p', { class: 'muted small mhint', text: t });

  // ───────── 계산 ─────────
  function monthTotals(ym) {
    const d = Archive.moneyGet('month:' + ym);
    if (!d) return null;
    let bal = 0, div = 0, any = false;
    for (const a of Object.values(d.assets || {})) { if (has(a.balance)) { bal += a.balance; any = true; } div += num(a.dividend); }
    return { balance: any ? bal : null, dividend: div, invested: (d.trades || []).reduce((s, t) => s + num(t.amount), 0) };
  }
  const prevYm = ym => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const ymLabel = ym => { const [y, m] = ym.split('-').map(Number); return `${y}년 ${m}월`; };

  // ───────── 화면: 이달 ─────────
  function renderMonth() {
    const d = doc('month:' + M.ym);
    const accs = accounts();
    const out = [];

    // 돈 관련 날
    const days = (profile().moneyDays || []).filter(x => x.label).sort((a, b) => a.day - b.day);
    out.push(sect('MONEY DAYS', '이달의 돈 날짜',
      days.length ? el('ul', { class: 'mdays' }, days.map(x => el('li', {}, el('b', { text: `${x.day}일` }), ' ', x.label)))
        : hint('월급날, 배당 들어오는 날, 적금 넣는 날을 ‘계좌·날짜’에 적어 두면 달력과 하루 페이지에 표시돼요.'),
      el('button', { type: 'button', class: 'link', text: '날짜 편집 →', onclick: () => go('setup') })));

    // 이달의 투자금
    out.push(sect('BUDGET', '이달의 투자금',
      hint('들어올 돈과 나갈 돈을 먼저 적고, 투자할 수 있는 돈을 정해요. “250만”처럼 써도 돼요.'),
      el('div', { class: 'budget' },
        row('이번 달 총수입', input(d, ['income'], { type: 'won', label: '이번 달 총수입' })),
        row('− 예상 지출', input(d, ['expense'], { type: 'won', label: '이번 달 예상 지출' })),
        el('div', { class: 'mrow total' }, el('span', { class: 'mlabel', text: '= 투자 가능 금액' }),
          live(() => (has(d.income) || has(d.expense) ? won(num(d.income) - num(d.expense)) + '원' : '—'))))));

    // 이달의 목표
    out.push(sect('GOALS', '이달의 목표', GOALS.map(([k, tag, q]) => {
      const r = row(tag, input(d, ['goals', k], { label: `${tag} 목표`, ph: q.replace('이번에', '이번 달') }));
      r.classList.add('goal'); return r;
    })));

    // 계좌별 투자 기록
    const plan = () => num(d.income) - num(d.expense);
    out.push(sect('INVEST', '계좌별 투자 기록',
      hint('계좌마다 무엇을 얼마나 샀는지 적어요.'),
      accs.length ? accs.map(a => tradeCard(d, a)) : hint('먼저 ‘계좌·날짜’에서 계좌를 추가해 주세요.'),
      el('p', { class: 'msum' }, live(() => {
        const t = (d.trades || []).reduce((s, x) => s + num(x.amount), 0);
        return `이달 투자 합계 ${won(t)}원` + (plan() > 0 ? ` · 계획의 ${Math.round(t / plan() * 100)}%` : '');
      }))));

    // 이달의 자산 현황
    const prev = Archive.moneyGet('month:' + prevYm(M.ym));
    const prevTot = monthTotals(prevYm(M.ym));
    out.push(sect('ASSETS', '이달의 자산 현황',
      hint('정한 날에 계좌별 현재 잔고(평가금)와 이번 달 받은 이자·배당을 적어요. 흐린 숫자는 지난달 값이에요.'),
      el('div', { class: 'ledger', role: 'table', 'aria-label': '계좌별 자산' },
        el('div', { class: 'lrow lhead', role: 'row' }, el('span', { text: '계좌' }), el('span', { text: '현재 잔고(평가금)' }), el('span', { text: '이자·배당' })),
        accs.map(a => {
          const p = prev && prev.assets && prev.assets[a.id] || {};
          return el('div', { class: 'lrow', role: 'row' }, el('span', { class: 'lname', text: a.name }),
            input(d, ['assets', a.id, 'balance'], { type: 'won', label: `${a.name} 잔고`, ph: has(p.balance) ? won(p.balance) : '0' }),
            input(d, ['assets', a.id, 'dividend'], { type: 'won', label: `${a.name} 이자·배당`, ph: '0' }));
        }),
        el('div', { class: 'lrow lfoot', role: 'row' }, el('span', { text: '합계' }),
          live(() => { const t = monthTotals(M.ym) || sumNow(d); return has(t.balance) ? won(t.balance) + '원' : '—'; }),
          live(() => won(sumNow(d).dividend) + '원'))),
      el('p', { class: 'msum' }, live(() => {
        const t = sumNow(d);
        if (!has(t.balance) || !prevTot || !has(prevTot.balance)) return '';
        const diff = t.balance - prevTot.balance;
        return `지난달보다 ${signed(diff)}` + (prevTot.balance ? ` (${(diff / prevTot.balance * 100).toFixed(1)}%)` : '');
      }))));

    // 배당금과 수익소비
    out.push(sect('DIVIDEND', '배당금과 수익소비',
      hint('원금은 그대로 두고, 이자·배당으로 생긴 수익 안에서만 나에게 선물해요. 그렇게 쓴 돈을 적어 두세요.'),
      el('div', { class: 'mrow total' }, el('span', { class: 'mlabel', text: '이달 받은 이자·배당' }), live(() => won(sumNow(d).dividend) + '원')),
      row('수익으로 한 소비', input(d, ['spend'], { label: '수익소비', ph: '예: 배당금으로 부모님과 저녁' }))));

    // 회고
    out.push(sect('REVIEW', '이달 돌아보기',
      row('투자 일지', input(d, ['review', 'journal'], { type: 'area', label: '투자 일지', ph: '이번 달 시장은 어땠고, 내 마음은 어땠나요?' })),
      row('칭찬할 점', input(d, ['review', 'good'], { type: 'area', rows: 2, label: '칭찬할 점', ph: '돈 관리에서 잘한 점' })),
      row('보완할 점', input(d, ['review', 'improve'], { type: 'area', rows: 2, label: '보완할 점', ph: '다음 달엔 어떻게 해 볼까요?' }))));
    return out;
  }
  function sumNow(d) {
    let bal = 0, div = 0, any = false;
    for (const a of Object.values(d.assets || {})) { if (has(a.balance)) { bal += a.balance; any = true; } div += num(a.dividend); }
    return { balance: any ? bal : null, dividend: div };
  }
  function tradeCard(d, a) {
    const list = () => (d.trades || []).filter(t => t.acc === a.id);
    const box = el('div', { class: 'trade-card' });
    const draw = () => {
      fill(box, 
        el('div', { class: 'tc-head' }, el('b', { text: a.name }), live(() => { const s = list().reduce((x, t) => x + num(t.amount), 0); return s ? won(s) + '원' : ''; })),
        list().length ? el('div', { class: 'trades' }, el('div', { class: 'trow thead' }, ['날짜', '종목', '수량', '금액', ''].map(h => el('span', { text: h }))),
          list().map(t => el('div', { class: 'trow' },
            input(t, ['date'], { type: 'date', label: '날짜', owner: d }),
            input(t, ['name'], { label: '종목', ph: '종목명', owner: d }),
            input(t, ['qty'], { label: '수량', ph: '0', owner: d }),
            input(t, ['amount'], { type: 'won', label: '금액', owner: d }),
            el('button', { type: 'button', class: 'link danger', 'aria-label': '이 줄 삭제', text: '삭제', onclick: () => { d.trades = d.trades.filter(x => x !== t); save(d); draw(); recalc(); } })))) : null,
        el('button', { type: 'button', class: 'link add', text: '+ 기록 추가', onclick: () => {
          d.trades = d.trades || [];
          const day = M.ym === now() ? new Date().getDate() : 1;
          d.trades.push({ id: Math.random().toString(36).slice(2, 10), acc: a.id, date: `${M.ym}-${pad(day)}`, name: '', qty: '', amount: null });
          save(d); draw();
          const ins = box.querySelectorAll('.trow:last-child input'); if (ins[1]) ins[1].focus();
        } }));
    };
    draw();
    return box;
  }

  // ───────── 화면: 올해 ─────────
  function renderYear() {
    const y = M.ym.slice(0, 4);
    const d = doc('year:' + y);
    const out = [];
    out.push(sect('THIS YEAR', `${y}년의 나`,
      row('올해의 단어', input(d, ['word'], { label: '올해의 단어', ph: '예: 꾸준함' })),
      el('div', { class: 'mrow' }, el('span', { class: 'mlabel', text: '올해의 색' }),
        el('span', { class: 'colorpick' }, input(d, ['color'], { type: 'color', label: '올해의 색' }), input(d, ['colorName'], { label: '색 이름', ph: '그 색을 고른 이유' }))),
      row('올해는 어떻게 살고 싶나요', input(d, ['life'], { type: 'area', rows: 2, label: '올해 살고 싶은 모습' })),
      row('지금 가진 돈', input(d, ['startAssets'], { type: 'area', rows: 3, label: '지금 가진 돈', ph: '예금, CMA, ISA, 연금저축, IRP, 주식… 연초에 가진 것을 적어요.' }))));

    // 버킷리스트
    const bucket = el('ul', { class: 'bucket' });
    const drawBucket = () => {
      d.bucket = d.bucket || [];
      bucket.replaceChildren(...d.bucket.map(b => el('li', {},
        el('input', { type: 'checkbox', class: 'tick', 'aria-label': '이룸', checked: !!b.done, onchange: e => { b.done = e.target.checked; save(d); } }),
        input(b, ['text'], { label: '버킷리스트', ph: '올해 해 보고 싶은 돈 관련 일', owner: d }),
        el('button', { type: 'button', class: 'link danger', text: '삭제', onclick: () => { d.bucket = d.bucket.filter(x => x !== b); save(d); drawBucket(); } }))));
    };
    drawBucket();
    out.push(sect('BUCKET LIST', '올해의 버킷리스트', bucket,
      el('button', { type: 'button', class: 'link add', text: '+ 추가', onclick: () => { d.bucket = d.bucket || []; d.bucket.push({ text: '', done: false }); save(d); drawBucket(); const i = bucket.querySelectorAll('li:last-child input'); if (i[1]) i[1].focus(); } })));

    // 목표와 보상
    out.push(sect('GOALS', '올해의 목표와 보상',
      hint('목표를 이루면 체크하세요. 몇 개를 이뤘는지에 따라 정해 둔 상이나 벌칙이 표시돼요.'),
      GOALS.map(([k, tag, q]) => el('div', { class: 'mrow goal' }, el('span', { class: 'mlabel', text: tag }),
        el('span', { class: 'goal-line' },
          el('input', { type: 'checkbox', class: 'tick', 'aria-label': `${tag} 목표 이룸`, checked: !!(d.goalsDone || {})[k], onchange: e => { setP(d, ['goalsDone', k], e.target.checked); save(d); recalc(); } }),
          input(d, ['goals', k], { label: `${tag} 목표`, ph: q.replace('이번에', '올해') })))),
      el('div', { class: 'reward' },
        el('div', {}, el('h4', { text: '보상 REWARD' }), [5, 4, 3].map(n => rwRow(d, 'reward', n))),
        el('div', {}, el('h4', { text: '벌칙 PENALTY' }), [2, 1, 0].map(n => rwRow(d, 'penalty', n)))),
      el('p', { class: 'msum' }, live(() => { const c = Object.values(d.goalsDone || {}).filter(Boolean).length; return `지금까지 ${c}개 이룸`; }))));

    // 자산 변화 추이
    out.push(sect('TREND', '자산 변화 그래프', trend(y)));

    // 12달 배당·수익소비
    out.push(sect('DIVIDEND', '배당금과 수익소비 12달', yearTable(y)));

    // 리밸런싱
    out.push(sect('REBALANCE', '리밸런싱 (1년에 한 번)',
      hint('시간이 지나면 처음 정한 투자 비율이 달라져요. 많이 오른 것은 조금 팔고 덜 오른 것은 더 사서 목표 비율로 되돌려요. 생일처럼 잊지 않을 날로 정해 두세요.'),
      row('리밸런싱 하는 날', input(d, ['rebalanceDate'], { type: 'date', label: '리밸런싱 하는 날' })),
      accounts().map(a => rebalanceCard(d, a))));

    out.push(sect('YEAR END', '한 해 정리',
      row('1년 동안 달라진 것, 내년 목표', input(d, ['yearReview'], { type: 'area', rows: 4, label: '한 해 정리' }))));
    return out;
  }
  function rwRow(d, key, n) {
    const r = el('div', { class: 'rw' }, el('span', { class: 'rw-n', text: `${n}개 이룸` }), input(d, [key, String(n)], { label: `${n}개 이뤘을 때 ${key === 'reward' ? '보상' : '벌칙'}` }));
    M.calc.push(() => {
      const c = Object.values(d.goalsDone || {}).filter(Boolean).length;
      r.classList.toggle('hit', c === n || (key === 'reward' && n === 5 && c >= 5));
    });
    return r;
  }
  function trend(y) {
    const pts = [];
    for (let m = 1; m <= 12; m++) { const t = monthTotals(`${y}-${pad(m)}`); if (t && has(t.balance)) pts.push({ m, v: t.balance }); }
    if (!pts.length) return hint('매달 ‘이달의 자산 현황’을 적으면 1년 동안 자산이 어떻게 변했는지 여기에 선으로 그려져요.');
    const W = 640, H = 240, L = 56, R = 16, T = 16, B = 30;
    let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
    if (lo === hi) { lo = lo * 0.9; hi = hi * 1.1 || 1; }
    // 보기 좋은 눈금 간격(1·2·2.5·5 × 10^n)으로 3~5칸
    const raw = (hi - lo) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    if (lo < 0 && Math.min(...pts.map(p => p.v)) >= 0) lo = 0;
    const ticks = Math.round((hi - lo) / step);
    const x = m => L + (m - 1) * (W - L - R) / 11;
    const yy = v => T + (hi - v) * (H - T - B) / (hi - lo);
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'img', 'aria-label': `${y}년 자산 변화: ` + pts.map(p => `${p.m}월 ${short(p.v)}원`).join(', ') });
    for (let i = 0; i <= ticks; i++) {
      const v = lo + step * i;
      g.append(svg('line', { x1: L, x2: W - R, y1: yy(v), y2: yy(v), class: 'grid' }), svg('text', { x: L - 8, y: yy(v) + 4, 'text-anchor': 'end', class: 'axis' }, short(v)));
    }
    for (let m = 1; m <= 12; m++) g.append(svg('text', { x: x(m), y: H - 8, 'text-anchor': 'middle', class: 'axis' }, `${m}월`));
    g.append(svg('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.m)},${yy(p.v)}`).join(' '), class: 'line' }));
    const tip = el('div', { class: 'trend-tip', hidden: true });
    pts.forEach((p, i) => {
      const prevP = pts[i - 1];
      const label = `${p.m}월 ${won(p.v)}원` + (prevP ? ` (${signed(p.v - prevP.v)})` : '');
      const hit = svg('circle', { cx: x(p.m), cy: yy(p.v), r: 14, class: 'hit', tabindex: 0, 'aria-label': label });
      const show = () => { tip.textContent = label; tip.hidden = false; tip.style.left = (x(p.m) / W * 100) + '%'; tip.style.top = (yy(p.v) / H * 100) + '%'; };
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', () => { tip.hidden = true; }); hit.addEventListener('blur', () => { tip.hidden = true; });
      hit.addEventListener('click', show);
      g.append(svg('circle', { cx: x(p.m), cy: yy(p.v), r: 4.5, class: 'pt' }), hit);
    });
    const last = pts[pts.length - 1], first = pts[0];
    g.append(svg('text', { x: Math.min(x(last.m), W - R - 2), y: yy(last.v) - 12, 'text-anchor': last.m > 10 ? 'end' : 'middle', class: 'val' }, short(last.v)));
    const diff = last.v - first.v;
    return el('div', {},
      el('p', { class: 'trend-head' }, el('b', { text: `${won(last.v)}원` }), ` · ${first.m}월보다 ${signed(diff)}` + (first.v ? ` (${(diff / first.v * 100).toFixed(1)}%)` : '')),
      el('div', { class: 'trend-wrap' }, g, tip));
  }
  function yearTable(y) {
    const rows = [];
    let dsum = 0;
    for (let m = 1; m <= 12; m++) {
      const ym = `${y}-${pad(m)}`, d = Archive.moneyGet('month:' + ym), t = monthTotals(ym);
      if (t) dsum += t.dividend;
      rows.push(el('button', { type: 'button', class: 'yrow' + (ym === now() ? ' cur' : ''), onclick: () => { M.ym = ym; go('month'); } },
        el('span', { class: 'ym', text: pad(m) }),
        el('span', { class: 'yv', text: t && has(t.balance) ? short(t.balance) : '—' }),
        el('span', { class: 'yv', text: t && t.dividend ? won(t.dividend) : '—' }),
        el('span', { class: 'ys', text: d && d.spend || '' })));
    }
    return el('div', { class: 'ytable' },
      el('div', { class: 'yrow yhead' }, ['월', '자산', '이자·배당', '수익소비'].map(h => el('span', { text: h }))),
      rows,
      el('div', { class: 'yrow yfoot' }, el('span', { text: '합계' }), el('span', {}), el('span', { class: 'yv', text: won(dsum) }), el('span', {})));
  }
  function rebalanceCard(d, a) {
    const box = el('div', { class: 'trade-card' });
    const list = () => { d.rebalance = d.rebalance || {}; d.rebalance[a.id] = d.rebalance[a.id] || []; return d.rebalance[a.id]; };
    const draw = () => {
      const rows = list();
      fill(box, 
        el('div', { class: 'tc-head' }, el('b', { text: a.name }), live(() => { const t = rows.reduce((s, r) => s + num(r.target), 0); return rows.length ? `목표 합 ${t}%` : ''; })),
        rows.length ? el('div', { class: 'rebal' },
          el('div', { class: 'rrow thead' }, ['자산군', '목표 %', '현재 금액', '현재 %', '조정', ''].map(h => el('span', { text: h }))),
          rows.map(r => el('div', { class: 'rrow' },
            input(r, ['cls'], { label: '자산군', ph: '예: 미국 주식', owner: d }),
            input(r, ['target'], { type: 'int', min: 0, max: 100, label: '목표 비율', ph: '0', owner: d }),
            input(r, ['amount'], { type: 'won', label: '현재 금액', owner: d }),
            live(() => { const t = rows.reduce((s, x) => s + num(x.amount), 0); return t ? (num(r.amount) / t * 100).toFixed(1) + '%' : '—'; }),
            live(() => {
              const t = rows.reduce((s, x) => s + num(x.amount), 0);
              if (!t || !has(r.target)) return '—';
              const want = t * r.target / 100 - num(r.amount);
              if (Math.abs(want) < t * 0.005) return '그대로';
              return el('span', { class: want > 0 ? 'buy' : 'sell', text: (want > 0 ? short(want) + ' 더 사기' : short(-want) + ' 팔기') });
            }),
            el('button', { type: 'button', class: 'link danger', text: '삭제', onclick: () => { d.rebalance[a.id] = rows.filter(x => x !== r); save(d); draw(); } })))) : null,
        el('button', { type: 'button', class: 'link add', text: '+ 자산군 추가', onclick: () => { list().push({ cls: '', target: null, amount: null }); save(d); draw(); } }));
    };
    draw();
    return box;
  }

  // ───────── 화면: 노후 ─────────
  function renderRetire() {
    const p = profile();
    const thisYear = new Date().getFullYear();
    const age = () => (has(p.birthYear) && p.birthYear > 1900 ? thisYear - p.birthYear + 1 : null);
    const out = [];
    const road = el('div', { class: 'road' });
    const drawRoad = () => {
      const a = age(), marks = [];
      if (a) marks.push(['지금', a, 'now']);
      if (has(p.retireAge)) marks.push(['은퇴', p.retireAge, 'retire']);
      if (has(p.pensionAge)) marks.push(['연금', p.pensionAge, 'pension']);
      const pos = v => Math.max(0, Math.min(100, (v - 20) / 80 * 100));
      road.replaceChildren(
        el('div', { class: 'road-line' },
          [20, 30, 40, 50, 60, 70, 80, 90, 100].map(t => el('span', { class: 'tick-age', style: `left:${pos(t)}%`, text: t })),
          (() => { let lastPos = -99, lvl = 0; return marks.sort((a2, b2) => a2[1] - b2[1]).map(([l, v, c]) => {
            lvl = pos(v) - lastPos < 14 ? (lvl + 1) % 2 : 0; lastPos = pos(v);
            return el('span', { class: 'mark ' + c + (lvl ? ' up' : ''), style: `left:${pos(v)}%`, title: `${l} ${v}세` }, el('i'), el('em', { text: `${l} ${v}` }));
          }); })()),
        el('p', { class: 'msum', text: [a ? `지금 ${a}세` : '', a && has(p.retireAge) && p.retireAge > a ? `은퇴까지 ${p.retireAge - a}년` : '', a && has(p.pensionAge) && p.pensionAge > a ? `연금 받기까지 ${p.pensionAge - a}년` : ''].filter(Boolean).join(' · ') || '나이를 적으면 로드맵에 표시돼요.' }));
    };
    M.calc.push(drawRoad);
    drawRoad();
    out.push(sect('ROADMAP', '인생 로드맵',
      hint('지금 인생의 어디쯤에 와 있는지, 은퇴와 연금 받는 시점까지 얼마나 남았는지 봐요. 나이는 한국식(태어난 해 1세)이에요.'),
      el('div', { class: 'grid3' },
        row('태어난 해', input(p, ['birthYear'], { type: 'int', min: 1900, max: thisYear, label: '태어난 해', ph: '예: 1990' })),
        row('은퇴 예상 나이', input(p, ['retireAge'], { type: 'int', min: 20, max: 100, label: '은퇴 예상 나이', ph: '예: 60' })),
        row('연금 받는 나이', input(p, ['pensionAge'], { type: 'int', min: 20, max: 100, label: '연금 받는 나이', ph: '예: 65' }))),
      road));

    const layer = (n, name, sub, k, fields) => el('div', { class: 'layer l' + n },
      el('div', { class: 'layer-tag' }, el('b', { text: `${n}층 ${name}` }), el('span', { text: sub })),
      el('div', { class: 'layer-fields' }, fields));
    const rate = k => live(() => { const x = p.pension[k]; return has(x.goal) && x.goal > 0 ? Math.round(num(x.balance) / x.goal * 100) + '%' : '—'; });
    out.push(sect('PENSION', '나의 노후 자산',
      hint('연금 세 층이 지금 얼마나 쌓였는지 적어요. 국민연금 예상액은 국민연금공단 ‘내 곁에 국민연금’ 앱이나 홈페이지에서 확인할 수 있어요.'),
      el('div', { class: 'pyramid' },
        layer(3, '개인연금', '여유로운 노후', 'personal', [
          row('예상 월 수령액', input(p, ['pension', 'personal', 'monthly'], { type: 'won', label: '개인연금 예상 월 수령액' })),
          row('현재 잔고', input(p, ['pension', 'personal', 'balance'], { type: 'won', label: '개인연금 현재 잔고' })),
          row('목표 잔고', input(p, ['pension', 'personal', 'goal'], { type: 'won', label: '개인연금 목표 잔고' })),
          el('div', { class: 'mrow' }, el('span', { class: 'mlabel', text: '달성률' }), rate('personal'))]),
        layer(2, '퇴직연금', '안정감을 더하고', 'retirement', [
          row('예상 월 수령액', input(p, ['pension', 'retirement', 'monthly'], { type: 'won', label: '퇴직연금 예상 월 수령액' })),
          row('현재 잔고', input(p, ['pension', 'retirement', 'balance'], { type: 'won', label: '퇴직연금 현재 잔고' })),
          row('목표 잔고', input(p, ['pension', 'retirement', 'goal'], { type: 'won', label: '퇴직연금 목표 잔고' })),
          el('div', { class: 'mrow' }, el('span', { class: 'mlabel', text: '달성률' }), rate('retirement'))]),
        layer(1, '국민연금', '기본 생활비', 'national', [
          row('예상 월 수령액', input(p, ['pension', 'national', 'monthly'], { type: 'won', label: '국민연금 예상 월 수령액' })),
          row('가입 기간', input(p, ['pension', 'national', 'years'], { label: '국민연금 가입 기간', ph: '예: 12년 3개월' })),
          row('받기 시작', input(p, ['pension', 'national', 'start'], { label: '국민연금 개시', ph: '예: 2055년 5월' }))])),
      el('div', { class: 'mrow total' }, el('span', { class: 'mlabel', text: '예상 월 수령액 합계' }),
        live(() => { const t = ['personal', 'retirement', 'national'].reduce((s, k) => s + num(p.pension[k].monthly), 0); return t ? won(t) + '원' : '—'; }))));
    return out;
  }

  // ───────── 화면: 계좌·날짜 ─────────
  function renderSetup() {
    const p = profile();
    const accList = el('ul', { class: 'acc-list' });
    const drawAcc = () => {
      accList.replaceChildren(...p.accounts.map((a, i) => el('li', {},
        input(a, ['name'], { label: '계좌 이름', ph: '계좌 이름', owner: p }),
        el('button', { type: 'button', class: 'link', 'aria-label': '위로', text: '↑', disabled: i === 0 ? true : null, onclick: () => { p.accounts.splice(i - 1, 0, p.accounts.splice(i, 1)[0]); save(p); drawAcc(); } }),
        el('button', { type: 'button', class: 'link danger', text: '삭제', onclick: () => {
          if (!confirm(`‘${a.name || '이름 없음'}’ 계좌를 목록에서 뺄까요? 이미 적은 기록은 지워지지 않고 백업에도 남아요.`)) return;
          p.accounts = p.accounts.filter(x => x !== a); save(p); drawAcc();
        } }))));
    };
    drawAcc();
    const dayList = el('ul', { class: 'day-list' });
    const drawDays = () => {
      p.moneyDays = p.moneyDays || [];
      dayList.replaceChildren(...p.moneyDays.map(x => el('li', {},
        el('select', { 'aria-label': '매달 며칠', onchange: e => { x.day = Number(e.target.value); save(p); } },
          Array.from({ length: 31 }, (_, i) => el('option', { value: i + 1, text: `매달 ${i + 1}일`, selected: x.day === i + 1 ? true : null }))),
        input(x, ['label'], { label: '이름', ph: '예: 월급날', owner: p }),
        el('button', { type: 'button', class: 'link danger', text: '삭제', onclick: () => { p.moneyDays = p.moneyDays.filter(y => y !== x); save(p); drawDays(); } }))));
    };
    drawDays();
    return [
      sect('ACCOUNTS', '내 계좌',
        hint('ISA, 연금저축, IRP처럼 돈이 있는 계좌를 적어요. 은행·증권사와 연결하지 않고 이름만 적는 방식이에요.'),
        accList,
        el('button', { type: 'button', class: 'link add', text: '+ 계좌 추가', onclick: () => { p.accounts.push({ id: 'a' + Date.now().toString(36), name: '' }); save(p); drawAcc(); const i = accList.querySelectorAll('li:last-child input'); if (i[0]) i[0].focus(); } })),
      sect('MONEY DAYS', '돈 관련 날',
        hint('월급날, 배당 들어오는 날, 적금 넣는 날처럼 매달 돌아오는 날이에요. 달력에 ₩ 표시가 붙어요. 31일로 정하면 짧은 달에는 마지막 날에 표시돼요.'),
        dayList,
        el('button', { type: 'button', class: 'link add', text: '+ 날짜 추가', onclick: () => { p.moneyDays = p.moneyDays || []; p.moneyDays.push({ day: 25, label: '' }); save(p); drawDays(); const i = dayList.querySelectorAll('li:last-child input'); if (i[0]) i[0].focus(); } }))
    ];
  }

  // ───────── 틀 ─────────
  function go(sub) { M.sub = sub; render(); const t = $('#tab-money'); if (t) t.scrollIntoView({ block: 'start' }); }
  function render() {
    const body = $('#mBody');
    if (!body || !window.Archive) return;
    if (document.activeElement && body.contains(document.activeElement) && !document.getElementById('tab-money').hidden && M.pending.size) {
      // 입력 중에는 다시 그리지 않음 (커서가 튀지 않도록)
      return;
    }
    M.calc = [];
    document.querySelectorAll('[data-msub]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.msub === M.sub)));
    const nav = $('#mNav');
    nav.hidden = M.sub === 'retire' || M.sub === 'setup';
    $('#mTitle').textContent = M.sub === 'year' ? `${M.ym.slice(0, 4)}년` : ymLabel(M.ym);
    const parts = M.sub === 'year' ? renderYear() : M.sub === 'retire' ? renderRetire() : M.sub === 'setup' ? renderSetup() : renderMonth();
    body.replaceChildren(...parts);
    recalc();
  }
  function move(dir) {
    const [y, m] = M.ym.split('-').map(Number);
    const d = M.sub === 'year' ? new Date(y + dir, m - 1, 1) : new Date(y, m - 1 + dir, 1);
    M.ym = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    render();
  }
  function init() {
    document.querySelectorAll('[data-msub]').forEach(b => b.addEventListener('click', () => go(b.dataset.msub)));
    $('#mPrev').addEventListener('click', () => move(-1));
    $('#mNext').addEventListener('click', () => move(1));
    $('#mNow').addEventListener('click', () => { M.ym = now(); render(); });
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }

  // Markdown 내보내기용 요약
  function markdown() {
    const all = Archive.moneyAll();
    if (!all.length) return [];
    const p = Archive.moneyGet('profile');
    const name = id => ((p && p.accounts) || DEFAULT_ACCOUNTS.map(([i, n]) => ({ id: i, name: n }))).find(a => a.id === id)?.name || id;
    const out = ['', '# 돈 기록', ''];
    const years = all.filter(d => d.kind === 'year').sort((a, b) => b.id.localeCompare(a.id));
    const months = all.filter(d => d.kind === 'month').sort((a, b) => b.id.localeCompare(a.id));
    for (const y of years) {
      out.push(`## ${y.id.slice(5)}년`, '');
      if (y.word) out.push(`- 올해의 단어: ${y.word}`);
      for (const [k, tag] of GOALS) if (y.goals && y.goals[k]) out.push(`- [${(y.goalsDone || {})[k] ? 'x' : ' '}] ${tag}: ${y.goals[k]}`);
      for (const b of y.bucket || []) if (b.text) out.push(`- [${b.done ? 'x' : ' '}] 버킷리스트: ${b.text}`);
      if (y.yearReview) out.push('', y.yearReview);
      out.push('');
    }
    for (const m of months) {
      const ym = m.id.slice(6);
      out.push(`## ${ymLabel(ym)}`, '');
      if (has(m.income) || has(m.expense)) out.push(`- 수입 ${won(num(m.income))}원 · 예상 지출 ${won(num(m.expense))}원 · 투자 가능 ${won(num(m.income) - num(m.expense))}원`);
      for (const t of m.trades || []) if (t.name || has(t.amount)) out.push(`- 투자 ${t.date} ${name(t.acc)} ${t.name || ''} ${t.qty || ''} ${has(t.amount) ? won(t.amount) + '원' : ''}`.replace(/\s+/g, ' ').trim());
      for (const [id, a] of Object.entries(m.assets || {})) if (has(a.balance) || num(a.dividend)) out.push(`- 자산 ${name(id)}: ${won(num(a.balance))}원` + (num(a.dividend) ? ` (이자·배당 ${won(a.dividend)}원)` : ''));
      const t = sumNow(m);
      if (has(t.balance)) out.push(`- **자산 합계 ${won(t.balance)}원**`);
      if (m.spend) out.push(`- 수익소비: ${m.spend}`);
      for (const [k, l] of [['journal', '투자 일지'], ['good', '칭찬할 점'], ['improve', '보완할 점']]) if (m.review && m.review[k]) out.push(`- ${l}: ${m.review[k]}`);
      out.push('');
    }
    return out;
  }

  window.Money = { init, render, markdown, parseWon, openMonth(ym) { M.ym = ym; M.sub = 'month'; }, flush, state: M };
})();
