// 10년치 가상 일기(3,650편)로 오래 쓰는 경우 검증. 실행: node tests/longterm.js [주소]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
(async () => {
  const b = await chromium.launch(); const c = await b.newContext();
  await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '#backup'); await p.waitForSelector('html[data-ready]');
  const pad = n => String(n).padStart(2, '0'), entries = [], start = new Date(2036, 11, 31);
  for (let i = 0; i < 3650; i++) { const x = new Date(start); x.setDate(start.getDate() - i); const s = `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; entries.push({ date: s, title: '가상 일기 ' + s, body: '테스트 본문입니다. '.repeat(20), mood: '', updated: '' }); }
  const file = path.join(os.tmpdir(), 'ten-years-test.json');
  fs.writeFileSync(file, JSON.stringify({ format: 'my-life-journal', version: 2, entries, items: [] }));
  await p.setInputFiles('#importFile', file); await p.waitForSelector('#importReport table', { timeout: 60000 });
  check('10년치 일기 3,650편 복원', await p.evaluate(() => Archive.counts().entries) === 3650);
  await p.click('[data-tab=archive]');
  check('일기장은 처음에 200편만 그림', await p.locator('#aList .entry').count() === 200);
  for (let i = 0; i < 30 && await p.isVisible('#aMore'); i++) await p.click('#aMore');
  check('더 보기로 가장 오래된 일기까지 열림', await p.locator('#aList .entry').count() === 3650 && (await p.locator('#aList .entry').last().textContent()).includes(entries[entries.length - 1].date));
  await p.fill('#aText', '2029-03-15');
  check('오래된 날짜도 검색으로 찾음', await p.locator('#aList .entry').count() === 1);
  await p.click('[data-tab=cal]'); await p.click('[data-cmode=year]');
  for (let i = 0; i < 10; i++) await p.click('#cNext');
  check('달력에서 2036년까지 넘겨 봄', (await p.textContent('#cTitle')).startsWith('2036년 · 일기 366편'));
  await p.click('[data-tab=diary]'); await p.fill('#dDate', '2036-12-31'); await p.dispatchEvent('#dDate', 'change');
  check('2036년 하루 페이지 열림', (await p.inputValue('#dTitle')) === '가상 일기 2036-12-31');
  check('자바스크립트 오류 없음', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
