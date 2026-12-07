// 가상 기록으로 핵심 흐름을 검증하는 스크립트. 실행: node tests/e2e.js [주소]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.argv[2] || 'http://127.0.0.1:8080/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail ? '  → ' + detail : '')); }
}
const pad = n => String(n).padStart(2, '0');
const d = new Date();
const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const back = n => { const x = new Date(); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };

async function quick(page, kind, text, opts = {}) {
  await page.check(`input[name=kind][value=${kind}]`, { force: true });
  await page.fill('#quickText', text);
  if (opts.date) await page.fill('#quickDate', opts.date);
  if (opts.time) await page.fill('#quickTime', opts.time);
  await page.click('#quickSave');
  await page.waitForTimeout(150);
  await page.fill('#quickDate', TODAY);
}
const snapshot = async page => { await page.waitForSelector('html[data-ready]'); return page.evaluate(() => {
  const b = window.Archive.buildBackup();
  return { entries: b.entries.map(({ updated, ...r }) => r), items: b.items.map(({ revision, ...r }) => r), counts: window.Archive.counts() };
}); };

(async () => {
  const browser = await chromium.launch();
  // 기존 흐름 테스트에서는 표지를 이미 넘긴 상태로 시작 (표지는 tests/cover.js에서 따로 검증)
  const _newContext = browser.newContext.bind(browser);
  browser.newContext = async o => { const c = await _newContext(o); await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); }); return c; };

  // ── 1. 휴대폰: 할 일 저장 → 완료 → 같은 날짜 일기에서 확인 ──
  console.log('1) 휴대폰 흐름 (iPhone 13 에뮬레이션)');
  const phone = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const p = await phone.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(URL);
  await p.waitForSelector('html[data-ready]');
  const qBox = await p.locator('#quickText').boundingBox();
  check('입력창이 첫 화면 위쪽에 있음', qBox.y + qBox.height < 300, 'y=' + qBox.y);
  check('앱을 열면 오늘의 ‘하루’ 페이지', await p.locator('#tab-diary').isVisible() && (await p.inputValue('#dDate')) === TODAY);
  check('휴대폰 아래 탭 막대 표시', await p.locator('.tabs').isVisible());
  await p.screenshot({ path: path.join(OUT, 'phone-first.png') });

  await quick(p, 'task', '우유 사기');
  check('할 일 저장 후 목록에 표시', await p.locator('#itemList .item', { hasText: '우유 사기' }).count() === 1);
  check('저장한 할 일이 오늘 페이지에 바로 보임', await p.locator('#dItems .item', { hasText: '우유 사기' }).isVisible());
  await p.click('[data-tab=log]');
  await p.reload();
  check('새로고침 후에도 할 일 유지', await p.locator('#itemList .item', { hasText: '우유 사기' }).count() === 1);
  await p.locator('#itemList .item', { hasText: '우유 사기' }).locator('.tick').check();
  await p.waitForTimeout(150);
  check('완료 처리 시 모모 말풍선 표시', await p.locator('.bubble.show').count() === 1);
  await p.reload();
  check('완료 상태가 새로고침 후 유지', await p.locator('#itemList .item.done', { hasText: '우유 사기' }).count() === 1);
  await p.click('[data-tab=diary]');
  check('일기 탭이 오늘 날짜로 열림', (await p.inputValue('#dDate')) === TODAY);
  const diaryTask = p.locator('#dItems .item', { hasText: '우유 사기' });
  check('같은 날짜 일기 옆에서 완료된 할 일 확인', await diaryTask.count() === 1 && await diaryTask.evaluate(n => n.classList.contains('done')));
  await p.screenshot({ path: path.join(OUT, 'phone-diary.png'), fullPage: true });

  // ── 2. 일기 작성·수정, 업무 수정, 여러 줄 저장 ──
  console.log('2) 일기·수정');
  await p.locator('#moodList button', { hasText: '평온' }).click();
  await p.fill('#dTitle', '테스트의 하루');
  await p.fill('#dBody', '가상 기록으로 앱을 확인했다.\n둘째 줄.');
  await p.click('#diaryForm button[type=submit]');
  await p.waitForTimeout(200);
  await p.reload();
  await p.click('[data-tab=diary]');
  check('일기 저장 후 새로고침해도 유지', (await p.inputValue('#dTitle')) === '테스트의 하루' && (await p.inputValue('#dBody')).includes('둘째 줄'));
  check('기분 유지', await p.locator('#moodList button[aria-pressed=true]', { hasText: '평온' }).count() === 1);
  await p.fill('#dBody', '수정한 본문입니다.');
  await p.waitForTimeout(1600); // 자동 저장
  await p.reload(); await p.click('[data-tab=diary]');
  check('일기 수정(자동 저장) 유지', (await p.inputValue('#dBody')) === '수정한 본문입니다.');

  await p.click('[data-tab=log]');
  await quick(p, 'work', '주간 보고서 초안\n거래처 메일 회신');
  check('여러 줄 → 업무 2개로 저장', await p.locator('#itemList .badge.work').count() === 2);
  const row = p.locator('#itemList .item', { hasText: '주간 보고서 초안' });
  await row.locator('button', { hasText: '수정' }).click();
  await p.fill('#itemList .editbox textarea', '주간 보고서 최종본');
  await p.click('#itemList .editbox button[type=submit]');
  await p.waitForTimeout(200);
  await p.reload();
  check('업무 내용 수정 후 유지', await p.locator('#itemList .item', { hasText: '주간 보고서 최종본' }).count() === 1);

  await quick(p, 'idea', '모모 스티커 만들기');
  await quick(p, 'event', '치과 예약', { date: back(-3), time: '14:30' });
  await quick(p, 'task', '지난주 서류 제출', { date: back(5) });
  await quick(p, 'work', '작년 회고 정리', { date: back(400) });
  await p.selectOption('#fScope', 'overdue');
  check('지난 미완료 필터로 과거 할 일 찾기', await p.locator('#itemList .item', { hasText: '지난주 서류 제출' }).count() === 1);
  await p.selectOption('#fScope', '');
  await p.fill('#fText', '스티커');
  check('본문 검색', await p.locator('#itemList .item').count() === 1);
  await p.fill('#fText', '');
  check('다가오는 일정 표시', await p.locator('#upcoming .item', { hasText: '치과 예약' }).count() === 1);

  // 내일로 넘기기 (플래너식)
  await p.click('[data-tab=diary]');
  await p.click('#dToday');
  await quick(p, 'task', '내일로 미룰 일');
  await p.locator('#dItems .item', { hasText: '내일로 미룰 일' }).locator('.fwd').click();
  await p.waitForTimeout(150);
  check('→ 내일: 오늘 페이지에서 빠짐', await p.locator('#dItems .item', { hasText: '내일로 미룰 일' }).count() === 0);
  await p.click('#dNext');
  check('→ 내일: 다음 날 페이지에 나타남', await p.locator('#dItems .item', { hasText: '내일로 미룰 일' }).count() === 1);
  check('넘긴 할 일은 완료 아님', !(await p.evaluate(() => window.Archive.buildBackup().items.find(i => i.text === '내일로 미룰 일').done)));
  await p.click('#dToday');
  await p.click('[data-tab=log]');

  // 삭제
  await quick(p, 'idea', '지울 메모');
  p.once('dialog', dl => dl.accept());
  await p.locator('#itemList .item', { hasText: '지울 메모' }).locator('button', { hasText: '삭제' }).click();
  await p.waitForTimeout(150);
  check('삭제', await p.locator('#itemList .item', { hasText: '지울 메모' }).count() === 0);

  // ── 3. 달력 ──
  console.log('3) 달력·보관함');
  await p.click('[data-tab=cal]');
  check('월간 달력에 오늘 일기 표시', await p.locator('.day.today .dot.entry').count() === 1);
  await p.click('[data-tab=log]');
  // 과거 날짜 일기 1개 추가
  await p.click('[data-tab=diary]');
  await p.fill('#dDate', back(5)); await p.dispatchEvent('#dDate', 'change');
  await p.fill('#dTitle', '닷새 전 일기'); await p.fill('#dBody', '보관함 검색어: 해바라기');
  await p.click('#diaryForm button[type=submit]');
  await p.waitForTimeout(150);
  await p.click('[data-tab=cal]');
  await p.click('[data-cmode=year]');
  check('연간 달력에 일기 있는 날 2개 이상 표시', await p.locator('.mini .c.has-entry').count() >= 2);
  await p.click('[data-cmode=month]');
  const target = Number(back(5).slice(8));
  if (back(5).slice(0, 7) !== TODAY.slice(0, 7)) await p.click('#cPrev');
  await p.locator('.day', { has: p.locator('.n', { hasText: new RegExp(`^${target}$`) }) }).click();
  check('달력 날짜 클릭 → 해당 일기 열림', (await p.inputValue('#dTitle')) === '닷새 전 일기');
  check('그날 업무도 옆에 표시', await p.locator('#dItems .item', { hasText: '지난주 서류 제출' }).count() === 1);
  await p.click('[data-tab=archive]');
  await p.fill('#aText', '해바라기');
  check('보관함 본문 검색', await p.locator('#aList li button').count() === 1);
  await p.locator('#aList li button').click();
  check('보관함 결과 클릭 → 일기 열림', (await p.inputValue('#dDate')) === back(5));

  // ── 4. 백업 왕복 ──
  console.log('4) 백업 왕복');
  await p.click('[data-tab=backup]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportJson')]);
  const jsonPath = path.join(OUT, 'backup.json'); await dl.saveAs(jsonPath);
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('#exportMd')]);
  const mdPath = path.join(OUT, 'backup.md'); await dl2.saveAs(mdPath);
  const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  check('JSON 형식·버전', json.format === 'my-life-journal' && json.version === 2);
  const md = fs.readFileSync(mdPath, 'utf8');
  check('Markdown에 일기·완료 체크 포함', md.includes('닷새 전 일기') && md.includes('- [x] 우유 사기'));
  const before = await snapshot(p);
  console.log('    원본 개수', JSON.stringify(before.counts));
  await p.screenshot({ path: path.join(OUT, 'phone-backup.png'), fullPage: true });

  const fresh = await browser.newContext({ ...devices['iPhone 13'] });
  const f = await fresh.newPage();
  await f.goto(URL + '#backup');
  check('빈 환경에서 시작', JSON.stringify((await snapshot(f)).counts) === JSON.stringify({ entries: 0, task: 0, work: 0, idea: 0, event: 0, money: 0 }));
  await f.setInputFiles('#importFile', jsonPath);
  await f.waitForSelector('#importReport table');
  const after = await snapshot(f);
  console.log('    복원 개수', JSON.stringify(after.counts));
  check('복원 후 일기·할 일·업무·아이디어·일정 개수 일치', JSON.stringify(after.counts) === JSON.stringify(before.counts));
  check('복원 후 내용(본문·완료 여부·날짜·시간 등) 일치', JSON.stringify(after.entries) === JSON.stringify(before.entries) && JSON.stringify(after.items) === JSON.stringify(before.items));
  await f.reload();
  check('복원 후 새로고침해도 유지', JSON.stringify((await snapshot(f)).counts) === JSON.stringify(before.counts));

  await f.click('[data-tab=backup]');
  await f.setInputFiles('#importFile', jsonPath);
  await f.waitForTimeout(300);
  check('같은 백업을 다시 복원해도 중복 없음', JSON.stringify((await snapshot(f)).counts) === JSON.stringify(before.counts));
  check('재복원 보고서: 새로 추가 0', (await f.locator('#importReport tbody td:nth-child(2)').allTextContents()).every(t => t === '0'));

  // 충돌: 복원된 쪽에서 할 일을 수정한 뒤 원본 백업을 다시 가져오면 현재 기록 유지
  await f.click('[data-tab=log]');
  await f.locator('#itemList .item', { hasText: '우유 사기' }).locator('.tick').uncheck();
  await f.click('[data-tab=backup]');
  await f.setInputFiles('#importFile', jsonPath);
  await f.waitForTimeout(300);
  const kept = await f.evaluate(() => window.Archive.buildBackup().items.find(i => i.text === '우유 사기').done);
  check('충돌 시 현재 기록 보존', kept === false);
  check('충돌 건수 보고', (await f.locator('#importReport tbody tr:nth-child(2) td:nth-child(4)').textContent()) === '1');

  // 버전 1 백업
  const v1Path = path.join(OUT, 'backup-v1.json');
  fs.writeFileSync(v1Path, JSON.stringify({ format: 'my-life-journal', version: 1, entries: [{ date: '2020-01-02', title: '옛 일기', body: '버전 1', mood: '', updated: '2020-01-02T12:00:00.000Z' }] }));
  await f.setInputFiles('#importFile', v1Path);
  await f.waitForTimeout(300);
  check('버전 1 백업 읽기', (await snapshot(f)).counts.entries === before.counts.entries + 1);
  const badPath = path.join(OUT, 'bad.json'); fs.writeFileSync(badPath, '{"format":"other"}');
  await f.setInputFiles('#importFile', badPath);
  await f.waitForTimeout(200);
  check('다른 형식 파일은 거부', await f.locator('#importReport .err').count() === 1);

  // ── 5. 모션 줄이기·오프라인·데스크톱 ──
  console.log('5) 접근성·오프라인·PC');
  const rm = await browser.newContext({ reducedMotion: 'reduce' });
  const r = await rm.newPage(); await r.goto(URL);
  check('모션 줄이기 설정 시 꼬리 애니메이션 꺼짐', (await r.locator('.momo .tail').evaluate(n => getComputedStyle(n).animationName)) === 'none');

  await p.goto(URL); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
  await phone.setOffline(true);
  await p.reload();
  check('오프라인 새로고침에도 앱·기록 표시', await p.locator('#itemList .item', { hasText: '우유 사기' }).count() === 1);
  await phone.setOffline(false);

  const pc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pcp = await pc.newPage(); await pcp.goto(URL);
  await pcp.waitForSelector('html[data-ready]');
  const L = await pcp.locator('#dItems').boundingBox(), R = await pcp.locator('#diaryForm').boundingBox();
  check('PC: 왼쪽 쪽(할 일)과 오른쪽 쪽(일기) 펼침면', L.x + L.width <= R.x + 1 && Math.abs(L.y - R.y) < 40, JSON.stringify([L, R]));
  const T = await pcp.locator('.tabs').boundingBox(), B = await pcp.locator('#book').boundingBox();
  check('PC: 인덱스 탭이 책 오른쪽 가장자리에', T.x >= B.x + B.width - 10);
  await pcp.click('.kinds label:has-text("업무")');
  check('종류 선택: 업무', (await pcp.inputValue('input[name=kind]:checked')) === 'work');
  await pcp.click('.kinds label:has-text("아이디어")');
  check('종류 선택: 아이디어', (await pcp.inputValue('input[name=kind]:checked')) === 'idea');
  await pcp.fill('#quickText', '데스크톱에서 남긴 아이디어');
  await pcp.keyboard.press('Control+Enter');
  await pcp.waitForTimeout(200);
  check('Ctrl+Enter 저장 + 모모 반응', await pcp.locator('.bubble.show').count() === 1);
  await pcp.screenshot({ path: path.join(OUT, 'desktop.png') });
  await f.screenshot({ path: path.join(OUT, 'phone-restored.png'), fullPage: true });

  check('자바스크립트 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
