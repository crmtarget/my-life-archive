/* 모모와 대화로 일기 쓰기 — 1단계: 기기 안에서만 동작 (AI API·외부 전송 없음)
 * 나중에 GPT를 붙일 때는 makeQuestions / makeDraft 자리를 AI 호출로 바꾸면 됩니다. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const A = () => window.Archive;
  const KEY = d => 'talk:' + d;

  // 받침 유무로 조사 고르기 (을/를, 은/는)
  function josa(word, withBatchim, without) {
    const ch = String(word).trim().replace(/[’'"”)\]]+$/, '').slice(-1);
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return word + withBatchim; // 한글이 아니면 기본형
    return word + (code % 28 ? withBatchim : without);
  }
  const quote = t => `‘${t.split('\n')[0].slice(0, 30)}’`;
  const listOf = arr => arr.slice(0, 3).map(i => quote(i.text)).join(', ') + (arr.length > 3 ? ` 외 ${arr.length - 3}개` : '');

  // 그날 기록을 보고 질문 만들기
  function makeQuestions(items) {
    const q = [];
    const work = items.filter(i => i.kind === 'task' || i.kind === 'work');
    const done = work.filter(i => i.done), open = work.filter(i => !i.done);
    const ideas = items.filter(i => i.kind === 'idea');
    const events = items.filter(i => i.kind === 'event').sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    if (done.length) q.push({ key: 'done', ctx: listOf(done), text: `오늘 ${josa(listOf(done), '을', '를')} 끝냈네요. 그중 가장 의미 있었던 건 뭐였어요?` });
    if (events.length) { const e = events[0]; q.push({ key: 'event', ctx: (e.time ? e.time + ' ' : '') + quote(e.text), text: `${e.time ? e.time + ' ' : ''}${quote(e.text)} 일정은 어땠어요?` }); }
    if (ideas.length) q.push({ key: 'idea', ctx: quote(ideas[0].text), text: `${quote(ideas[0].text)}라는 아이디어를 남겼네요. 어떤 계기로 떠올랐어요?` });
    if (open.length) q.push({ key: 'open', ctx: listOf(open), text: `${josa(listOf(open), '은', '는')} 아직 남아 있어요. 다음엔 어떻게 해 볼까요?` });
    if (!items.length) q.push({ key: 'day', text: '오늘은 주로 무엇을 하며 보냈어요?' });
    q.push({ key: 'moment', text: '오늘 가장 기억에 남는 순간은 언제였어요?' });
    q.push({ key: 'feeling', text: '지금 기분을 한두 마디로 표현하면요?' });
    q.push({ key: 'tomorrow', text: '내일의 나에게 하고 싶은 말이 있나요?' });
    return q;
  }

  // 답변을 이어 붙여 초안 만들기 (지어내는 내용 없음)
  function makeDraft(qa) {
    const end = s => /[.!?…~)」』"'”’]$/.test(s) ? s : s + '.';
    const out = [];
    for (const { key, ctx, a } of qa) {
      if (!a) continue;
      const ans = end(a.trim());
      switch (key) {
        case 'done': out.push(`오늘은 ${josa(ctx, '을', '를')} 끝냈다. ${ans}`); break;
        case 'event': out.push(`${ctx} 일정이 있었다. ${ans}`); break;
        case 'idea': out.push(`${ctx}라는 아이디어가 떠올랐다. ${ans}`); break;
        case 'open': out.push(`${josa(ctx, '은', '는')} 아직 남았다. ${ans}`); break;
        case 'feeling': out.push(`지금 기분은 이렇다. ${ans}`); break;
        case 'tomorrow': out.push(`내일의 나에게. ${ans}`); break;
        default: out.push(ans);
      }
    }
    return out.join('\n\n');
  }

  function chatPrompt(date, items, qa) {
    const L = A().KIND_LABEL;
    const rec = items.length
      ? items.map(i => `- [${L[i.kind]}${i.kind === 'task' || i.kind === 'work' ? (i.done ? '·완료' : '·미완료') : ''}] ${i.time ? i.time + ' ' : ''}${i.text.replace(/\n/g, ' / ')}`).join('\n')
      : '- (남긴 기록 없음)';
    const talk = qa.filter(x => x.a).map(x => `Q. ${x.q}\nA. ${x.a}`).join('\n\n') || '(답변 없음)';
    return `아래는 ${A().fmtDate(date)} 하루의 기록과, 질문에 대한 내 답변이야. 이걸로 한국어 1인칭 일기 초안을 써 줘.
- 내 답변과 기록에 없는 사실·감정은 지어내지 말 것
- 담백한 말투, 400~700자, 문단 2~4개
- 맨 위에 제목 한 줄 제안

[오늘의 기록]
${rec}

[질문과 답변]
${talk}`;
  }

  // ───────── 상태·화면 ─────────
  let st = null; // { date, qs, idx, qa:[{key,ctx,q,a}], draft, stage:'ask'|'draft' }
  const save = () => { if (st) try { localStorage.setItem(KEY(st.date), JSON.stringify(st)); } catch (e) { /* 저장 공간 부족 시 무시 */ } };
  const clear = d => localStorage.removeItem(KEY(d));

  function start(fresh) {
    const date = A().diaryDate();
    const saved = !fresh && JSON.parse(localStorage.getItem(KEY(date)) || 'null');
    st = saved || { date, qs: makeQuestions(A().itemsOn(date)), idx: 0, qa: [], draft: '', stage: 'ask' };
    $('#talk').hidden = false;
    $('#talkOpen').hidden = true;
    render();
  }
  function msg(cls, text) {
    const d = document.createElement('div');
    d.className = 'msg ' + cls; d.textContent = text;
    return d;
  }
  function render() {
    const log = $('#talkLog');
    log.replaceChildren();
    for (const x of st.qa) { log.append(msg('q', x.q)); log.append(x.a ? msg('a', x.a) : msg('a skip', '(건너뜀)')); }
    const asking = st.stage === 'ask' && st.idx < st.qs.length;
    if (asking) log.append(msg('q', st.qs[st.idx].text));
    else if (st.stage === 'ask') { st.stage = 'draft'; st.draft = makeDraft(st.qa); save(); }
    $('#talkAsk').hidden = !asking;
    $('#talkDraftBox').hidden = asking;
    if (!asking) {
      $('#talkDraft').value = st.draft;
      if (!st.draft) log.append(msg('q', '답변이 없어서 초안을 만들지 못했어요. ‘처음부터’를 눌러 다시 해 볼까요?'));
    }
    log.scrollTop = log.scrollHeight;
    if (asking) $('#talkInput').focus({ preventScroll: true });
  }
  function answer(skip) {
    const cur = st.qs[st.idx];
    const a = skip ? '' : $('#talkInput').value.trim();
    if (!skip && !a) { A().toast('답변을 적거나 ‘건너뛰기’를 눌러 주세요'); return; }
    st.qa.push({ key: cur.key, ctx: cur.ctx, q: cur.text, a });
    st.idx++;
    $('#talkInput').value = '';
    save(); render();
  }
  function finish() {
    const a = $('#talkInput').value.trim();
    if (a) answer(false);
    st.idx = st.qs.length; render();
  }
  function insert() {
    const text = $('#talkDraft').value.trim();
    if (!text) { A().toast('초안이 비어 있어요'); return; }
    const body = $('#dBody');
    if (body.value.trim()) {
      if (!confirm('이미 쓴 본문이 있어요. 본문 뒤에 이어 붙일까요?')) return;
      body.value = body.value.replace(/\s+$/, '') + '\n\n' + text;
    } else body.value = text;
    body.dispatchEvent(new Event('input', { bubbles: true }));
    clear(st.date);
    close();
    body.focus();
    A().toast('본문에 넣었어요. 고친 뒤 ‘일기 저장’을 눌러 주세요');
  }
  async function copy() {
    const text = chatPrompt(st.date, A().itemsOn(st.date), st.qa);
    try { await navigator.clipboard.writeText(text); A().toast('복사했어요. ‘Claude 열기’를 눌러 붙여 넣어 보세요'); }
    catch (e) {
      const t = $('#talkDraft'); const keep = t.value;
      t.value = text; t.select();
      const ok = document.execCommand && document.execCommand('copy');
      t.value = keep;
      A().toast(ok ? '복사했어요. ‘Claude 열기’를 눌러 붙여 넣어 보세요' : '복사하지 못했어요');
    }
  }
  function close() { st = null; $('#talk').hidden = true; $('#talkOpen').hidden = false; }

  const Interview = {
    reset() { // 일기 날짜가 바뀌면 패널을 닫음 (진행 중 답변은 날짜별로 보관됨)
      if (st && st.date === A().diaryDate()) return;
      if ($('#talk')) close();
      const has = localStorage.getItem(KEY(A().diaryDate()));
      if ($('#talkOpen')) $('#talkOpen').textContent = has ? '🐾 이어서 대화하기' : '🐾 모모와 대화로 쓰기';
    },
    makeQuestions, makeDraft, chatPrompt, josa
  };
  window.Interview = Interview;

  document.addEventListener('DOMContentLoaded', () => {
    $('#talkOpen').addEventListener('click', () => start(false));
    $('#talkAnswer').addEventListener('click', () => answer(false));
    $('#talkSkip').addEventListener('click', () => answer(true));
    $('#talkFinish').addEventListener('click', finish);
    $('#talkInput').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); answer(false); } });
    $('#talkDraft').addEventListener('input', e => { if (st) { st.draft = e.target.value; save(); } });
    $('#talkInsert').addEventListener('click', insert);
    $('#talkCopy').addEventListener('click', copy);
    $('#talkRestart').addEventListener('click', () => { clear(A().diaryDate()); start(true); });
    $('#talkClose').addEventListener('click', close);
  });
})();
