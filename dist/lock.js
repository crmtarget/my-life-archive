/* 간단 잠금 (4자리 번호)
 * - 남이 화면을 슬쩍 보는 것을 막는 가림막입니다. 기록 자체를 암호화하지는 않습니다.
 * - 번호는 그대로 저장하지 않고, 무작위 소금(salt)을 섞은 해시만 이 브라우저(localStorage)에 둡니다.
 * - 번호를 잊으면 '잠금 지우기'로 잠금만 없앨 수 있고, 기록은 그대로 남습니다.
 * - 데이터 형식(IndexedDB, 백업 파일)은 바꾸지 않습니다.
 */
(function () {
  'use strict';
  const K_HASH = 'pinHash', K_SALT = 'pinSalt', K_FAIL = 'pinFail', K_UNTIL = 'pinWaitUntil';
  const RELOCK_MS = 5 * 60 * 1000;      // 5분 넘게 다른 앱에 있다 오면 다시 잠금
  const MAX_TRY = 5, WAIT_MS = 30 * 1000; // 5번 틀리면 30초 기다림
  const RESET_WORD = '잠금 지우기';

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* 무시 */ } },
  };
  const enabled = () => !!ls.get(K_HASH);

  async function hash(pin, salt) {
    const data = new TextEncoder().encode(salt + ':' + pin);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // 보안 연결이 아닌 곳(예: 파일로 연 경우)을 위한 대체 해시
    let h = 2166136261;
    for (const b of data) { h ^= b; h = Math.imul(h, 16777619) >>> 0; }
    return 'f' + h.toString(16);
  }
  function newSalt() {
    const a = new Uint8Array(16);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; });
    return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ───────── 화면 ─────────
  let el, dotsEl, msgEl, titleEl, forgotEl, cancelEl, resetBox;
  let entered = '', mode = 'unlock', firstPin = '', onDone = null;

  function build() {
    el = document.createElement('div');
    el.id = 'lock';
    el.className = 'lock';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '잠금');
    el.innerHTML = `
      <div class="lock-card">
        <p class="lock-brand">나의 인생 아카이브</p>
        <h2 class="lock-title" id="lockTitle">잠금 번호를 눌러 주세요</h2>
        <div class="lock-dots" id="lockDots" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <p class="lock-msg" id="lockMsg" aria-live="polite"></p>
        <div class="lock-pad" id="lockPad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}
          <button type="button" class="lock-cancel" id="lockCancel">취소</button>
          <button type="button" data-n="0">0</button>
          <button type="button" class="lock-del" id="lockDel" aria-label="지우기">⌫</button>
        </div>
        <button type="button" class="lock-forgot" id="lockForgot">번호를 잊었어요</button>
        <div class="lock-reset" id="lockReset" hidden>
          <p>이 잠금은 화면 가림막이에요. 잠금을 지워도 <b>일기·할 일·돈 기록은 그대로</b> 남아요.</p>
          <p>지우려면 아래 칸에 <b>${RESET_WORD}</b> 라고 적어 주세요. 그 뒤 설정에서 새 번호를 정할 수 있어요.</p>
          <input type="text" id="lockResetWord" autocomplete="off" placeholder="${RESET_WORD}" aria-label="확인 문구">
          <div class="lock-reset-btns">
            <button type="button" class="ghost" id="lockResetBack">돌아가기</button>
            <button type="button" class="primary" id="lockResetGo">잠금 지우기</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(el);
    dotsEl = el.querySelector('#lockDots');
    msgEl = el.querySelector('#lockMsg');
    titleEl = el.querySelector('#lockTitle');
    forgotEl = el.querySelector('#lockForgot');
    cancelEl = el.querySelector('#lockCancel');
    resetBox = el.querySelector('#lockReset');

    el.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => press(b.dataset.n)));
    el.querySelector('#lockDel').addEventListener('click', back);
    cancelEl.addEventListener('click', () => close(false));
    forgotEl.addEventListener('click', () => { resetBox.hidden = false; el.querySelector('#lockPad').hidden = true; forgotEl.hidden = true; el.querySelector('#lockResetWord').focus(); });
    el.querySelector('#lockResetBack').addEventListener('click', showPad);
    el.querySelector('#lockResetGo').addEventListener('click', () => {
      const w = el.querySelector('#lockResetWord').value.trim();
      if (w !== RESET_WORD) { el.querySelector('#lockResetWord').value = ''; el.querySelector('#lockResetWord').placeholder = `'${RESET_WORD}' 그대로 적어 주세요`; return; }
      clearPin();
      close(true);
      toast('잠금을 지웠어요. 기록은 그대로예요.');
    });
    document.addEventListener('keydown', e => {
      if (el.hidden || !resetBox.hidden) return;
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); back(); }
      else if (e.key === 'Escape' && mode !== 'unlock') close(false);
    });
  }
  function showPad() {
    resetBox.hidden = true;
    el.querySelector('#lockPad').hidden = false;
    forgotEl.hidden = mode !== 'unlock';
  }
  function drawDots() {
    dotsEl.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < entered.length));
  }
  function setMsg(t, bad) { msgEl.textContent = t || ''; msgEl.classList.toggle('bad', !!bad); }
  function shake() { dotsEl.classList.remove('shake'); void dotsEl.offsetWidth; dotsEl.classList.add('shake'); }

  function open(m, done) {
    if (!el) build();
    mode = m; onDone = done || null; entered = ''; firstPin = '';
    titleEl.textContent = m === 'unlock' ? '잠금 번호를 눌러 주세요' : m === 'verify' ? '지금 번호를 눌러 주세요' : '새 번호 4자리를 정해 주세요';
    cancelEl.style.visibility = m === 'unlock' ? 'hidden' : 'visible';
    setMsg(m === 'set' ? '숫자 4개. 잊으면 잠금만 지울 수 있어요.' : '');
    showPad();
    drawDots();
    el.hidden = false;
    document.documentElement.classList.add('locked');
    checkWait();
  }
  function close(ok) {
    if (!el) return;
    el.hidden = true;
    document.documentElement.classList.remove('locked');
    const cb = onDone; onDone = null;
    if (cb) cb(ok);
  }
  function waitLeft() { return Math.max(0, Number(ls.get(K_UNTIL) || 0) - Date.now()); }
  let waitTimer = null;
  function checkWait() {
    clearInterval(waitTimer);
    const tick = () => {
      const left = waitLeft();
      if (left > 0) setMsg(`여러 번 틀렸어요. ${Math.ceil(left / 1000)}초 뒤에 다시 해 주세요.`, true);
      else { clearInterval(waitTimer); if (msgEl.classList.contains('bad') && /초 뒤/.test(msgEl.textContent)) setMsg(''); }
    };
    if (waitLeft() > 0) { tick(); waitTimer = setInterval(tick, 1000); }
  }
  function back() { entered = entered.slice(0, -1); drawDots(); }
  function press(n) {
    if (mode !== 'set' && waitLeft() > 0) return;
    if (entered.length >= 4) return;
    entered += n; drawDots();
    if (entered.length === 4) setTimeout(submit, 120);
  }
  async function submit() {
    const pin = entered; entered = '';
    if (mode === 'set') {
      if (!firstPin) { firstPin = pin; titleEl.textContent = '한 번 더 눌러 주세요'; setMsg(''); drawDots(); return; }
      if (pin !== firstPin) { firstPin = ''; titleEl.textContent = '새 번호 4자리를 정해 주세요'; setMsg('두 번이 서로 달라요. 처음부터 다시 해 주세요.', true); shake(); drawDots(); return; }
      const salt = newSalt();
      ls.set(K_SALT, salt); ls.set(K_HASH, await hash(pin, salt));
      ls.del(K_FAIL); ls.del(K_UNTIL);
      close(true);
      toast('잠금을 켰어요. 다음에 열 때부터 번호를 물어요.');
      return;
    }
    const ok = (await hash(pin, ls.get(K_SALT) || '')) === ls.get(K_HASH);
    if (ok) { ls.del(K_FAIL); ls.del(K_UNTIL); drawDots(); close(true); return; }
    const fails = Number(ls.get(K_FAIL) || 0) + 1;
    shake(); drawDots();
    if (fails >= MAX_TRY) { ls.set(K_UNTIL, String(Date.now() + WAIT_MS)); ls.del(K_FAIL); checkWait(); }
    else { ls.set(K_FAIL, String(fails)); setMsg(`번호가 달라요. (${fails}/${MAX_TRY})`, true); }
  }
  function clearPin() { [K_HASH, K_SALT, K_FAIL, K_UNTIL].forEach(ls.del); renderSettings(); }
  function toast(t) { if (window.Archive && Archive.toast) Archive.toast(t); }

  // ───────── 설정 화면 ─────────
  function renderSettings() {
    const st = document.getElementById('lockState');
    if (!st) return;
    const on = enabled();
    st.textContent = on ? '켜짐 — 앱을 열 때, 5분 넘게 자리를 비웠다 돌아올 때 번호를 물어요.' : '꺼짐';
    document.getElementById('lockSet').textContent = on ? '번호 바꾸기' : '잠금 번호 정하기';
    document.getElementById('lockOff').hidden = !on;
  }
  function initSettings() {
    const set = document.getElementById('lockSet'), off = document.getElementById('lockOff');
    if (!set) return;
    set.addEventListener('click', () => {
      if (enabled()) open('verify', ok => { if (ok) setTimeout(() => open('set', renderSettings), 50); });
      else open('set', renderSettings);
    });
    off.addEventListener('click', () => open('verify', ok => { if (ok) { clearPin(); toast('잠금을 껐어요.'); } }));
    renderSettings();
  }

  // ───────── 시작 ─────────
  let hiddenAt = 0;
  function init() {
    initSettings();
    if (enabled()) open('unlock');
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (enabled() && hiddenAt && Date.now() - hiddenAt > RELOCK_MS && (!el || el.hidden)) open('unlock');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.Lock = { enabled, open, clear: clearPin, RELOCK_MS, _hiddenAt: v => { hiddenAt = v; } };
})();
