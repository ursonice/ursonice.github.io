# Woojae Joo — Developer Note

GitHub Pages로 운영하는 개인 기술 개발 블로그이자 포트폴리오입니다. 글과 About(이력)은 노션에서 작성하고, 정적 데이터(`data/notion-posts.json`)로 동기화해서 홈페이지에서 빠르게 보여주는 구조입니다. 방문자는 노션 페이지로 이동하지 않고 홈페이지 안에서 본문을 그대로 읽습니다.

프레임워크 없는 정적 사이트(바닐라 JS + CSS)이며, 현재 **글 187개 · 토픽 11개**(Kubernetes, AI/Deep Learning, Coding Test, Application, AI/Theory, Python, C/C++, Tools, ONNX-MLIR, Robotics, Reinforcement Learning)로 구성되어 있습니다. 페이지는 홈(`index.html`), 글(`post.html` → 정적 `/posts/<slug>/`), 토픽(`/topics/<slug>/`), 아카이브(`archive.html`), CV(`cv.html`), 404(`404.html`)로 나뉩니다.

## 주요 기능

현재 사이트에 적용되어 있는 기능 전체 목록입니다. 노션에 글만 쓰면 되도록 하면서, 읽기 경험·탐색·공유·SEO까지 챙기는 것을 목표로 했습니다.

### 콘텐츠 · 동기화

- **노션으로 글 작성** → 정적 JSON으로 동기화. 방문자는 사이트 안에서 본문을 그대로 읽습니다(노션 이동 없음).
- **실시간 반영** — 노션에서 추가/삭제/수정하면 약 1분 내 사이트에 반영됩니다(노션 웹훅 → Cloudflare Worker → `repository_dispatch`). 15분 cron은 안전망(fallback)입니다.
- **이미지 정적화** — 노션의 만료되는 이미지 URL 대신 `assets/notion/` 아래로 내려받아 저장합니다. HEIC은 JPEG로 변환하고(크롬·파이어폭스 호환), 폰 사진처럼 큰 이미지는 웹용(≤1600px)으로 축소합니다(`scripts/convert-heic.mjs`).
- **다양한 노션 블록 지원** — 문단·제목·리스트·체크리스트·인용·콜아웃·토글·코드(언어 라벨)·이미지(캡션)·표·다단(columns)·구분선·북마크/임베드, 그리고 **수식**(KaTeX).
- **RSS 피드**(`feed.xml`)와 **사이트맵**(`sitemap.xml`)을 매 동기화마다 자동 생성합니다.

### 홈 · 탐색

- **히어로** — "trade-off frontier" SVG 아트(인터랙티브 노드: Best for A / Balanced / Best for B).
- **글 목록** — 작성일 최신순 카드(카테고리 · 태그 · 요약 · 날짜). 필터가 없을 때는 가장 새 글이 두 칸짜리 큰 카드로 나옵니다.
- **토픽 필터** — 글이 많은 주제 7개를 한 줄 칩으로(글 수 표시). 전체 주제는 아래 `Browse by topic`에.
- **태그 필터** — 카드의 태그 칩을 누르면 해당 태그만 모아보기(`?tag=` URL 지원, 해제 버튼).
- **더 보기** — 처음 11개(큰 카드 1 + 10), 이후 12개씩(필터 시 초기화).
- **토픽별 모아보기** — `Browse by topic` + 정적 `/topics/<slug>/` 페이지(11개).
- **아카이브** — 모든 글을 연도별로 모아보기(`/archive.html`).
- **전체 검색** — 모든 페이지 헤더의 돋보기 버튼, ⌘K / Ctrl+K, `/`. 제목 · 요약 · 카테고리 · 태그 · **본문**에서 찾고, 제목에 있는 글이 먼저이고, 본문에서 찾은 글은 그 문장을 보여줍니다(방향키 · Enter · Esc). 본문 전체는 `data/search-text.json`에 있으며 검색창을 열 때만 내려받습니다.

### 글 페이지

