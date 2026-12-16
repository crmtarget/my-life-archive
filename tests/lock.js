// 간단 잠금(4자리 번호) 검증 (가상 기록). 실행: node tests/lock.js [주소]
const { chromium, devices } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
const pin = async (p, s) => { for (const n of s) await p.click(`#lockPad [data-n="${n}"]`); await p.waitForTimeout(350); };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] });
  await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForSelector('html[data-ready]');
  check('잠금이 꺼져 있으면 바로 열림', await p.locator('#lock:not([hidden])').count() === 0);
  await p.fill('#quickText', '가상 기록: 잠금 테스트'); await p.click('#quickSave'); await p.waitForTimeout(150);

  await p.click('[data-tab=backup]');
  check('설정에 잠금 상태 “꺼짐”', (await p.textContent('#lockState')) === '꺼짐');
  await p.click('#lockSet');
  check('번호 정하기 화면 열림', await p.isVisible('#lock'));
  await pin(p, '1234'); await pin(p, '9999');
  check('두 번이 다르면 다시 하라고 안내', (await p.textContent('#lockMsg')).includes('서로 달라요'));
  await pin(p, '1234'); await pin(p, '1234');
  check('같은 번호 두 번 → 잠금 켜짐', await p.isHidden('#lock') && (await p.textContent('#lockState')).startsWith('켜짐'));
  const stored = await p.evaluate(() => ({ h: localStorage.getItem('pinHash'), s: localStorage.getItem('pinSalt') }));
  check('번호는 그대로 저장하지 않음 (해시만)', stored.h && stored.h.length >= 32 && !stored.h.includes('1234') && stored.s, JSON.stringify(stored));

  await p.reload(); await p.waitForSelector('html[data-ready]');
  check('다시 열면 잠금 화면', await p.isVisible('#lock'));
  check('잠긴 동안 내용 가림', await p.evaluate(() => getComputedStyle(document.getElementById('book')).visibility) === 'hidden');
  check('잠금 화면 버튼이 충분히 큼 (44px 이상)', (await p.locator('#lockPad [data-n="5"]').boundingBox()).height >= 44);
  await pin(p, '0000');
  check('틀리면 안내 (1/5)', (await p.textContent('#lockMsg')).includes('1/5'));
  await pin(p, '1234');
  check('맞는 번호 → 열림, 기록 그대로', await p.isHidden('#lock') && (await p.evaluate(() => getComputedStyle(document.getElementById('book')).visibility)) === 'visible' && (await p.textContent('body')).includes('잠금 테스트'));

  // 5분 넘게 자리를 비웠다 돌아오면 다시 잠금
  await p.evaluate(() => { Lock._hiddenAt(Date.now() - Lock.RELOCK_MS - 1000); document.dispatchEvent(new Event('visibilitychange')); });
  check('5분 넘게 비우면 다시 잠금', await p.isVisible('#lock'));
  await pin(p, '1234');

  // 5번 틀리면 30초 기다림
  await p.reload(); await p.waitForSelector('html[data-ready]');
  for (let i = 0; i < 5; i++) await pin(p, '0000');
  check('5번 틀리면 잠시 기다리라고 안내', (await p.textContent('#lockMsg')).includes('초 뒤에'));
  await pin(p, '1234');
  check('기다리는 동안은 맞는 번호도 안 받음', await p.isVisible('#lock'));
  await p.evaluate(() => localStorage.setItem('pinWaitUntil', '0'));

  // 번호를 잊었을 때: 잠금만 지우고 기록은 그대로
  await p.click('#lockForgot');
  check('“번호를 잊었어요” → 기록은 그대로라는 안내', (await p.textContent('#lockReset')).includes('그대로'));
  await p.fill('#lockResetWord', '아무거나'); await p.click('#lockResetGo');
  check('확인 문구가 틀리면 안 지움', await p.isVisible('#lock'));
  await p.fill('#lockResetWord', '잠금 지우기'); await p.click('#lockResetGo');
  check('확인 문구 맞으면 잠금 지움', await p.isHidden('#lock') && !(await p.evaluate(() => localStorage.getItem('pinHash'))));
  check('잠금을 지워도 기록 그대로', (await p.textContent('body')).includes('잠금 테스트'));

  // 번호 바꾸기·끄기에는 지금 번호가 필요
  await p.click('[data-tab=backup]'); await p.click('#lockSet'); await pin(p, '2580'); await pin(p, '2580');
  await p.click('#lockSet');
  check('번호 바꾸기 전 지금 번호 확인', (await p.textContent('#lockTitle')).includes('지금 번호'));
  await p.click('#lockCancel');
  check('취소하면 닫히고 잠금은 그대로', await p.isHidden('#lock') && (await p.textContent('#lockState')).startsWith('켜짐'));
  await p.click('#lockOff'); await pin(p, '2580');
  check('잠금 끄기', (await p.textContent('#lockState')) === '꺼짐');
  const bk = await p.evaluate(() => JSON.stringify(Archive.buildBackup ? Object.keys(Archive.buildBackup()) : []));
  check('백업 파일 형식은 그대로 (잠금 정보 없음)', !bk.includes('pin'), bk);
  check('화면 오류 없음', errs.length === 0, errs.join(' / '));
  await b.close();
  console.log(`\n잠금: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})();
