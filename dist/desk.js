/* 마스코트 고양이 모모 — 작은 픽셀 스티커. 외부 이미지 없이 SVG로 그립니다. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const CAT = [
    '..k.......k...',
    '.kok.....kok..',
    '.kpok...kopk..',
    '.koookkkooook.',
    'kooooooooooook',
    'kooeoooooeoook',
    'kooooopoooook.',
    '.kooowwwwoook.',
    '.koowwwwwwook.',
    '.koowwwwwwook.',
    '.kowwokkowwok.',
    '..kkkk..kkkk..'
  ];
  const COLORS = { k: '#3a2a20', o: '#e39b55', p: '#f0a3a3', e: '#1f2a24', w: '#fbf3e4' };
  const TAIL = [[13, 9, 'k'], [13, 8, 'o'], [14, 8, 'k'], [14, 7, 'o'], [15, 7, 'k'], [14, 6, 'o'], [15, 6, 'k'], [14, 5, 'k'], [13, 7, 'k']];
  const LINES = {
    save: ['기록 완료! 냥', '잘 받아 적었어요', '하나 남겼다냥'],
    done: ['끝냈다! 최고냥', '하나 해치웠어요', '수고했어요'],
    forward: ['내일의 나에게 부탁!', '내일 다시 보자냥'],
    diary: ['오늘도 잘 썼어요', '일기 저장 완료냥'],
    import: ['기록을 잘 옮겼어요', '복원 완료냥'],
    hello: ['안녕, 나는 모모야', '오늘 뭐 했어?', '냐옹']
  };

  function px(parent, x, y, fill, cls) {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', 1); r.setAttribute('height', 1); r.setAttribute('fill', fill);
    if (cls) r.setAttribute('class', cls);
    parent.appendChild(r);
  }

  let parts = null, timer = 0;
  const Desk = {
    init(host) {
      if (!host) return;
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '-1 -1 18 14');
      svg.setAttribute('shape-rendering', 'crispEdges');
      svg.setAttribute('class', 'momo');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', '고양이 모모');
      CAT.forEach((row, y) => [...row].forEach((ch, x) => { if (COLORS[ch]) px(svg, x, y, COLORS[ch], ch === 'e' ? 'eye' : null); }));
      const tail = document.createElementNS(NS, 'g');
      tail.setAttribute('class', 'tail');
      TAIL.forEach(([x, y, ch]) => px(tail, x, y, COLORS[ch]));
      svg.appendChild(tail);
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'momo-btn'; btn.setAttribute('aria-label', '모모에게 인사하기');
      btn.appendChild(svg);
      btn.addEventListener('click', () => Desk.react('hello'));
      const bubble = document.createElement('div');
      bubble.className = 'bubble'; bubble.setAttribute('aria-hidden', 'true');
      host.append(btn, bubble);
      parts = { cat: svg, bubble };
    },
    react(type) {
      if (!parts) return;
      const list = LINES[type] || LINES.save;
      parts.bubble.textContent = list[Math.floor(Math.random() * list.length)];
      parts.bubble.classList.add('show');
      parts.cat.classList.remove('hop');
      void parts.cat.getBoundingClientRect();
      parts.cat.classList.add('hop');
      clearTimeout(timer);
      timer = setTimeout(() => { parts.bubble.classList.remove('show'); parts.cat.classList.remove('hop'); }, 2200);
    }
  };
  window.Desk = Desk;
})();
