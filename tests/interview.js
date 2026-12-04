// 대화 일기 검증. 실행: node tests/interview.js [주소]
const { chromium, devices } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || !d ? '' : '  → ' + d)); };

(async () => {
  const browser = await chromium.launch();
  // 기존 흐름 테스트에서는 표지를 이미 넘긴 상태로 시작 (표지는 tests/cover.js에서 따로 검증)
  const _newContext = browser.newContext.bind(browser);
  browser.newContext = async o => { const c = await _newContext(o); await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); }); return c; };
  const ctx = await browser.newContext({ ...devices['iPhone 13'], permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  const external = []; p.on('request', r => { const u = new URL(r.url()); if (u.origin !== new URL(BASE).origin) external.push(r.url()); });
  await p.goto(BASE + '#log'); await p.waitForSelector('html[data-ready]');

  // 단위: 조사 처리
  const j = await p.evaluate(() => [Interview.josa('‘우유 사기’', '을', '를'), Interview.josa('‘보고서’', '을', '를'), Interview.josa('‘메일’', '은', '는'), Interview.josa('ABC', '을', '를')]);
  check('조사 자동 선택 (를/을/은)', j.join('|') === '‘우유 사기’를|‘보고서’를|‘메일’은|ABC을', j.join('|'));

  // 가상 기록
  const add = async (kind, text, time) => {
    await p.check(`input[name=kind][value=${kind}]`, { force: true });
    await p.fill('#quickText', text); if (time) await p.fill('#quickTime', time);
    await p.click('#quickSave'); await p.waitForTimeout(120);
  };
  await add('task', '우유 사기'); await add('work', '분기 보고서 제출'); await add('task', '책상 정리');
  await add('idea', '모모 스티커 만들기'); await add('event', '친구 저녁 약속', '19:00');
  await p.locator('#itemList .item', { hasText: '우유 사기' }).locator('.tick').check();
  await p.locator('#itemList .item', { hasText: '분기 보고서' }).locator('.tick').check();
  await p.waitForTimeout(150);

  await p.click('[data-tab=diary]');
  await p.click('#talkOpen');
  const q1 = await p.locator('#talkLog .msg.q').last().textContent();
  check('첫 질문이 완료한 일을 언급', q1.includes('우유 사기') && q1.includes('분기 보고서 제출'), q1);
  await p.fill('#talkInput', '보고서를 마감 전에 냈다');
  await p.click('#talkAnswer');
  const q2 = await p.locator('#talkLog .msg.q').last().textContent();
  check('두 번째 질문: 일정', q2.includes('19:00') && q2.includes('친구 저녁 약속'), q2);

  // 중간에 새로고침해도 이어서 가능
  await p.reload(); await p.waitForSelector('html[data-ready]');
  await p.click('[data-tab=diary]');
  check('진행 중 대화가 남아 있음 표시', (await p.textContent('#talkOpen')).includes('이어서'));
  await p.click('#talkOpen');
  check('새로고침 후 이전 답변 유지', await p.locator('#talkLog .msg.a', { hasText: '마감 전에' }).count() === 1);
  await p.fill('#talkInput', '오랜만에 웃었다');
  await p.click('#talkAnswer');
  await p.click('#talkSkip'); // 아이디어 질문 건너뛰기
  const q4 = await p.locator('#talkLog .msg.q').last().textContent();
  check('미완료 할 일 질문', q4.includes('책상 정리') && q4.includes('아직'), q4);
  await p.fill('#talkInput', '주말에 하자');
  await p.click('#talkAnswer');
  await p.fill('#talkInput', '퇴근길 노을');
  await p.click('#talkFinish');
  const draft = await p.inputValue('#talkDraft');
  check('초안에 답변 반영', ['마감 전에 냈다', '오랜만에 웃었다', '주말에 하자', '퇴근길 노을'].every(s => draft.includes(s)), draft);
  check('건너뛴 질문은 초안에서 제외', !draft.includes('스티커'));
  console.log('    --- 초안 ---\n' + draft.split('\n').map(l => '    ' + l).join('\n'));

  await p.click('#talkCopy');
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  check('Claude용 질문 복사 (기록+답변+지시)', clip.includes('[오늘의 기록]') && clip.includes('·완료] 우유 사기') && clip.includes('A. 주말에 하자') && clip.includes('지어내지 말 것'));

  check('Claude 열기 링크 (새 창, claude.ai)', await p.locator('#talkOpenClaude').getAttribute('href') === 'https://claude.ai/new' && await p.locator('#talkOpenClaude').getAttribute('target') === '_blank');
  // 초안 편집 → 본문에 넣기 → 저장
  await p.fill('#talkDraft', draft + '\n\n(직접 덧붙인 문장)');
  await p.click('#talkInsert');
  check('본문에 들어감', (await p.inputValue('#dBody')).includes('직접 덧붙인 문장'));
  check('패널 닫힘', await p.locator('#talk').isHidden());
  await p.click('#diaryForm button[type=submit]'); await p.waitForTimeout(200);
  await p.reload(); await p.waitForSelector('html[data-ready]'); await p.click('[data-tab=diary]');
  check('저장 후 새로고침해도 유지', (await p.inputValue('#dBody')).includes('퇴근길 노을'));
  check('본문에 넣은 뒤 진행 기록 정리', (await p.textContent('#talkOpen')).includes('대화로 쓰기'));

  // 기존 본문이 있으면 덧붙이기 확인
  await p.click('#talkOpen');
  await p.click('#talkFinish'); // 답변 없이 종료
  check('답변 없으면 안내 표시', (await p.locator('#talkLog .msg.q').last().textContent()).includes('답변이 없어서'));
  await p.click('#talkRestart');
  await p.fill('#talkInput', '추가로 남길 말'); await p.click('#talkAnswer'); await p.click('#talkFinish');
  p.once('dialog', d => d.accept());
  await p.click('#talkInsert');
  const body = await p.inputValue('#dBody');
  check('기존 본문 뒤에 이어 붙임', body.includes('퇴근길 노을') && body.trim().endsWith('추가로 남길 말.'), body.slice(-40));

  // 기록 없는 날
  await p.click('#dPrev');
  await p.click('#talkOpen');
  check('기록 없는 날은 일반 질문', (await p.locator('#talkLog .msg.q').last().textContent()).includes('무엇을 하며'));
  await p.screenshot({ path: process.env.SHOT || 'talk.png' });

  check('외부 서버로 나간 요청 없음', external.length === 0, external.join(', '));
  check('자바스크립트 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
