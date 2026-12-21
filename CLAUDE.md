# My Blog 만들기

## 프로젝트 개요
`posts/` 폴더의 마크다운 파일을 정적 블로그 웹사이트로 변환하는 프로젝트입니다.
상세 계획과 결정 사항은 [PLAN.md](PLAN.md)에 있습니다.

- 작업 폴더: `D:\50_Claude\11_VSCode_Code\01_my-blog`
- 환경: Windows 11, VS Code, PowerShell
- 블로그 이름: 내 블로그 / 소개: 내 블로그 만들기 (Claude Code) / 저자: SongSY
- 저장소: https://github.com/SongSoYoung/01_my-blog (Public)
- 배포 주소: https://songsoyoung.github.io/01_my-blog/

## 작업 규칙
- 답변과 문서는 한국어로 작성합니다.
- 프레임워크와 npm 패키지를 쓰지 않습니다. HTML, CSS, JavaScript(Node.js 내장 모듈)만 사용합니다.
- 모든 링크와 리소스 경로는 상대 경로로 만듭니다. `dist/index.html`을 더블클릭해도(`file://`) 동작해야 합니다.
- push는 올라갈 파일을 사용자에게 보여 주고 확인을 받은 뒤 진행합니다.
- 작업은 PLAN.md의 단계 단위로 진행합니다. 한 단계를 마치면 결과를 보고하고, 사용자 확인을 받은 뒤에 다음 단계를 시작합니다.

## 기술 스택
- 빌드: Node.js 스크립트(`build.js`), 마크다운 변환기는 직접 구현
- 미리보기: `node build.js --watch` (내장 `http` 모듈 서버, 자동 새로고침)
- 배포: GitHub Actions → GitHub Pages (`dist/`는 Git에 올리지 않음)

## 폴더 구조
- `posts/`: 마크다운 원고
- `pages/`: 소개 같은 고정 페이지 원고
- `static/`: CSS, JS, 이미지
- `templates/`: HTML 틀
- `src/`: 마크다운 변환기, 코드 색칠, front matter 파서, 빌드, RSS·사이트맵, 미리보기 서버
- `test/`: 테스트 (`node --test`). `test/fixtures/`는 테스트용 사본이므로 지우지 않습니다.
- `dist/`: 빌드 결과물 (자동 생성)
