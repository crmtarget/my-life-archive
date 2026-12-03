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
| dist/desk.js, desk.css | 픽셀 작업실과 고양이 모모 |
| dist/interview.js | 모모와 대화로 일기 쓰기 (기기 안에서만 동작, AI API 없음) |
| dist/style.css | 전체 디자인 |
| dist/sw.js, app.webmanifest, icon-* | 앱 설치(PWA)·오프라인 |
| tests/e2e.js | 가상 기록으로 핵심 흐름 41개 자동 검증 |
| tests/interview.js | 대화 일기 18개 자동 검증 |
| .github/workflows/pages.yml | main에 올리면 dist를 GitHub Pages로 배포 |

## 데이터 형식 (변경 금지)
- IndexedDB 이름 `my-life-journal`, 저장소 `entries`(키: date), `items`(키: id)
- entries: `date, title, body, mood, updated`
- items: `id, kind(task|work|idea|event), text, date, time, done, created, revision`
- JSON 백업: `{ "format": "my-life-journal", "version": 2, "entries": [...], "items": [...] }` (버전 1도 읽음)
- 복원 규칙: 같은 키가 없으면 추가, 내용이 같으면 건너뜀, 다르면 현재 기록 유지

## 검증
`node tests/e2e.js http://127.0.0.1:8080/` (Playwright 필요)

## 대화 일기 (1단계)
일기 탭 → **🐾 모모와 대화로 쓰기**. 그날의 완료·미완료 일, 일정, 아이디어를 보고 질문합니다.
답변을 이어 붙여 초안을 만들고, 직접 고친 뒤 본문에 넣어 저장합니다. 진행 중인 답변은 날짜별로 이 기기에 임시 보관됩니다.
**Claude용 질문 복사**는 클립보드에 복사만 하며, 자동 전송은 없습니다. **Claude 열기**로 claude.ai를 새 창에 엽니다(구독 범위, 추가 비용 없음).
2단계(앱 안에서 GPT 직접 호출)는 비용·전송 항목 승인 후 `makeQuestions`/`makeDraft`를 교체해 붙입니다.

## 배포 (GitHub Pages)
1. GitHub에서 빈 저장소 생성 → 이 폴더를 main으로 push
2. 저장소 Settings → Pages → Source: **GitHub Actions**
3. 주소: `https://<아이디>.github.io/<저장소>/` (앱 코드만 공개되고, 기록은 각자 브라우저에만 저장됨)
