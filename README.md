# 내 블로그

마크다운으로 글을 쓰면 정적 블로그 웹사이트로 바꿔 주는 프로젝트입니다.
프레임워크와 npm 패키지 없이 HTML, CSS, JavaScript(Node.js)만으로 만들었습니다.

- 블로그 주소: https://songsoyoung.github.io/01_my-blog/
- 깔끔하고 읽기 편한 디자인, 다크 모드, 모바일 화면 지원
- 형광펜 표시, 코드 색칠, 소개 페이지, RSS 피드, 사이트맵, 링크 공유용 대표 이미지
- 빌드 결과는 서버 없이 `dist/index.html`을 더블클릭해도 열립니다.

## 준비물

- [Node.js](https://nodejs.org) 20 이상 (설치 외에 `npm install` 같은 준비는 필요 없습니다)

## 자주 쓰는 명령

| 하고 싶은 일 | 명령 |
|---|---|
| 글을 쓰면서 미리보기 (저장하면 자동 새로고침) | `node build.js --watch` → http://localhost:3000 |
| 미리보기를 다른 포트로 | `node build.js --watch --port 4000` |
| 사이트 만들기 (`dist/`에 결과 생성) | `node build.js` |
| 테스트 | `node --test` |

미리보기는 터미널에서 `Ctrl+C`로 끕니다.

## 글 쓰기

### 1. 파일 만들기

`posts/` 폴더에 `날짜-주소이름.md` 형식으로 파일을 만듭니다.

```
posts/2026-12-20-my-first-trip.md   →   posts/my-first-trip.html
```

- 주소 이름에는 글자, 숫자, `-`, `_`만 쓸 수 있습니다. 영문 소문자와 `-`를 권장합니다.
- 파일 이름 앞의 날짜는 front matter에 `date`가 없을 때 글 날짜로 쓰입니다.

### 2. 글 정보(front matter) 쓰기

파일 맨 위에 `---`로 감싸서 씁니다.

```markdown
---
title: 첫 여행 기록
date: 2026-12-20
tags: [여행, 일상]
description: 목록과 링크 미리보기에 보일 한 줄 요약
---

여기부터 본문입니다.
```

| 항목 | 필수 | 설명 |
|---|---|---|
| `title` | 예 | 글 제목 |
| `date` | 아니요 | `YYYY-MM-DD`. 없으면 파일 이름의 날짜를 씁니다. |
| `tags` | 아니요 | `[태그1, 태그2]`. 태그마다 글 목록 페이지가 생깁니다. |
| `description` | 아니요 | 요약. 없으면 본문 첫 문단으로 만듭니다. |
| `draft` | 아니요 | `true`면 블로그에 나타나지 않습니다(초안). |
| `slug` | 아니요 | 주소 이름을 파일 이름과 다르게 정할 때 씁니다. |

> **주의:** 이 저장소는 공개(Public)입니다. `draft: true`인 글도 블로그 화면에는 나오지 않지만,
> 저장소에 올리면 원고 파일은 누구나 볼 수 있습니다. 공개하기 싫은 초안은 올리지 마세요.

### 3. 본문 쓰기

지원하는 문법은 [마크다운 작성 가이드](posts/2026-12-14-markdown-guide.md)에 모두 모아 두었습니다.
제목, 굵게·기울임·취소선, 형광펜, 링크, 이미지, 목록(중첩·체크박스), 인용문, 코드 블록, 표, 수평선을 쓸 수 있습니다.

- **형광펜:** `==중요한 부분==`처럼 씁니다. 영문이나 숫자 바로 뒤에서는 한 칸 띄워야 칠해집니다.
- **코드 색칠:** 코드 블록의 첫 줄에 언어 이름을 적습니다. 예: \`\`\`js

  | 언어 | 쓸 수 있는 이름 |
  |---|---|
  | JavaScript | `js`, `javascript` |
  | HTML | `html` |
  | CSS | `css` |
  | JSON | `json` |
  | PowerShell | `powershell`, `ps1` |
  | Bash | `bash`, `sh` |
  | Python | `python`, `py` |

  다른 언어를 적거나 비워 두면 한 가지 색으로 나옵니다.
- **이미지:** 파일을 `static/images/`에 넣고 `![설명](images/파일.png)`처럼 씁니다.
  글 페이지 위치에 맞게 경로는 빌드가 자동으로 맞춥니다.
- **다른 글 링크:** 원고 파일 이름으로 씁니다. 예: `[이전 글](2026-12-11-hello.md)`, `[소개](about.md)`
- 본문에 쓴 HTML 태그는 실행되지 않고 글자 그대로 보입니다.
- 각주, 수식, 참조식 링크(`[글][1]`)는 지원하지 않습니다.

### 4. 확인하고 올리기

1. `node build.js --watch`로 미리보기를 보면서 씁니다.
2. `node --test`를 실행해 실패(`fail`)가 0인지 확인합니다.
3. 저장소에 올립니다. 이미지를 추가했다면 `static/`도 함께 올립니다.

   ```
   git add posts/ static/
   git commit -m "새 글: 제목"
   git push
   ```

push하면 GitHub Actions가 테스트하고 빌드해서 1~2분 뒤 블로그에 반영합니다.
결과는 저장소의 [Actions](https://github.com/SongSoYoung/01_my-blog/actions) 탭에서 볼 수 있습니다.

## 소개 페이지 고치기

소개 글은 `pages/about.md`입니다. 고친 뒤 글과 같은 방법으로 올립니다(`git add pages/`).

`pages/`에 원고를 더 넣으면 `pages/links.md` → `links.html`처럼 페이지가 생기고, 모든 페이지의 꼬리말에 링크가 붙습니다.
글과 달리 날짜와 태그가 없고, 글 목록과 RSS에는 나오지 않습니다. `title`은 꼭 써야 합니다.

## RSS, 사이트맵, 대표 이미지

- **RSS (`rss.xml`):** 최근 글 10개의 제목과 요약이 들어갑니다. 꼬리말의 "RSS" 주소를 구독 앱에 넣으면 새 글을 받아 볼 수 있습니다.
- **사이트맵 (`sitemap.xml`):** 검색 엔진에 알려 줄 주소 목록입니다. 구글에 등록하는 방법은 [PLAN.md](PLAN.md)의 14-5절에 있습니다.
- **대표 이미지 (`static/images/og-image.png`):** 링크를 공유할 때 나오는 그림입니다(1200×630).
  글자가 그림에 들어 있으므로 블로그 이름을 바꾸면 그림도 새로 만들어야 합니다.

RSS와 사이트맵은 빌드할 때마다 새로 만들어집니다.

## 오류가 나면

빌드는 문제가 있는 **파일 이름과 줄 번호**를 알려 주고, 이전 `dist/`는 그대로 둡니다.

```
빌드 실패: 오류 2개 (dist/는 바뀌지 않았습니다)
  - posts/2026-12-20-trip.md: 'title'(제목)이 필요합니다.
  - posts/2026-12-21-memo.md: 날짜 '2026-12-32'가 올바르지 않습니다. 'YYYY-MM-DD' 형식으로 쓰세요.
```

미리보기 중에는 같은 내용이 브라우저 화면 아래에도 표시되고, 고쳐서 저장하면 사라집니다.
없는 이미지나 없는 글을 링크하면 `경고:`로 알려 주고 빌드는 계속됩니다. 다만 `node --test`가 실패하므로 고쳐야 배포됩니다.

## 설정 (`blog.config.json`)

| 항목 | 설명 |
|---|---|
| `title`, `description`, `author` | 블로그 이름, 소개, 꼬리말의 저자 이름 |
| `siteUrl` | 실제 블로그 주소. 링크 미리보기, 404 페이지, RSS, 사이트맵에 쓰입니다. 끝에 `/`를 붙입니다. |
| `ogImage` | 링크 공유용 대표 이미지. `static/` 안의 경로로 씁니다. |
| `language`, `locale` | 페이지 언어(`ko`), 링크 미리보기 언어(`ko_KR`) |
| `wordsPerMinute` | "읽는 데 약 N분" 계산 기준 (1분에 읽는 글자 수) |
| `postsDir`, `pagesDir`, `staticDir`, `templatesDir`, `outDir` | 폴더 이름 |
| `devPort` | 미리보기 포트 (기본 3000, 생략 가능) |

## 폴더 구조

```
01_my-blog/
├─ posts/              마크다운 원고
├─ pages/              소개 같은 고정 페이지 원고
├─ static/             그대로 복사되는 파일
│   ├─ css/style.css   디자인 (색은 맨 위 변수에서 바꿉니다)
│   ├─ js/theme.js     다크 모드 버튼
│   ├─ images/         글에 넣을 이미지
│   └─ favicon.svg     브라우저 탭 아이콘
├─ templates/          HTML 틀 (공통 틀, 홈, 글, 고정 페이지, 태그, 목록 항목, 404)
├─ src/                빌드 프로그램
│   ├─ markdown.js     마크다운 → HTML 변환기
│   ├─ highlight.js    코드 색칠
│   ├─ frontmatter.js  글 정보 읽기
│   ├─ template.js     HTML 틀 채우기
│   ├─ builder.js      빌드
│   ├─ feeds.js        RSS와 사이트맵
│   └─ devserver.js    미리보기 서버
├─ test/               테스트 (node --test)
│   └─ fixtures/       테스트용 원고·설정 사본 (지우면 테스트가 실패합니다)
├─ build.js            실행 진입점
├─ blog.config.json    블로그 설정
└─ dist/               빌드 결과 (자동 생성, Git에 올리지 않음)
```

## 디자인 바꾸기

- **색:** `static/css/style.css` 맨 위의 `--color-...` 변수를 바꿉니다.
  다크 모드 색은 바로 아래 두 블록에 같은 값으로 들어 있으니 함께 고칩니다.
- **본문 폭:** `--content-width` (기본 680px)
- **HTML 구조:** `templates/`의 파일. `{{이름}}`은 글자로, `{{{이름}}}`은 HTML 그대로 들어갑니다.
