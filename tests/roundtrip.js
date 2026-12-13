// 배포 준비 검증: ① 공유용 배포본이 빈 기록실인지 ② 가상 기록 백업 왕복(내보내기 → 빈 환경 복원 → 개수·내용 일치 → 중복 복원 없음)
// 실행: node tests/roundtrip.js [주소]
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const BASE = process.argv[2] || 'http://127.0.0.1:8080/';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok || d == null ? '' : '  → ' + d)); };
const pad = n => String(n).padStart(2, '0');

// 가상 기록 만들기 (실제 개인 기록 아님)
function fixture() {
  const entries = [], items = [], moods = ['😊 좋음', '🙂 무난', '😌 평온', '🔥 의욕', ''];
  const day = i => { const d = new Date(2026, 0, 1 + i); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  for (let i = 0; i < 40; i++) entries.push({ date: day(i * 7), title: `가상 일기 ${i + 1}`, body: `테스트용 본문 ${i + 1}\n둘째 줄 “따옴표” & <꺾쇠> 😀`, mood: moods[i % 5], updated: '2026-06-01T00:00:00.000Z' });
  const kinds = [['task', 60], ['work', 35], ['idea', 25], ['event', 20]];
  let n = 0;
  for (const [kind, count] of kinds) for (let i = 0; i < count; i++, n++) items.push({
    id: `fx-${kind}-${i}`, kind, text: `가상 ${kind} ${i + 1}` + (i % 4 === 0 ? '\n여러 줄 메모' : ''), date: day(n % 300),
    time: kind === 'event' ? `${pad(9 + i % 10)}:${i % 2 ? '30' : '00'}` : '', done: (kind === 'task' || kind === 'work') && i % 3 === 0,
    created: `2026-01-01T00:00:${pad(n % 60)}.000Z`, revision: 1 + (i % 2)
  });
  const money = [{ id: 'month:2026-03', kind: 'month', income: 3000000, expense: 2000000, goals: {}, trades: [], assets: { isa: { balance: 10000000, dividend: 5000 } }, spend: '가상', review: { journal: '가상', good: '', improve: '' } }];
  return { format: 'my-life-journal', version: 2, entries, items, money };
}
const key = o => JSON.stringify(o, Object.keys(o).sort());
const sameSet = (a, b, id) => {
  const m = new Map(b.map(x => [x[id], x]));
  const diff = a.filter(x => !m.has(x[id]) || key({ ...x, updated: '' }) !== key({ ...m.get(x[id]), updated: '' }));
  return a.length === b.length && diff.length === 0 ? '' : `${a.length} vs ${b.length}, 다른 것 ${diff.length}개 (예: ${diff[0] && diff[0][id]})`;
};
const count = data => ({ 일기: data.entries.length, ...Object.fromEntries(['task', 'work', 'idea', 'event'].map(k => [{ task: '할 일', work: '업무', idea: '아이디어', event: '일정' }[k], data.items.filter(i => i.kind === k).length])), 돈: (data.money || []).length });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const fresh = async () => {
    const c = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
    await c.addInitScript(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); localStorage.setItem('coverDate', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`); });
    const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.goto(BASE + '#backup'); await p.waitForSelector('html[data-ready]');
    return { c, p };
  };
  const exportFrom = async (p, name) => {
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportJson')]);
    const f = path.join(os.tmpdir(), name); await dl.saveAs(f); return JSON.parse(fs.readFileSync(f, 'utf8'));
  };

  // ① 빈 기록실
  const A = await fresh();
  const empty = await A.p.evaluate(() => Archive.counts());
  check('공유용 배포본을 처음 열면 기록 0개 (일기·할 일·업무·아이디어·일정·돈)', Object.values(empty).every(v => v === 0), JSON.stringify(empty));
  const html = await (await A.p.request.get(BASE)).text();
  const files = ['app.js', 'money.js', 'interview.js', 'cover.js', 'desk.js', 'sw.js', 'app.webmanifest'];
  let leaked = [];
  for (const f of [BASE, ...files.map(f => BASE + f)]) {
    const t = f === BASE ? html : await (await A.p.request.get(f)).text();
    if (/@gmail\.com|choice|"entries"\s*:\s*\[\s*\{|가상 일기/.test(t)) leaked.push(f);
  }
  check('앱 파일 안에 개인 정보·기록 데이터가 없음', leaked.length === 0, leaked.join(', '));

  // ② 백업 왕복
  const fx = fixture();
  const fxFile = path.join(os.tmpdir(), 'roundtrip-fixture.json'); fs.writeFileSync(fxFile, JSON.stringify(fx));
  await A.p.setInputFiles('#importFile', fxFile); await A.p.waitForSelector('#importReport table');
  const out = await exportFrom(A.p, 'roundtrip-export.json');
  console.log('    가상 기록:', JSON.stringify(count(fx)));
  check('내보낸 백업 형식 (my-life-journal, 버전 2)', out.format === 'my-life-journal' && out.version === 2);
  check('내보낸 백업 = 넣은 가상 기록 (일기)', !sameSet(fx.entries, out.entries, 'date'), sameSet(fx.entries, out.entries, 'date'));
  check('내보낸 백업 = 넣은 가상 기록 (업무·메모)', !sameSet(fx.items, out.items, 'id'), sameSet(fx.items, out.items, 'id'));

  const B = await fresh();
  check('복원할 새 환경은 비어 있음', Object.values(await B.p.evaluate(() => Archive.counts())).every(v => v === 0));
  const outFile = path.join(os.tmpdir(), 'roundtrip-export.json');
  await B.p.setInputFiles('#importFile', outFile); await B.p.waitForSelector('#importReport table');
  await B.p.reload(); await B.p.waitForSelector('html[data-ready]');
  const back = await exportFrom(B.p, 'roundtrip-back.json');
  const c1 = count(fx), c2 = count(back);
  console.log('    복원 결과:', JSON.stringify(c2));
  check('개수 일치: 일기·할 일·업무·아이디어·일정·돈', JSON.stringify(c1) === JSON.stringify(c2), JSON.stringify(c2));
  check('내용 일치: 일기 (제목·본문·기분)', !sameSet(fx.entries, back.entries, 'date'), sameSet(fx.entries, back.entries, 'date'));
  check('내용 일치: 업무·메모 (글·날짜·시간·완료)', !sameSet(fx.items, back.items, 'id'), sameSet(fx.items, back.items, 'id'));
  check('내용 일치: 돈 기록', !sameSet(fx.money, back.money, 'id'), sameSet(fx.money, back.money, 'id'));

  for (let k = 1; k <= 2; k++) {
    await B.p.setInputFiles('#importFile', outFile); await B.p.waitForTimeout(500);
    check(`같은 백업 ${k + 1}번째 복원: 새로 추가 0`, (await B.p.textContent('#importReport')).includes('가져왔어요') && JSON.stringify(count(await B.p.evaluate(() => Archive.buildBackup()))) === JSON.stringify(c1));
  }
  check('자바스크립트 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
