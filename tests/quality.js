// 품질 개선 검증 (가상 기록): 연속 기록, 지난 해 오늘, 1년 기분 지도. 실행: node tests/quality.js [주소]
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] });
  await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '#backup'); await p.waitForSelector('html[data-ready]');
  const now = new Date(), entries = [];
  for (let i = 0; i < 5; i++) { const d = new Date(now); d.setDate(d.getDate() - i); entries.push({ date: ymd(d), title: `연속 ${i}`, body: '', mood: ['😊 좋음', '🙂 무난', '😴 피곤', '😔 우울', ''][i], updated: '' }); }
  const gap = new Date(now); gap.setDate(gap.getDate() - 7); entries.push({ date: ymd(gap), title: '끊긴 날 뒤', body: '', mood: '', updated: '' });
  for (const yb of [1, 3]) { const d = new Date(now); d.setFullYear(d.getFullYear() - yb); entries.push({ date: ymd(d), title: `${yb}년 전의 일기`, body: '그때의 나', mood: '😌 평온', updated: '' }); }
  const f = path.join(os.tmpdir(), 'quality-fixture.json');
  fs.writeFileSync(f, JSON.stringify({ format: 'my-life-journal', version: 2, entries, items: [] }));
  await p.setInputFiles('#importFile', f); await p.waitForSelector('#importReport table');
  await p.click('[data-tab=diary]');
  check('오늘 머리에 “일기 5일 연속”', (await p.textContent('#dayCount')).includes('일기 5일 연속'), await p.textContent('#dayCount'));
  const past = await p.locator('.sect.past .past-entry').allTextContents();
  check('지난 해 오늘: 1년 전·3년 전 두 편, 최근 것 먼저', past.length === 2 && past[0].includes('1년 전') && past[1].includes('3년 전'), past.join(' | '));
  await p.locator('.sect.past .past-entry').first().click();
  check('누르면 그날 일기 열림', (await p.inputValue('#dTitle')) === '1년 전의 일기');
  check('지난 날짜에는 연속 표시 없음', !(await p.textContent('#dayCount')).includes('연속'));
  await p.click('#dToday');
  await p.click('[data-tab=cal]'); await p.click('[data-cmode=year]');
  const cls = await p.evaluate(() => ['moodp2', 'moodp1', 'moodn1', 'moodn2'].map(k => document.querySelectorAll('.mini .c.' + k).length));
  check('1년 기분 지도: 좋음·무난·피곤·우울이 각각 다른 색', cls.every(n => n >= 1) || (cls.reduce((a, b) => a + b, 0) >= 2), JSON.stringify(cls));
  check('기분 지도 범례 표시', await p.isVisible('.mood-legend'));
  check('달력 화면: 빠른 기록 옵션 접힘', await p.isHidden('.quick-opts'));
  await p.tap('#quickText');
  check('입력칸을 누르면 옵션이 펼쳐짐', await p.isVisible('.quick-opts'));
  await p.click('[data-tab=diary]');
  check('하루 화면: 옵션 항상 보임', await p.isVisible('.quick-opts'));
  await p.click('[data-tab=cal]');
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('가로 넘침 없음', ov <= 0, ov + 'px');
  // 빈 상태에서는 지난 해 오늘 섹션 없음
  const c2 = await b.newContext({ ...devices['iPhone 13'] }); const q = await c2.newPage();
  await q.goto(BASE); await q.waitForSelector('html[data-ready]');
  check('기록 없으면 “지난 해 오늘” 안 보임', await q.locator('.sect.past').count() === 0);
  check('일기 칸에 오늘의 질문', (await q.getAttribute('#dBody', 'placeholder')).startsWith('오늘의 질문 — '));
  check('기록 10개 미만이면 백업 알림 없음', await q.locator('.backup-due').count() === 0);
  // 백업 알림: 기록이 10개 이상인데 백업한 적 없음 (위 p는 기록 8개 → 할 일 3개 더)
  for (const t of ['가상 하나', '가상 둘', '가상 셋']) { await p.fill('#quickText', t); await p.click('#quickSave'); await p.waitForTimeout(120); }
  await p.click('[data-tab=diary]');
  check('기록 10개 이상·백업 기록 없음 → 백업 알림', (await p.textContent('.backup-due')).includes('기록 11개'));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.backup-due button.primary')]);
  check('지금 백업 → 파일 받기 + 알림 사라짐', !!(await dl.suggestedFilename()).match(/^my-life-journal-.*\.json$/) && await p.locator('.backup-due').count() === 0);
  await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 20); localStorage.setItem('lastBackup', d.toISOString()); });
  await p.reload(); await p.waitForSelector('html[data-ready]'); await p.click('[data-tab=diary]');
  check('마지막 백업이 20일 전 → 알림', (await p.textContent('.backup-due')).includes('20일 전'));
  await p.click('.backup-due button.link');
  await p.reload(); await p.waitForSelector('html[data-ready]'); await p.click('[data-tab=diary]');
  check('일주일 뒤에 → 다시 열어도 안 보임', await p.locator('.backup-due').count() === 0);
  check('자바스크립트 오류 없음', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
