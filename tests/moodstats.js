// 기분 통계(이달·올해 분포, 요일별 평균) 검증 (가상 기록). 실행: node tests/moodstats.js [주소]
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] });
  await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '#cal'); await p.waitForSelector('html[data-ready]');
  check('기분 기록이 없으면 안내 문구', (await p.textContent('.mood-stats')).includes('기분을 고르면'));

  // 2025년 3월: 월요일은 우울, 토요일은 좋음, 수요일 두 번 무난, 기분 없는 일기 하나
  const e = (d, mood) => ({ date: `2025-03-${String(d).padStart(2, '0')}`, title: `가상 ${d}일`, body: '', mood, updated: '' });
  const entries = [...[3, 10, 17, 24, 31].map(d => e(d, '😔 우울')), ...[1, 8, 15, 22, 29].map(d => e(d, '😊 좋음')), e(5, '🙂 무난'), e(12, '🙂 무난'), e(20, ''),
    { date: '2025-07-04', title: '가상 여름', body: '', mood: '😴 피곤', updated: '' }];
  const f = path.join(os.tmpdir(), 'moodstats-fixture.json');
  fs.writeFileSync(f, JSON.stringify({ format: 'my-life-journal', version: 2, entries, items: [] }));
  await p.click('[data-tab=backup]'); await p.setInputFiles('#importFile', f); await p.waitForSelector('#importReport table');
  await p.click('[data-tab=cal]'); await p.click('[data-cmode=year]');
  for (let i = 0; i < 5 && !(await p.textContent('#cTitle')).startsWith('2025'); i++) await p.click('#cPrev');
  const yr = await p.textContent('.mood-stats');
  check('올해 기분: 일기 14편 중 기분 13일', yr.includes('2025년 기분') && yr.includes('일기 14편 중 기분 13일'), yr.slice(0, 80));
  await p.click('.mini h3 button >> text=3월');
  const ms = await p.textContent('.mood-stats');
  check('3월 기분 제목', ms.includes('3월 기분'));
  check('3월: 일기 13편 중 기분 12일 · 좋은 날 7일 · 지친 날 5일', ms.includes('일기 13편 중 기분 12일 · 좋은 날 7일 · 지친 날 5일'), ms.slice(0, 90));
  const bars = await p.locator('.mood-stats .mrow-bar').allTextContents();
  check('기분 막대 3개, 많은 순서 (우울·좋음 5일, 무난 2일)', bars.length === 3 && bars[2].includes('무난') && bars[2].includes('2일') && bars[0].includes('5일'), bars.join(' | '));
  check('비율 표시 (5/12 → 42%)', bars[0].includes('42%'), bars[0]);
  const cells = await p.locator('.wd-mood .wd-cell').evaluateAll(n => n.map(x => x.className));
  check('요일 칸 7개', cells.length === 7);
  check('토요일 진한 초록, 월요일 진한 빨강', cells[6].includes('moodp2') && cells[1].includes('moodn2'), cells.join(','));
  check('기록 없는 요일은 빈 칸', cells[0].includes('none'));
  check('한 줄 요약: 토요일 가장 좋고 월요일 가장 지침', (await p.textContent('.mood-note')).includes('토요일에 기분이 가장 좋고, 월요일에'));
  await p.click('#cNext');
  check('기분 없는 달(4월)은 안내 문구', (await p.textContent('.mood-stats')).includes('기분을 고르면'));
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('가로 넘침 없음', ov <= 0, ov + 'px');
  await p.click('#cPrev'); await p.locator('.mood-stats').scrollIntoViewIfNeeded();
  await p.screenshot({ path: path.join(__dirname, '..', 'screenshots', 'quality-mood-stats.png'), fullPage: true });
  check('자바스크립트 오류 없음', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
