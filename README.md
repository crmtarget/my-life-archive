# 나의 인생 아카이브 (로컬 MVP)

브라우저 IndexedDB에만 저장하는 개인 기록실입니다. 서버·외부 서비스·외부 전송이 없습니다.

## 실행
- 가장 간단한 방법: `dist/index.html`을 Chrome·Edge로 더블클릭해서 엽니다. (이 방식에선 오프라인 설치 기능만 빠집니다)
- 휴대폰 설치·오프라인까지 쓰려면 `dist` 폴더를 HTTPS 정적 호스팅에 올립니다.
- PC에서 서버로 열기: `cd dist && python3 -m http.server 8080` → http://localhost:8080

## 파일
| 파일 | 역할 |
|---|---|
| dist/index.html | 화면 구조 |
| dist/app.js | 저장소(IndexedDB)·빠른 기록·목록·일기·달력·보관함·백업 |
| dist/desk.js | 고양이 모모 스티커 |
| dist/cover.js | 다이어리 표지 |
| dist/money.js | 돈 기록: 이달(투자금·목표·계좌별 투자·자산·배당·회고), 올해(목표·버킷리스트·보상·자산 그래프·리밸런싱), 노후(로드맵·3층 연금), 계좌·돈 관련 날 |
| dist/interview.js | 모모와 대화로 일기 쓰기 (기기 안에서만 동작, AI API 없음) |
| dist/style.css | 전체 디자인 |
| dist/sw.js, app.webmanifest, icon-* | 앱 설치(PWA)·오프라인 |
| tests/e2e.js | 가상 기록으로 핵심 흐름 48개 자동 검증 |
| tests/interview.js | 대화 일기 19개 자동 검증 |
| tests/cover.js | 표지 21개 자동 검증 |
| dist/lock.js | 간단 잠금 (4자리 번호, 해시로만 저장, 잊으면 잠금만 지움 — 기록은 그대로) |
| tests/money.js | 돈 기록 36개 자동 검증 (업그레이드·백업·복원 포함) |
| tests/longterm.js | 10년치 가상 일기 3,650편으로 오래 쓰는 경우 7개 검증 |
| tests/roundtrip.js | 빈 기록실 확인 + 가상 기록 백업 왕복 13개 검증 |
| tests/firstvisit.js | 처음 온 사람이 한 줄 저장하는 흐름 31개 검증 (휴대폰 3종) |
| tests/quality.js | 지난 해 오늘·기분 지도·연속 기록·오늘의 질문·백업 알림·입력 패널 접기 18개 검증 |
| tests/lock.js | 간단 잠금 23개 검증 |
| tests/moodstats.js | 기분 통계(분포·요일별 평균) 13개 검증 |
| docs/quality.md | Day One·Daylio 비교, 고칠 목록과 순서 |
| .github/workflows/pages.yml | main에 올리면 dist를 GitHub Pages로 배포 |

## 데이터 형식 (변경 금지)
- IndexedDB 이름 `my-life-journal`(버전 2), 저장소 `entries`(키: date), `items`(키: id), `money`(키: id, 버전 2에서 추가)
- entries: `date, title, body, mood, updated`
- items: `id, kind(task|work|idea|event), text, date, time, done, created, revision`
- money: `id`가 `profile`(계좌·돈 관련 날·노후), `year:YYYY`(올해), `month:YYYY-MM`(이달)인 문서. `kind`는 id 앞부분과 같음
- JSON 백업: `{ "format": "my-life-journal", "version": 2, "entries": [...], "items": [...], "money": [...] }` (money는 없어도 됨, 버전 1도 읽음)
- 복원 규칙: 같은 키가 없으면 추가, 내용이 같으면 건너뜀, 다르면 현재 기록 유지

## 검증
`node tests/e2e.js`, `node tests/interview.js`, `node tests/cover.js`, `node tests/money.js`, `node tests/longterm.js`, `node tests/roundtrip.js`, `node tests/firstvisit.js`, `node tests/quality.js`, `node tests/lock.js`, `node tests/moodstats.js` (주소 생략 시 http://127.0.0.1:8080/, Playwright 필요)

## 대화 일기 (1단계)
일기 탭 → **🐾 모모와 대화로 쓰기**. 그날의 완료·미완료 일, 일정, 아이디어를 보고 질문합니다.
답변을 이어 붙여 초안을 만들고, 직접 고친 뒤 본문에 넣어 저장합니다. 진행 중인 답변은 날짜별로 이 기기에 임시 보관됩니다.
**Claude용 질문 복사**는 클립보드에 복사만 하며, 자동 전송은 없습니다. **Claude 열기**로 claude.ai를 새 창에 엽니다(구독 범위, 추가 비용 없음).
2단계(앱 안에서 Claude API 직접 호출)는 비용·전송 항목 승인 후 `makeQuestions`/`makeDraft`를 교체해 붙입니다.

## 배포 (GitHub Pages)
1. GitHub에서 빈 저장소 생성 → 이 폴더를 main으로 push
2. 저장소 Settings → Pages → Source: **GitHub Actions**
3. 주소: `https://<아이디>.github.io/<저장소>/` (앱 코드만 공개되고, 기록은 각자 브라우저에만 저장됨)