- **목차(TOC) + 스크롤 스파이** — 현재 보고 있는 섹션을 자동 하이라이트하고 목차를 중앙에 맞춥니다.
- **직접 쓴 목차 연결** — 글에 "목차" 제목으로 적은 목록은 옆 목차에서 빼고, 링크가 없는 항목은 이름이 같거나 비슷한 제목에 자동으로 연결합니다.
- **모바일 목차** — 폰에서는 떠 있는 "목차" 버튼 → 바텀시트로 목차를 엽니다(스크롤 스파이 동기화). 버튼은 아래로 읽는 동안 비켜났다가 위로 올리면 다시 나옵니다.
- **글 안에서 검색** — 본문에서 일치하는 부분을 하이라이트하고 Enter로 순회.
- **읽기 진행률 바**(상단) + **맨 위로** 버튼.
- **글자 크기 조절**(작게 / 보통 / 크게, 저장됨).
- **코드 블록** — 문법 하이라이트(highlight.js) + 언어 라벨 + 줄 번호 + 복사 버튼, 라이트/다크 테마 대응.
- **Mermaid 다이어그램** 렌더링(테마 연동).
- **수식(KaTeX)** — 인라인 · 블록.
- **수식 · 그림 자동 번호** — 블록 수식에 `(1),(2)…`, 캡션이 있는 그림에 "그림 N." 자동 부여(캡션 없는 이미지는 그대로).
- **이미지 라이트박스** — 클릭하거나 Tab으로 골라 Enter를 누르면 전체화면으로 확대(Esc로 닫기).
- **이미지 설명** — 캡션이 없는 이미지는 들어 있는 부분의 이름으로 설명을 붙입니다("서론 부분의 그림 2", `scripts/lib/image-alt.mjs`).
- **본문 링크 정리** — 노션 안에서만 열리는 링크를 글 생성 때 고칩니다(`scripts/lib/body-links.mjs`). 다른 글로 가는 링크는 블로그 주소로 바꿉니다.
- **첨부 파일** — 노션의 파일 주소는 한 시간 뒤 만료되므로, 동기화할 때 20MB 이하 파일은 `assets/notion/<slug>/`에 복사해 바로 내려받게 하고 더 큰 파일은 이름과 크기만 보여줍니다(`scripts/sync-notion.mjs`의 `renderUpload`). **복사된 파일은 공개 저장소에 들어갑니다.**
- **제목 앵커(#)** — 섹션 링크 복사.
- **각주** — 부드러운 스크롤 + 잠깐 강조(각주가 있는 글에서만 동작).
- **브레드크럼** — 홈 › 카테고리.
- **관련 글** — 제목 · 첫머리 · 본문 전체에서 드문 단어를 많이 나누는 글 3개(`scripts/lib/related.mjs`, 글 생성 때 계산). 코딩 테스트는 가까운 주차를 추천합니다.
- **이전 / 다음 글** 네비게이션.
- **시리즈 박스** — 노션 `Series` 속성을 쓰면 연재 목차가 자동으로 표시됩니다.
- **저자 박스** — 사진 · 소개 · 프로필 링크.
- **공유 바** — 링크 복사 · X · LinkedIn · 카카오톡.
- **인용(Cite)** — BibTeX + 인용 문구를 모달에서 복사.
- **조회수** — Cloudflare Workers + D1 카운터(브라우저 세션당 1회 집계).
- **댓글(Giscus)** — GitHub Discussions 기반, 테마 동기화, "댓글로 이동" 플로팅 버튼.

### CV 페이지 (`/cv.html`)

- 노션 About 페이지 본문 + 프로필 카드(사진 · 이름 · GitHub/LinkedIn/Email).
- **Writing about** — 주제별 글 수를 보여주는 칩.
- **마지막 업데이트** — 노션 About 페이지의 수정일을 글래스 알약(pill)으로 표시.
- 글 수 · 토픽 수 통계.

### 디자인 · 공통 UX

- **리퀴드 글래스 헤더** + **슬라이딩 글래스 내비** — 현재 메뉴 항목으로 미끄러지는 프로스티드 캡슐(Apple dock 스타일).
- **다크 / 라이트 테마** — 토글 + 시스템 설정 따름, 깜빡임 없는 사전 적용, 선택값 저장.
- **키보드 단축키 + `?` 도움말** — ⌘K·`/`(검색), `T`(테마), `G`→`H`(홈), `Esc`(닫기).
- **hover 프리페치 + 페이지 전환 애니메이션(View Transitions)** — 글 링크에 마우스만 올려도 미리 로딩해 이동이 즉각적으로 느껴집니다.
- **인쇄 / PDF 스타일** 최적화.
- **반응형** 레이아웃 + 접근성(스킵 링크, ARIA, `prefers-reduced-motion` 존중).

### SEO · 성능 · 인프라

- **정적 per-post 페이지**(`/posts/<slug>/`) — JS를 실행하지 않는 링크 미리보기 스크래퍼(카카오톡 · 슬랙 등)를 위해 글마다 정확한 OG/Twitter 태그를 정적 `<head>`에 심습니다.
- **구조화 데이터(JSON-LD)** — `BlogPosting` + `BreadcrumbList`.
- **페이지별 메타** — description · canonical · Open Graph · Twitter Card.
- **OG 공유 카드** — 글마다 제목이 박힌 1200×630 카드를 빌드할 때 생성해 `og:image`로 사용(카카오톡 · 슬랙 · X 미리보기). 아래 "공유 카드(OG 이미지)" 참고.
- **PWA** — `manifest.json` + 서비스 워커(`sw.js`).
- **Google Analytics(GA4)** — 모든 페이지 `<head>`에 gtag.
- **필요한 글에만 라이브러리** — KaTeX는 수식이 있는 글, highlight.js는 코드가 있는 글에만 넣습니다(`scripts/gen-post-pages.mjs`).
- **이미지 레이아웃 안정화(CLS)** — 동기화 때 이미지 크기를 읽어 `<img>`에 `width`/`height`를 박아(`scripts/add-image-dims.mjs`) 로딩 중 화면 덜컹임을 없앱니다.
- **화면용 이미지 사본** — 100KB가 넘는 이미지는 폭 1648px 이하의 WebP 사본(`<이름>-web.webp`)을 옆에 만들어 글에 쓰고(`scripts/shrink-images.mjs`), 원본은 그대로 둡니다. 이미지를 눌러 크게 볼 때는 원본을 불러옵니다(4MB 이하, 화면용보다 클 때).
- **캐시 버스팅** — CSS/JS에 `?v=` 버전을 붙여 배포마다 갱신.

## 로컬 확인

```bash
npm run serve
```

브라우저에서 `http://localhost:4173`을 열면 됩니다. (`data/notion-posts.json`의 샘플 데이터로 미리 볼 수 있습니다.)

## Notion 연동

브라우저에서 노션 토큰을 직접 쓰지 않습니다. GitHub Actions가 서버 쪽에서 노션 API를 호출하고 결과 JSON과 이미지만 커밋합니다. 노션 파일 이미지는 만료 URL 대신 `assets/notion/` 아래로 내려받아 정적으로 저장합니다.

### 필요한 GitHub Secrets

- `NOTION_TOKEN`: 노션 integration token
- `NOTION_DATA_SOURCE_IDS`: 쉼표로 구분한 노션 data source ID 목록. 비워두면 `notion.sources.json`의 목록을 사용합니다.
- `NOTION_ABOUT_PAGE_ID`: About 섹션으로 보여줄 노션 페이지 ID. 비워두면 About 본문은 비어 있고 안내 문구가 표시됩니다.

### About(이력) 페이지 연결

1. 노션에서 자기소개 · 경력 · 학력 · 기술 스택을 정리한 페이지를 하나 만듭니다.
2. 그 페이지를 노션 integration과 공유합니다.
3. 페이지 URL 끝의 ID(32자리)를 `NOTION_ABOUT_PAGE_ID` secret에 넣거나, `notion.sources.json`의 `about.pageId`에 적습니다.
4. 다음 동기화부터 About 섹션 본문이 자동으로 채워집니다. 문단/제목/리스트/인용 등은 그대로 스타일이 적용됩니다.

### 옵션 환경 변수

- `NOTION_TITLE_PROPERTY`: 제목 속성명. 기본값 `이름`
- `NOTION_TAG_PROPERTY`: 태그 속성명. 기본값 `Tag`
- `NOTION_SUMMARY_PROPERTY`: 요약 속성명. 기본값 `Summary`
- `NOTION_SLUG_PROPERTY`: slug 속성명. 기본값 `Slug`
- `NOTION_STATUS_PROPERTY`: 공개 상태 속성명. 비워두면 전체 공개
- `NOTION_PUBLISHED_STATUS`: 공개 상태 값. 기본값 `Published`
- `NOTION_ASSET_DIR`: 노션 이미지 저장 위치. 기본값 `assets/notion`

## 처음 한 번 동기화하기 (로컬)

```bash
npm install                                # heic-convert, sharp (이미지 변환용)
export NOTION_TOKEN=ntn_여기에토큰          # 절대 커밋하지 마세요
export NOTION_ABOUT_PAGE_ID=...            # About 페이지가 있으면 (선택)
npm run build                              # 동기화 + 전체 페이지/피드/인덱스 생성 (CI와 동일)
npm run serve                              # http://localhost:4173 에서 확인
```

`npm run build`는 CI와 동일한 전체 파이프라인(동기화 → HEIC 변환 → 이미지 크기 주석 → 글/토픽/홈 페이지 생성 → feed/sitemap/posts-index 생성)을 돌립니다. `npm run sync:notion`은 첫 단계(데이터 동기화)만 실행하므로, 로컬에서 결과를 커밋할 거라면 반드시 `npm run build`를 쓰세요 — 그래야 생성물이 CI와 어긋나지 않습니다.

데이터소스의 속성 이름이 기본값(`이름`, `Tag`, `Summary`, `Slug`)과 다르면 위 "옵션 환경 변수"로 맞춰주세요. 결과물(`data/notion-posts.json`, `assets/notion/`)만 커밋하고 토큰은 커밋하지 않습니다.

## 동기화가 도는 방식

워크플로(`.github/workflows/sync-notion.yml`)는 세 가지로 실행됩니다.

1. `repository_dispatch` (type `notion-sync`) — **실시간**. 노션에서 글을 추가/삭제/수정하면 곧바로 실행됩니다(아래 설정 필요).
2. `schedule` (`*/15`) — **fallback**. GitHub의 cron은 정시 보장이 없는 best-effort라 실시간 용도로는 못 씁니다. 실시간 트리거가 빠뜨린 경우의 안전망입니다.
3. `workflow_dispatch` — Actions 탭에서 수동 실행.

## 실시간 동기화 (노션 → GitHub 즉시 반영)

Cloudflare Worker가 노션 이벤트의 서명을 확인한 후 GitHub에 `notion-sync` 이벤트만 전달합니다. GitHub가 204로 수락하면 성공을 반환합니다. 네트워크 오류나 전송 거절 시에는 503으로 응답해 노션이 재시도할 수 있게 합니다. 전송 기록은 Workers 로그, 실제 빌드는 GitHub Actions의 Sync Notion posts에서 확인합니다. 예약 실행은 웹훅과 독립적으로 동작합니다.

- Worker 코드는 `cloudflare/worker.mjs`, D1 테이블은 `cloudflare/schema.sql`에 있습니다. D1 바인딩 이름은 `DB`입니다.
- Worker의 Secret에는 이 저장소에만 Contents 쓰기 권한이 있는 `GITHUB_TOKEN`과 노션이 발급한 `NOTION_VERIFICATION_TOKEN`을 등록합니다. GitHub에서 노션 본문을 가져올 때 쓰는 `NOTION_TOKEN`은 이전처럼 GitHub Actions에만 둡니다.
- 새 구독을 설정할 때는 서명 키가 없는 Worker에서 D1의 `notion_setup`에 id 1, 만료 시각 `unixepoch()+600`인 행을 추가합니다. 10분 안에 노션에서 Worker의 `/notion` 경로로 인증을 요청하고, 이 행에 수신한 값이 노션 검증을 통과한 경우에만 Worker 서명 키로 지정합니다. 완료 또는 실패 직후 임시 행을 삭제합니다.
- `/views`는 게시글별 기존 조회수와 이전 후 누적값을 더해 응답합니다. 과거 데이터는 `legacy`에만 반영해 재이관이 가능하며 새 조회수는 `hits`에 누적됩니다. 프론트엔드 설정은 `assets/js/post.js`의 `VIEW_COUNTER_URL`입니다.
- `GET /health`는 Worker와 D1의 연결만 확인합니다. 웹훅 전송은 노션에서 글을 편집한 후 GitHub Actions에서 `repository_dispatch` 실행으로 확인합니다.

## 공유 카드(OG 이미지)

`scripts/lib/og.mjs`가 Pretendard와 sharp로 1200×630 PNG를 생성합니다. `scripts/gen-post-pages.mjs`가 글마다 `posts/<slug>/og.png`에 저장하고 제목과 카테고리에 따라 URL 버전을 갱신합니다. 카드 디자인을 변경할 때는 `og.mjs`의 캐시 버전도 올리세요.

## 지원하는 노션 블록

본문·제목·리스트·체크리스트(to-do)·인용·콜아웃·토글·코드(언어 라벨)·이미지(캡션)·표·다단(columns)·구분선·북마크/임베드·파일/영상 링크, 그리고 **수식**(인라인·블록)을 렌더링합니다. 수식은 글 페이지에서 KaTeX(CDN)로 표시되므로 표시에는 인터넷 연결이 필요합니다.

## 직접 바꾸기 쉬운 곳

- 이름·이메일·GitHub 링크: `index.html`의 `.profile-card`와 `.footer-links`
- 색/폰트/간격 등 디자인 토큰: `assets/css/styles.css` 상단의 `:root`
- 연결된 노션 데이터소스 목록: `notion.sources.json`
