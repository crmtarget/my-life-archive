// 돈 기록 검증 (가상 데이터). 실행: node tests/money.js [주소]
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
const pad = n => String(n).padStart(2, '0');
const d0 = new Date(), YM = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}`, TODAY = `${YM}-${pad(d0.getDate())}`;
const pm = new Date(d0.getFullYear(), d0.getMonth() - 1, 1), PREV = `${pm.getFullYear()}-${pad(pm.getMonth() + 1)}`;

(async () => {
  const browser = await chromium.launch();
  const _newContext = browser.newContext.bind(browser);
  browser.newContext = async o => { const c = await _newContext(o); await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); }); return c; };
  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  const external = []; p.on('request', r => { const u = new URL(r.url()); if (u.origin !== new URL(BASE).origin) external.push(r.url()); });

  // 1) 예전(버전 1) 저장소에 있던 기록이 업그레이드 후에도 그대로인지
  await p.goto(BASE + 'icon.svg');
  await p.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('my-life-journal', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('entries', { keyPath: 'date' }); r.result.createObjectStore('items', { keyPath: 'id' }).createIndex('date', 'date'); };
    r.onsuccess = () => { const t = r.result.transaction(['entries', 'items'], 'readwrite');
      t.objectStore('entries').put({ date: '2025-01-02', title: '옛 일기', body: '업그레이드 전', mood: '', updated: '' });
      t.objectStore('items').put({ id: 'old1', kind: 'task', text: '옛 할 일', date: '2025-01-02', time: '', done: false, created: '', revision: 1 });
      t.oncomplete = () => { r.result.close(); res(); }; };
    r.onerror = () => rej(r.error);
  }));
  await p.goto(BASE + '#money'); await p.waitForSelector('html[data-ready]');
  const kept = await p.evaluate(() => ({ e: Archive.entryOn('2025-01-02'), i: Archive.itemsOn('2025-01-02').length }));
  check('버전 1 저장소 → 업그레이드 후 기존 일기·할 일 유지', kept.e && kept.e.title === '옛 일기' && kept.i === 1);
  check('돈 탭이 열림', await p.locator('#tab-money').isVisible());

  // 2) 금액 읽기
  const parsed = await p.evaluate(() => ['250만', '1.5억', '3,600,000', '3만 5천', '12000원', 'abc', ''].map(Money.parseWon));
  check('금액 입력: 250만·1.5억·쉼표·3만 5천·원', JSON.stringify(parsed) === JSON.stringify([2500000, 150000000, 3600000, 35000, 12000, null, null]), JSON.stringify(parsed));

  // 3) 계좌·날짜 설정
  await p.click('[data-msub=setup]');
  check('기본 계좌 5개', await p.locator('.acc-list li').count() === 5);
  await p.click('text=+ 날짜 추가');
  await p.locator('.day-list li').last().locator('select').selectOption(String(d0.getDate()));
  await p.locator('.day-list li').last().locator('input').fill('월급날');
  await p.waitForTimeout(700);

  // 4) 이달: 투자금 계산
  await p.click('[data-msub=month]');
  check('이달 화면에 돈 날짜 표시', (await p.textContent('.mdays')).includes('월급날'));
  await p.fill('[aria-label="이번 달 총수입"]', '360만');
  await p.fill('[aria-label="이번 달 예상 지출"]', '2,300,000');
  check('투자 가능 금액 = 수입 − 지출', (await p.locator('.msect').nth(1).locator('.mrow.total .calc').textContent()) === '1,300,000원');

  // 계좌별 투자 기록
  const isa = p.locator('.trade-card').filter({ hasText: 'ISA' }).first();
  await isa.locator('text=+ 기록 추가').click();
  await isa.locator('[aria-label="종목"]').fill('S&P500 ETF');
  await isa.locator('[aria-label="금액"]').fill('60만');
  check('투자 합계와 계획 대비 비율', (await p.locator('.msect').nth(3).locator('.msum').textContent()).includes('600,000원 · 계획의 46%'));

  // 자산 현황
  await p.fill('[aria-label="ISA 잔고"]', '2000만');
  await p.fill('[aria-label="연금저축 잔고"]', '1000만');
  await p.fill('[aria-label="ISA 이자·배당"]', '62000');
  const foot = await p.locator('.lfoot .calc').allTextContents();
  check('자산 합계·배당 합계', foot[0] === '30,000,000원' && foot[1] === '62,000원', foot.join(' / '));
  await p.fill('[aria-label="투자 일지"]', '원칙대로 적립');
  await p.waitForTimeout(800);
  check('저장됨 표시', (await p.textContent('#mStatus')) === '저장됨');

  // 지난달 값 넣고 비교
  await p.evaluate(async prev => { await Archive.moneyPut({ id: 'month:' + prev, kind: 'month', income: null, expense: null, goals: {}, trades: [], assets: { isa: { balance: 18000000, dividend: 0 }, pension1: { balance: 9000000 } }, spend: '', review: {} }); }, PREV);

  // 5) 새로고침 후 유지
  await p.reload(); await p.waitForSelector('html[data-ready]');
  check('새로고침 후 금액 유지', await p.inputValue('[aria-label="이번 달 총수입"]') === '3,600,000' && await p.inputValue('[aria-label="ISA 잔고"]') === '20,000,000');
  check('투자 기록 유지', await p.inputValue('.trade-card [aria-label="종목"]') === 'S&P500 ETF');
  check('지난달 대비 변화', (await p.locator('.msect').nth(4).locator('.msum').textContent()).includes('+3,000,000원 (11.1%)'));
  check('지난달 잔고가 흐린 안내로 보임', await p.getAttribute('[aria-label="ISA 잔고"]', 'placeholder') === '18,000,000');

  // 6) 달력·하루 페이지 연결
  await p.click('[data-tab=cal]');
  check('달력에 ₩ 월급날 표시', await p.locator('.day.today .money-tag').textContent().then(t => t.includes('월급날')));
  await p.click('[data-tab=diary]');
  const banner = p.locator('.money-day');
  check('하루 페이지에 “오늘은 월급날”', (await banner.textContent()).includes('오늘은 월급날'));
  await banner.click();
  check('배너 누르면 돈 탭 이달 화면', await p.locator('#tab-money').isVisible() && (await p.textContent('#mTitle')).includes(String(d0.getMonth() + 1) + '월'));

  // 7) 올해: 목표와 보상, 그래프
  await p.click('[data-msub=year]');
  await p.fill('[aria-label="올해의 단어"]', '꾸준함');
  for (const t of ['재정', '문화', '취미']) await p.check(`[aria-label="${t} 목표 이룸"]`);
  await p.fill('[aria-label="3개 이뤘을 때 보상"]', '운동화');
  check('3개 이루면 해당 보상 강조', (await p.locator('.rw.hit').count()) === 1 && (await p.locator('.rw.hit input').inputValue()) === '운동화');
  check('자산 그래프 점 2개 (지난달·이번 달)', PREV.slice(0, 4) === YM.slice(0, 4) ? await p.locator('.trend .pt').count() === 2 : await p.locator('.trend .pt').count() === 1);
  // 리밸런싱
  const rb = p.locator('.msect').filter({ hasText: '리밸런싱' }).locator('.trade-card').first();
  for (const [c, t, a] of [['주식', '60', '1400만'], ['채권', '40', '600만']]) {
    await rb.locator('text=+ 자산군 추가').click();
    const r = rb.locator('.rrow:not(.thead)').last();
    await r.locator('[aria-label="자산군"]').fill(c); await r.locator('[aria-label="목표 비율"]').fill(t); await r.locator('[aria-label="현재 금액"]').fill(a);
  }
  const adj = await rb.locator('.rrow:not(.thead)').allTextContents();
  check('리밸런싱: 현재 비율과 조정 금액', adj[0].includes('70.0%') && adj[0].includes('200만 팔기') && adj[1].includes('30.0%') && adj[1].includes('200만 더 사기'), adj.join(' | '));

  // 8) 노후
  await p.click('[data-msub=retire]');
  await p.fill('[aria-label="태어난 해"]', String(d0.getFullYear() - 35));
  await p.fill('[aria-label="은퇴 예상 나이"]', '60');
  await p.fill('[aria-label="개인연금 현재 잔고"]', '1800만');
  await p.fill('[aria-label="개인연금 목표 잔고"]', '1억');
  await p.fill('[aria-label="국민연금 예상 월 수령액"]', '110만');
  await p.fill('[aria-label="개인연금 예상 월 수령액"]', '50만');
  check('로드맵: 지금 36세 · 은퇴까지 24년', (await p.textContent('.road .msum')).includes('지금 36세 · 은퇴까지 24년'));
  check('개인연금 달성률 18%', (await p.locator('.layer.l3 .calc').textContent()) === '18%');
  check('예상 월 수령액 합계', (await p.locator('.msect').last().locator('.mrow.total .calc').textContent()) === '1,600,000원');
  await p.waitForTimeout(800);

  // 9) 작은 화면 넘침
  await p.setViewportSize({ width: 320, height: 640 });
  let worst = 0;
  for (const s of ['month', 'year', 'retire', 'setup']) { await p.click(`[data-msub=${s}]`); worst = Math.max(worst, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); }
  check('320px 화면에서 가로 넘침 없음 (4개 화면)', worst <= 0, worst + 'px');
  await p.setViewportSize({ width: 390, height: 844 });

  // 10) 백업
  await p.click('[data-tab=backup]');
  check('설정의 기록 개수에 돈 기록 표시', (await p.textContent('#counts')).includes('돈 기록'));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportJson')]);
  const file = path.join(os.tmpdir(), 'money-backup-test.json'); await dl.saveAs(file);
  const bk = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('백업 형식 유지 (format·version 2·entries·items)', bk.format === 'my-life-journal' && bk.version === 2 && Array.isArray(bk.entries) && Array.isArray(bk.items));
  check('백업에 돈 기록 포함 (설정·올해·이달)', ['profile', 'year:' + YM.slice(0, 4), 'month:' + YM].every(id => bk.money.some(m => m.id === id)));
  const md = await p.evaluate(() => Archive.buildMarkdown());
  check('Markdown에 돈 기록 요약', md.includes('# 돈 기록') && md.includes('자산 합계 30,000,000원') && md.includes('투자 일지: 원칙대로 적립'));

  // 11) 새 기기에서 복원
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const q = await c2.newPage(); q.on('pageerror', e => errors.push(e.message));
  await q.goto(BASE + '#backup'); await q.waitForSelector('html[data-ready]');
  await q.setInputFiles('#importFile', file); await q.waitForSelector('#importReport table');
  const rep = await q.locator('#importReport tr', { hasText: '돈 기록' }).allTextContents();
  check('복원 결과표에 돈 기록 줄', rep.length === 1 && /돈 기록\s*\d+/.test(rep[0]), rep[0]);
  await q.click('[data-tab=money]');
  check('복원 후 금액 그대로', await q.inputValue('[aria-label="ISA 잔고"]') === '20,000,000');
  check('복원 후 일기도 그대로', await q.evaluate(() => Archive.entryOn('2025-01-02')?.title) === '옛 일기');
  // 같은 파일 다시 → 중복 없음
  await q.click('[data-tab=backup]');
  await q.setInputFiles('#importFile', file); await q.waitForTimeout(400);
  check('같은 백업 다시 가져오면 새로 추가 0', (await q.textContent('#importReport')).includes('새로 추가할 기록이 없었어요') || (await q.locator('#importReport tr', { hasText: '돈 기록' }).locator('td').nth(1).textContent()) === '0');
  // 내용이 다르면 현재 유지
  await q.evaluate(async ym => { const d = Archive.moneyGet('month:' + ym); d.income = 9999; await Archive.moneyPut(d); }, YM);
  await q.setInputFiles('#importFile', file); await q.waitForTimeout(400);
  const conf = await q.locator('#importReport tr', { hasText: '돈 기록' }).locator('td').allTextContents();
  check('충돌 시 현재 기록 유지', Number(conf[3]) >= 1 && await q.evaluate(ym => Archive.moneyGet('month:' + ym).income, YM) === 9999, conf.join(','));
  // 돈 기록 없는 예전 백업도 그대로 읽힘
  const old = { format: 'my-life-journal', version: 2, entries: [{ date: '2024-05-05', title: '어린이날', body: '', mood: '', updated: '' }], items: [] };
  const oldFile = path.join(os.tmpdir(), 'old-backup-test.json'); fs.writeFileSync(oldFile, JSON.stringify(old));
  await q.setInputFiles('#importFile', oldFile); await q.waitForTimeout(400);
  check('돈 기록 없는 예전 백업도 복원', await q.evaluate(() => Archive.entryOn('2024-05-05')?.title) === '어린이날');
  const bad = { format: 'my-life-journal', version: 2, entries: [], items: [], money: [{ id: 'hack', kind: 'month' }, { id: 'month:2020-01', kind: 'year' }, null] };
  fs.writeFileSync(oldFile, JSON.stringify(bad));
  await q.setInputFiles('#importFile', oldFile); await q.waitForTimeout(400);
  check('잘못된 돈 기록은 건너뜀', (await q.locator('#importReport tr', { hasText: '돈 기록' }).locator('td').nth(4).textContent()) === '3');
  await q.click('[data-tab=money]'); await q.click('[data-msub=year]');
  await q.screenshot({ path: process.env.SHOT || path.join(os.tmpdir(), 'money.png'), fullPage: true });

  check('외부 서버로 나간 요청 없음', external.length === 0, external.join(', '));
  check('자바스크립트 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
