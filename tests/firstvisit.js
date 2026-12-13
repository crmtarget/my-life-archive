// 처음 온 사람(표지 기록 없음)이 설명 없이 한 줄을 저장하는 흐름. 실행: node tests/firstvisit.js [주소]
const { chromium, devices } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
(async () => {
  const b = await chromium.launch();
  for (const dev of ['iPhone 13', 'iPhone SE', 'Pixel 7']) {
    console.log(`  [${dev}]`);
    const c = await b.newContext({ ...devices[dev] });
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const t0 = Date.now();
    await p.goto(BASE); await p.waitForSelector('html[data-ready]');
    check('처음 열면 표지 없이 바로 기록 화면', !(await p.evaluate(() => document.documentElement.classList.contains('show-cover'))));
    check('처음 온 사람 안내 표시', await p.isVisible('#welcome'));
    const box = await p.locator('#quickText').boundingBox(), btn = await p.locator('#quickSave').boundingBox();
    const vh = p.viewportSize().height;
    check('입력칸과 저장 버튼이 첫 화면 위쪽 절반 안에', box.y + box.height < vh / 2 && btn.y + btn.height < vh / 2, `입력칸 ${Math.round(box.y)}px, 저장 ${Math.round(btn.y)}px / 화면 ${vh}px`);
    const first = await p.evaluate(() => { const r = document.querySelector('#quickText').getBoundingClientRect(); return [...document.querySelectorAll('button, input, textarea, a')].filter(e => { const q = e.getBoundingClientRect(); return q.height && q.bottom <= r.top && q.bottom > 0 && !e.classList.contains('skip') && getComputedStyle(e).visibility !== 'hidden'; }).length; });
    check('입력칸보다 위에 있는 버튼은 2개 이하 (표지·모모)', first <= 2, first + '개');
    await p.tap('#quickText'); await p.keyboard.type('우유 사기');
    await p.tap('#quickSave');
    await p.waitForFunction(() => Archive.itemsOn(new Date().toISOString().slice(0, 10)).length + Archive.counts().task > 0);
    const ms = Date.now() - t0;
    check('열고 → 적고 → 저장까지 (자동 조작 기준)', ms < 10000, ms + 'ms');
    check('저장한 한 줄이 오늘 페이지에 바로 보임', await p.locator('#dItems', { hasText: '우유 사기' }).isVisible());
    check('저장하면 안내가 사라짐', await p.isHidden('#welcome'));
    await p.reload(); await p.waitForSelector('html[data-ready]');
    check('새로고침 후 기록 유지·안내 다시 안 뜸', await p.locator('#dItems', { hasText: '우유 사기' }).isVisible() && await p.isHidden('#welcome'));
    await p.evaluate(() => localStorage.setItem('coverDate', '2000-01-01'));
    await p.reload(); await p.waitForSelector('html[data-ready]');
    check('다음 날부터는 표지가 나옴', await p.evaluate(() => document.documentElement.classList.contains('show-cover')));
    check('자바스크립트 오류 없음', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  // 안내 닫기
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  await p.goto(BASE); await p.waitForSelector('html[data-ready]');
  await p.tap('#welcomeClose');
  await p.reload(); await p.waitForSelector('html[data-ready]');
  check('닫기 누르면 다시 안 뜸', await p.isHidden('#welcome'));
  await p.screenshot({ path: process.env.SHOT || require('path').join(require('os').tmpdir(), 'firstvisit.png') });
  await b.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
