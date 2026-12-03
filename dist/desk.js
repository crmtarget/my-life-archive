/* 픽셀 작업실과 고양이 모모 — 외부 이미지 없이 SVG 사각형으로 그립니다. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const W = 128, H = 72;

  function svg(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function px(parent, x, y, w, h, fill, extra) {
    return svg('rect', Object.assign({ x, y, width: w, height: h, fill }, extra || {}), parent);
  }

  // 모모: 문자 하나가 픽셀 하나
  const CAT = [
    '..k.......k...',
    '.kok.....kok..',
    '.kpok...kopk..',
    '.koookkkooook.',
    'kooooooooooook',
    'kooeoooooeooo k',
    'kooooopoooook.',
    '.kooowwwwoook.',
    '.koowwwwwwook.',
    '.koowwwwwwook.',
    '.kowwokkowwok.',
    '..kkkk..kkkk..'
  ];
  const CAT_COLORS = { k: '#3a2a20', o: '#e39b55', p: '#f0a3a3', e: '#1f2a24', w: '#fbf3e4' };
  const TAIL = [[13, 9, 'k'], [13, 8, 'o'], [14, 8, 'k'], [14, 7, 'o'], [15, 7, 'k'], [14, 6, 'o'], [15, 6, 'k'], [14, 5, 'k'], [13, 7, 'k']];

  function hotspot(root, id, label, kind, draw) {
    const g = svg('g', { class: 'hot', id, tabindex: '0', role: 'button', 'aria-label': label, 'data-kind': kind }, root);
    const box = draw(g);
    svg('rect', { class: 'ring', x: box[0] - 1.5, y: box[1] - 1.5, width: box[2] + 3, height: box[3] + 3, rx: 1.5 }, g);
    return g;
  }

  function build(host) {
    const root = svg('svg', {
      viewBox: `0 0 ${W} ${H}`, class: 'room', role: 'img',
      'aria-label': '창문과 책상, 메모판이 있는 작은 픽셀 작업실과 주황색 고양이 모모',
      'shape-rendering': 'crispEdges', preserveAspectRatio: 'xMidYMid meet'
    });
    // 벽과 바닥
    px(root, 0, 0, W, 52, '#d7e5cf');
    for (let x = 4; x < W; x += 8) px(root, x, 0, 1, 51, '#cfdec6');
    px(root, 0, 51, W, 2, '#8fa883');
    px(root, 0, 53, W, 19, '#b5c9a3');
    px(root, 0, 59, W, 1, '#a7bc95');
    px(root, 0, 66, W, 1, '#a7bc95');
    for (let x = 10; x < W; x += 22) { px(root, x, 53, 1, 6, '#a7bc95'); px(root, x + 11, 60, 1, 6, '#a7bc95'); }

    // 창문과 화분
    px(root, 6, 8, 24, 22, '#6d8b70');
    px(root, 8, 10, 20, 18, '#e9f4ee');
    px(root, 9, 11, 7, 3, '#ffffff'); // 구름
    px(root, 17, 10, 1, 18, '#6d8b70');
    px(root, 8, 18, 20, 1, '#6d8b70');
    px(root, 5, 30, 26, 2, '#5c7a60');
    px(root, 21, 25, 5, 5, '#b46a4a');
    px(root, 22, 21, 1, 4, '#4f8a5b'); px(root, 24, 19, 1, 6, '#4f8a5b'); px(root, 20, 22, 2, 1, '#5fa06a'); px(root, 25, 20, 2, 1, '#5fa06a');

    // 벽 달력 → 일정
    hotspot(root, 'hot-cal', '달력: 일정 입력하기', 'event', g => {
      px(g, 36, 8, 14, 16, '#fbfbf6');
      px(g, 36, 8, 14, 4, '#c86b5a');
      px(g, 39, 7, 1, 2, '#3a3a3a'); px(g, 46, 7, 1, 2, '#3a3a3a');
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) px(g, 38 + c * 3, 14 + r * 3, 2, 2, r === 1 && c === 2 ? '#c86b5a' : '#c9d6c3');
      return [36, 7, 14, 17];
    });

    // 메모판 → 아이디어
    hotspot(root, 'hot-notes', '메모지: 아이디어 적기', 'idea', g => {
      px(g, 80, 7, 38, 24, '#8b6b47');
      px(g, 81, 8, 36, 22, '#c9a77a');
      px(g, 84, 11, 9, 9, '#f6e7a1'); px(g, 88, 10, 1, 2, '#c0463a');
      px(g, 96, 14, 9, 9, '#f4c9bd'); px(g, 100, 13, 1, 2, '#2f6b4d');
      px(g, 107, 10, 8, 9, '#cdebdd'); px(g, 110, 9, 1, 2, '#3a5f8f');
      px(g, 85, 13, 6, 1, '#b9a55a'); px(g, 85, 15, 5, 1, '#b9a55a');
      px(g, 97, 16, 6, 1, '#c99a8c'); px(g, 97, 18, 4, 1, '#c99a8c');
      px(g, 108, 12, 5, 1, '#8fbfa8');
      px(g, 86, 23, 7, 5, '#fbfbf6'); px(g, 87, 24, 5, 1, '#c9d6c3');
      return [80, 7, 38, 24];
    });

    // 책상
    px(root, 32, 40, 62, 3, '#8a6646');
    px(root, 32, 43, 62, 1, '#6f5036');
    px(root, 34, 44, 3, 14, '#6f5036');
    px(root, 89, 44, 3, 14, '#6f5036');
    px(root, 72, 44, 15, 8, '#7d5c3f'); px(root, 78, 47, 3, 1, '#d7b98c');
    // 의자
    px(root, 50, 44, 14, 3, '#3f6a55'); px(root, 52, 47, 2, 10, '#33584a'); px(root, 60, 47, 2, 10, '#33584a');

    // 컴퓨터 → 업무
    hotspot(root, 'hot-pc', '컴퓨터: 주요 업무 기록하기', 'work', g => {
      px(g, 40, 22, 26, 16, '#2e4a3b');
      px(g, 42, 24, 22, 12, '#9fd8b8');
      const scr = svg('g', { class: 'screen' }, g);
      px(scr, 44, 26, 12, 1, '#4f9a73'); px(scr, 44, 28, 16, 1, '#4f9a73'); px(scr, 44, 30, 9, 1, '#4f9a73'); px(scr, 44, 32, 13, 1, '#4f9a73');
      px(g, 61, 33, 1, 2, '#1f3a2c', { class: 'cursor' });
      px(g, 51, 38, 4, 2, '#2e4a3b');
      px(g, 42, 39, 22, 1, '#cfd8cc');
      return [40, 22, 26, 18];
    });

    // 클립보드 → 할 일
    hotspot(root, 'hot-todo', '클립보드: 할 일 적기', 'task', g => {
      px(g, 70, 30, 10, 10, '#b08a5c');
      px(g, 71, 31, 8, 9, '#fbfbf6');
      px(g, 73, 29, 4, 2, '#7a7a7a');
      px(g, 72, 33, 1, 1, '#2f6b4d'); px(g, 74, 33, 4, 1, '#9aa79c');
      px(g, 72, 35, 1, 1, '#2f6b4d'); px(g, 74, 35, 3, 1, '#9aa79c');
      px(g, 72, 37, 1, 1, '#c9d6c3'); px(g, 74, 37, 4, 1, '#9aa79c');
      return [70, 29, 10, 11];
    });
    // 머그컵
    px(root, 82, 35, 4, 5, '#f2efe6'); px(root, 86, 36, 1, 2, '#f2efe6'); px(root, 83, 36, 2, 1, '#6f5036');

    // 러그
    px(root, 94, 61, 32, 4, '#9fb7a8'); px(root, 96, 62, 28, 2, '#8eaa99');

    // 모모
    const cat = svg('g', { class: 'momo', id: 'momo' }, root);
    const body = svg('g', { transform: 'translate(102 50)' }, cat);
    CAT.forEach((row, y) => {
      [...row.replace(/ /g, '')].forEach((ch, x) => {
        if (CAT_COLORS[ch]) px(body, x, y, 1, 1, CAT_COLORS[ch], ch === 'e' ? { class: 'eye' } : null);
      });
    });
    const tail = svg('g', { class: 'tail' }, body);
    TAIL.forEach(([x, y, ch]) => px(tail, x, y, 1, 1, CAT_COLORS[ch]));

    host.appendChild(root);
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.setAttribute('aria-hidden', 'true');
    host.appendChild(bubble);
    return { root, cat, bubble };
  }

  const LINES = {
    save: ['기록 완료! 냥', '잘 받아 적었어요', '하나 남겼다냥', '좋은 메모예요!'],
    done: ['끝냈다! 최고냥', '하나 해치웠어요', '수고했어요 🐾', '체크 완료!'],
    diary: ['오늘도 잘 썼어요', '일기 저장 완료냥'],
    import: ['기록을 잘 옮겼어요', '복원 완료냥'],
    hello: ['안녕, 나는 모모야', '오늘 뭐 했어?', '냐옹']
  };

  let parts = null, timer = 0;
  const Desk = {
    init(host, onPick) {
      if (!host) return;
      parts = build(host);
      parts.root.querySelectorAll('.hot').forEach(g => {
        const pick = () => onPick && onPick(g.dataset.kind);
        g.addEventListener('click', pick);
        g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      });
      parts.cat.addEventListener('click', () => Desk.react('hello'));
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
