/* 다이어리 표지와 오늘 페이지 머리 — 기록 데이터는 건드리지 않습니다. */
(function () {
  'use strict';
  const SEEN = 'coverDate';   // 오늘 표지를 이미 넘겼는지
  const PREF = 'coverPref';   // 'daily'(하루 첫 실행 때) | 'off'
  const WD = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const pad = n => String(n).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const $ = s => document.getElementById(s);
  const root = document.documentElement;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 시 무시 */ } }
  };

  function fillDay() {
    const d = new Date(), y = d.getFullYear();
    const doy = Math.round((Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    const total = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
    $('dayNum').textContent = d.getDate();
    $('dayCount').textContent = `올해 ${doy}번째 날 · ${total - doy}일 남음`;
    $('coverYear').textContent = y;
    $('coverDate').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}`;
  }

  let closing = 0;
  function show(focus) {
    clearTimeout(closing);
    $('cover').classList.remove('opening');
    root.classList.add('show-cover');
    $('book').inert = true;
    if (focus) $('coverOpen').focus({ preventScroll: true });
  }
  function done() {
    root.classList.remove('show-cover');
    $('cover').classList.remove('opening');
    $('book').inert = false;
  }
  function open() {
    if (!root.classList.contains('show-cover') || $('cover').classList.contains('opening')) return;
    store.set(SEEN, todayStr());
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    $('cover').classList.add('opening');
    closing = setTimeout(done, 720);
  }

  document.addEventListener('DOMContentLoaded', () => {
    fillDay();
    if (root.classList.contains('show-cover')) show();
    $('coverOpen').addEventListener('click', open);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') open(); });
    $('coverShow').addEventListener('click', () => show(true));
    const pref = $('coverPref');
    pref.checked = (store.get(PREF) || 'daily') === 'daily';
    pref.addEventListener('change', () => {
      store.set(PREF, pref.checked ? 'daily' : 'off');
      window.Archive && Archive.toast(pref.checked ? '하루 첫 실행 때 표지를 보여 줄게요' : '표지 없이 바로 열게요');
    });
  });
  window.Cover = { show, open };
})();
