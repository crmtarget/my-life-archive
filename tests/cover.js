// 표지·오늘 페이지 머리 검증. 실행: node tests/cover.js [주소]
const { chromium, devices } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
const OUT = process.env.OUT || __dirname;
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || !d ? '' : '  → ' + d)); };
const coverOn = p => p.evaluate(() => document.documentElement.classList.contains('show-cover'));

(async () => {
  const browser = await chromium.launch();
  // 처음 온 사람은 표지 없이 시작(tests/firstvisit.js). 여기서는 전날 표지를 본 적 있는 사람으로 시작
  const returning = async o => { const c = await browser.newContext(o); await c.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('coverDate', '2000-01-01'); } }); return c; };
  const ctx = await returning({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE); await p.waitForSelector('html[data-ready]');
  check('하루 첫 실행 때 표지가 보임', await coverOn(p) && await p.locator('#coverOpen').isVisible());
  check('표지가 열려 있는 동안 뒤 화면은 조작 불가', await p.evaluate(() => document.getElementById('book').inert === true));
  const y = String(new Date().getFullYear());
  check('표지에 올해 연도', (await p.textContent('#coverYear')) === y);
  await p.screenshot({ path: OUT + '/cover-phone.png' });
  await p.click('#coverOpen');
  await p.waitForTimeout(900);
  check('표지를 누르면 펼쳐짐', !(await coverOn(p)) && await p.locator('#quickText').isVisible());
  check('오늘 페이지 머리: 날짜 숫자', (await p.textContent('#dayNum')) === String(new Date().getDate()));
  check('오늘 페이지 머리: 올해 몇 번째 날', /\d{4}년의 \d+번째 날 · \d+일 남음/.test(await p.textContent('#dayCount')));
  await p.fill('#quickText', '표지 넘기고 바로 기록'); await p.click('#quickSave'); await p.waitForTimeout(150);
  check('펼친 뒤 바로 기록 가능', await p.locator('#itemList .item', { hasText: '표지 넘기고' }).count() === 1);
  await p.screenshot({ path: OUT + '/planner-phone.png' });
  await p.click('[data-tab=diary]'); await p.screenshot({ path: OUT + '/planner-diary.png' });
  await p.reload(); await p.waitForSelector('html[data-ready]');
  check('같은 날 다시 열면 표지 생략', !(await coverOn(p)));
  await p.click('#coverShow');
  check('‘표지 보기’로 다시 표지 열기', await coverOn(p));
  await p.keyboard.press('Escape'); await p.waitForTimeout(900);
  check('Esc로 표지 넘기기', !(await coverOn(p)));
  await p.evaluate(() => localStorage.setItem('coverDate', '2000-01-01'));
  await p.reload(); await p.waitForSelector('html[data-ready]');
  check('다음 날(날짜 바뀜)에는 다시 표지', await coverOn(p));
  await p.click('#coverOpen'); await p.waitForTimeout(900);
  await p.click('[data-tab=backup]');
  await p.uncheck('#coverPref');
  await p.evaluate(() => localStorage.setItem('coverDate', '2000-01-01'));
  await p.reload(); await p.waitForSelector('html[data-ready]');
  check('설정에서 끄면 표지 없이 바로 열림', !(await coverOn(p)));
  check('기록은 그대로 유지', await p.locator('#itemList .item', { hasText: '표지 넘기고' }).count() === 1);

  const rm = await returning({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  const r = await rm.newPage(); await r.goto(BASE); await r.waitForSelector('html[data-ready]');
  await r.screenshot({ path: OUT + '/cover-desktop.png' });
  await r.click('#coverOpen');
  check('모션 줄이기: 애니메이션 없이 즉시 펼침', !(await coverOn(r)));
  await r.screenshot({ path: OUT + '/planner-desktop.png' });

  const small = await returning({ ...devices['iPhone SE'] });
  const s = await small.newPage(); await s.goto(BASE); await s.waitForSelector('html[data-ready]');
  const box = await s.locator('#coverOpen').boundingBox();
  check('작은 휴대폰에서 표지가 화면 안에 들어감', box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 + 12 && box.y + box.height <= 568);
  await s.click('#coverOpen'); await s.waitForTimeout(900);
  for (const tab of ['log', 'diary', 'cal', 'archive', 'backup']) {
    await s.click(`[data-tab=${tab}]`);
    const sw = await s.evaluate(() => document.documentElement.scrollWidth);
    check(`작은 휴대폰 가로 넘침 없음 (${tab})`, sw <= 320, 'scrollWidth=' + sw);
  }
  check('자바스크립트 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
