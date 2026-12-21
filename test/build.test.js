'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build, BuildError } = require('../src/builder');

const PROJECT = path.resolve(__dirname, '..');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'my-blog-test-'));
}

/** 실제 템플릿과 테스트용 설정(test/fixtures/blog.config.json)을 복사한 임시 프로젝트에 원하는 글만 넣는다. */
function makeProject(posts, { images = [] } = {}) {
  const dir = tempDir();
  fs.cpSync(path.join(PROJECT, 'templates'), path.join(dir, 'templates'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'blog.config.json'), path.join(dir, 'blog.config.json'));
  fs.mkdirSync(path.join(dir, 'posts'));
  fs.mkdirSync(path.join(dir, 'static', 'images'), { recursive: true });
  const ogImage = path.join('static', 'images', 'og-image.png');
  fs.copyFileSync(path.join(__dirname, 'fixtures', ogImage), path.join(dir, ogImage));
  for (const [name, content] of Object.entries(posts)) fs.writeFileSync(path.join(dir, 'posts', name), content);
  for (const name of images) fs.writeFileSync(path.join(dir, 'static', 'images', name), '');
  return dir;
}

function listFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/**
 * 예시 글과 이미지 ·설정 사본(test/fixtures)과 실제 템플릿·static으로 빌드한다.
 * posts/의 글, static/의 이미지, 블로그 이름을 바꿔도 이 테스트들은 영향을 받지 않는다.
 */
function buildSample(t) {
  const dir = tempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ['templates', 'static']) {
    fs.cpSync(path.join(PROJECT, name), path.join(dir, name), { recursive: true });
  }
  for (const name of ['posts', 'pages', 'static']) {
    fs.cpSync(path.join(__dirname, 'fixtures', name), path.join(dir, name), { recursive: true });
  }
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'blog.config.json'), path.join(dir, 'blog.config.json'));
  const out = path.join(dir, 'dist');
  return { dir, out, result: build({ rootDir: dir, outDir: out }) };
}

/** 모든 HTML의 상대 링크와 이미지가 실제 파일을 가리키는지 검사해 깨진 것을 돌려준다. */
function findBrokenLinks(out) {
  const broken = [];
  for (const file of listFiles(out).filter((f) => f.endsWith('.html'))) {
    // 404.html의 <base href="/01_my-blog/">는 의도한 절대 경로이므로 검사에서 뺀다 (따로 테스트함)
    const html = fs.readFileSync(path.join(out, file), 'utf8').replace(/<base href="[^"]*">/, '');
    for (const [, url] of html.matchAll(/(?:href|src)="([^"]*)"/g)) {
      if (/^(https?:|mailto:|#)/.test(url)) continue;
      if (url.startsWith('/')) {
        broken.push(`${file}: 절대 경로 ${url} (file://에서 깨짐)`);
        continue;
      }
      // 404.html은 <base>로 사이트 최상위를 기준으로 삼는다
      const baseDir = file === '404.html' ? '' : path.dirname(file);
      const target = path.join(out, baseDir, decodeURI(url.split('#')[0]));
      if (!fs.existsSync(target)) broken.push(`${file}: ${url}`);
    }
  }
  return broken;
}

// ---------------------------------------------------------------------------
// 실제 posts/ 폴더: 글 개수와 내용에 상관없이 지켜야 할 것만 확인
// ---------------------------------------------------------------------------

test('실제 posts/: 오류와 경고 없이 빌드되고, 공개 글마다 페이지가 하나씩 생긴다', (t) => {
  const out = tempDir();
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const result = build({ rootDir: PROJECT, outDir: out });

  assert.deepEqual(result.warnings, []);
  const mdCount = fs.readdirSync(path.join(PROJECT, 'posts')).filter((f) => f.endsWith('.md')).length;
  assert.equal(result.posts + result.drafts, mdCount);

  const files = listFiles(out);
  for (const required of ['404.html', 'index.html', 'css/style.css', 'js/theme.js', 'favicon.svg']) {
    assert.ok(files.includes(required), `${required}가 있어야 한다`);
  }
  assert.equal(files.filter((f) => /^posts\/[^/]+\.html$/.test(f)).length, result.posts);
});

test('실제 posts/: 모든 링크와 이미지가 실제 파일을 가리킨다 (더블클릭으로 열리는지)', (t) => {
  const out = tempDir();
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  build({ rootDir: PROJECT, outDir: out });
  assert.deepEqual(findBrokenLinks(out), []);
});

// ---------------------------------------------------------------------------
// 예시 글 사본(test/fixtures/posts)으로 빌드
// ---------------------------------------------------------------------------

test('예시 글: 만들어지는 파일 목록', (t) => {
  const { dir, out, result } = buildSample(t);

  assert.equal(result.posts, 2);
  assert.equal(result.drafts, 1);
  assert.deepEqual(result.warnings, []);

  // static/의 파일은 늘거나 줄 수 있으므로 이름을 고정하지 않고, 빠짐없이 복사됐는지만 본다
  const files = listFiles(out);
  const staticFiles = listFiles(path.join(dir, 'static')).filter((f) => path.basename(f) !== '.gitkeep');
  assert.deepEqual(staticFiles.filter((f) => !files.includes(f)), [], 'static/의 모든 파일이 복사되어야 한다');
  assert.deepEqual(files.filter((f) => !staticFiles.includes(f)), [
    '404.html',
    'about.html',
    'index.html',
    'posts/hello.html',
    'posts/markdown-guide.html',
    'rss.xml',
    'sitemap.xml',
    'tags/마크다운.html',
    'tags/블로그.html',
    'tags/일상.html',
  ]);
});

test('예시 글: 초안 제외, 날짜 대체, 최신순, 경로 맞춤', (t) => {
  const { out } = buildSample(t);
  const read = (file) => fs.readFileSync(path.join(out, file), 'utf8');

  const index = read('index.html');
  assert.ok(!index.includes('초안'), '초안이 목록에 나오면 안 된다');
  assert.ok(index.indexOf('markdown-guide.html') < index.indexOf('hello.html'), '최신 글이 먼저');
  assert.match(index, /href="css\/style\.css"/);

  const guide = read('posts/markdown-guide.html');
  assert.match(guide, /<time datetime="2026-12-14">2026년 12월 14일<\/time>/, '파일 이름의 날짜');
  assert.match(guide, /<img src="\.\.\/images\/sample\.svg"/, '이미지 경로를 글 위치에 맞춤');
  assert.match(guide, /href="\.\.\/css\/style\.css"/);
  assert.match(guide, /<title>마크다운 작성 가이드 \| 내 블로그<\/title>/);
  assert.match(guide, /© \d{4} SongSY/);
});

test('다크 모드: 저장된 선택을 CSS보다 먼저 적용하고, 버튼과 스크립트가 있다', (t) => {
  const { out } = buildSample(t);
  for (const file of ['index.html', 'posts/hello.html', 'tags/일상.html']) {
    const html = fs.readFileSync(path.join(out, file), 'utf8');
    const headScript = html.indexOf("localStorage.getItem('theme')");
    const stylesheet = html.indexOf('rel="stylesheet"');
    assert.ok(headScript !== -1 && headScript < stylesheet, `${file}: 깜빡임 방지 스크립트가 CSS보다 앞에 있어야 한다`);
    assert.ok(headScript < html.indexOf('</head>'), `${file}: 깜빡임 방지 스크립트는 <head> 안에 있어야 한다`);
    assert.match(html, /<button class="theme-toggle" type="button"[^>]*hidden>/, `${file}: 버튼은 JS가 켤 때까지 숨김`);
    assert.match(html, /<script src="(\.\.\/)?js\/theme\.js" defer><\/script>/);
  }
});

test('링크 미리보기 메타 태그: 절대 주소, 글 정보, 한글 주소 인코딩', (t) => {
  const { out } = buildSample(t);
  const read = (file) => fs.readFileSync(path.join(out, file), 'utf8');
  const site = 'https://songsoyoung.github.io/01_my-blog/';

  const post = read('posts/hello.html');
  assert.match(post, new RegExp(`<link rel="canonical" href="${site}posts/hello\\.html">`));
  assert.match(post, /<meta property="og:title" content="첫 번째 글, 블로그를 시작합니다">/);
  assert.match(post, /<meta property="og:type" content="article">/);
  assert.match(post, /<meta property="og:description" content="Claude Code와 함께/);
  assert.match(post, /<meta property="article:published_time" content="2026-12-11">/);
  assert.match(post, /<meta property="article:tag" content="일상">/);
  assert.match(post, /<meta property="og:locale" content="ko_KR">/);

  const home = read('index.html');
  assert.match(home, new RegExp(`<meta property="og:url" content="${site}">`));
  assert.match(home, /<meta property="og:type" content="website">/);

  const tag = read('tags/일상.html');
  assert.match(tag, new RegExp(`<link rel="canonical" href="${site}tags/${encodeURIComponent('일상')}\\.html">`));
});

test('404 페이지: 사이트 최상위 기준 주소, 검색 제외, 홈 링크', (t) => {
  const { out } = buildSample(t);
  const html = fs.readFileSync(path.join(out, '404.html'), 'utf8');
  const base = html.indexOf('<base href="/01_my-blog/">');
  assert.ok(base !== -1 && base < html.indexOf('rel="stylesheet"'), '<base>는 CSS 링크보다 앞에 있어야 한다');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(!html.includes('rel="canonical"'));
  assert.match(html, /<a href="index\.html">← 홈으로 가기<\/a>/);
});

test('소개 페이지: 모든 페이지의 꼬리말에 링크가 있고, 글 목록에는 없다', (t) => {
  const { out } = buildSample(t);
  const read = (file) => fs.readFileSync(path.join(out, file), 'utf8');

  const about = read('about.html');
  assert.match(about, /<title>소개 \| 내 블로그<\/title>/);
  assert.match(about, /<h1 class="post-title">소개<\/h1>/);
  assert.match(about, /<link rel="canonical" href="https:\/\/songsoyoung\.github\.io\/01_my-blog\/about\.html">/);
  assert.match(about, /<a href="about\.html" aria-current="page">소개<\/a>/);
  for (const file of listFiles(out).filter((f) => f.endsWith('.html') && f !== 'about.html')) {
    const href = file.includes('/') ? '../about.html' : 'about.html';
    assert.ok(read(file).includes(`<a href="${href}">소개</a>`), `${file}: 꼬리말 링크`);
  }
  assert.ok(!/<main[\s\S]*about\.html[\s\S]*<\/main>/.test(read('index.html')), '글 목록에는 나오지 않는다');
});

test('고정 페이지: 글에서 링크, 초안 제외, 오류, 폴더가 없을 때', (t) => {
  const dir = makeProject({ '2026-01-01-a.md': '---\ntitle: A\n---\n[소개](about.md#링크)' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = (file) => fs.readFileSync(path.join(dir, 'dist', file), 'utf8');

  build({ rootDir: dir });
  assert.ok(!read('index.html').includes('about.html'), 'pages/가 없으면 소개 링크도 없다');

  const write = (name, text) => fs.writeFileSync(path.join(dir, 'pages', name), text);
  fs.mkdirSync(path.join(dir, 'pages'));
  write('about.md', '---\ntitle: 소개\n---\n첫 문단 [글](2026-01-01-a.md)');
  write('later.md', '---\ntitle: 나중에\ndraft: true\n---\n');
  assert.deepEqual(build({ rootDir: dir }).warnings, []);
  assert.match(read('posts/a.html'), /href="\.\.\/about\.html#링크"/);
  assert.match(read('about.html'), /href="posts\/a\.html"/);
  assert.match(read('about.html'), /<meta name="description" content="첫 문단 글">/);
  assert.ok(!fs.existsSync(path.join(dir, 'dist', 'later.html')) && !read('index.html').includes('나중에'));

  write('about.md', '본문만');
  write('index.md', '---\ntitle: 홈\n---\n');
  assert.throws(() => build({ rootDir: dir }), (error) => {
    assert.equal(error.errors.length, 2);
    assert.match(error.message, /pages\/about\.md: 'title'/);
    assert.match(error.message, /pages\/index\.md: 'index'/);
    return true;
  });
});

test('대표 이미지: 절대 주소와 크기, 설정이 없거나 파일이 없을 때', (t) => {
  const { out } = buildSample(t);
  for (const file of ['index.html', 'posts/hello.html', 'about.html']) {
    const html = fs.readFileSync(path.join(out, file), 'utf8');
    assert.match(html, /<meta property="og:image" content="https:\/\/songsoyoung\.github\.io\/01_my-blog\/images\/og-image\.png">/);
    assert.match(html, /<meta property="og:image:width" content="1200">\s*<meta property="og:image:height" content="630">/);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  }

  const dir = makeProject({ '2026-01-01-a.md': '---\ntitle: A\n---\n본문' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = () => fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
  fs.rmSync(path.join(dir, 'static/images/og-image.png'));
  assert.match(build({ rootDir: dir }).warnings.join(), /ogImage.*og-image\.png/);
  assert.ok(!read().includes('og:image'), '파일이 없으면 태그도 없다');

  const configFile = path.join(dir, 'blog.config.json');
  const { ogImage, ...config } = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  fs.writeFileSync(configFile, JSON.stringify(config));
  assert.deepEqual(build({ rootDir: dir }).warnings, []);
  assert.match(read(), /<meta name="twitter:card" content="summary">/);
});

test('RSS: 최근 글 10개, 최신순, 요약만, 초안 제외', (t) => {
  const posts = {};
  for (let d = 1; d <= 12; d++) {
    const day = String(d).padStart(2, '0');
    posts[`2026-01-${day}-p${day}.md`] = `---\ntitle: 글 ${d}\n---\n요약 ${d}\n\n본문의 두 번째 문단`;
  }
  posts['2026-02-01-한글.md'] = '---\ntitle: A & B <c>\ntags: [일상, 여행]\ndescription: "\'따옴표\' & 기호"\n---\n본문';
  posts['2026-03-01-x.md'] = '---\ntitle: 비밀 초안\ndraft: true\n---\n';
  const dir = makeProject(posts);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  build({ rootDir: dir });
  const rss = fs.readFileSync(path.join(dir, 'dist/rss.xml'), 'utf8');

  const titles = [...rss.matchAll(/<item>\s*<title>([^<]*)/g)].map((m) => m[1]);
  assert.deepEqual(titles, ['A &amp; B &lt;c&gt;', '글 12', '글 11', '글 10', '글 9', '글 8', '글 7', '글 6', '글 5', '글 4']);
  assert.ok(!rss.includes('두 번째 문단') && !rss.includes('비밀 초안'));
  assert.match(rss, /<description>요약 12<\/description>/);
  assert.match(rss, /<description>&#39;따옴표&#39; &amp; 기호<\/description>/);
  assert.match(rss, /<category>일상<\/category>\s*<category>여행<\/category>/);
  assert.match(rss, /<pubDate>Sun, 01 Feb 2026 00:00:00 \+0900<\/pubDate>/);
  const url = `https://songsoyoung.github.io/01_my-blog/posts/${encodeURIComponent('한글')}.html`;
  assert.ok(rss.includes(`<link>${url}</link>`));
});

test('사이트맵: 404를 뺀 모든 페이지가 대표 주소와 같다', (t) => {
  const { out } = buildSample(t);
  const read = (file) => fs.readFileSync(path.join(out, file), 'utf8');
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  const canonicals = listFiles(out)
    .filter((f) => f.endsWith('.html') && f !== '404.html')
    .map((f) => /<link rel="canonical" href="([^"]*)">/.exec(read(f))[1]);
  assert.deepEqual([...urls].sort(), canonicals.sort());
  assert.ok(urls.includes('https://songsoyoung.github.io/01_my-blog/'));

  assert.match(read('posts/hello.html'), /<link rel="alternate" type="application\/rss\+xml" title="내 블로그" href="\.\.\/rss\.xml">/);
  assert.match(read('index.html'), /<a href="rss\.xml">RSS<\/a>/);
});

test('siteUrl이 올바르지 않으면 오류, 없으면 절대 주소만 빠진다', (t) => {
  const dir = makeProject({ '2026-01-01-a.md': '---\ntitle: A\n---\n본문' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const configFile = path.join(dir, 'blog.config.json');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));

  fs.writeFileSync(configFile, JSON.stringify({ ...config, siteUrl: 'songsoyoung.github.io' }));
  assert.throws(() => build({ rootDir: dir }), /siteUrl/);

  fs.writeFileSync(configFile, JSON.stringify({ ...config, siteUrl: '' }));
  build({ rootDir: dir });
  const post = fs.readFileSync(path.join(dir, 'dist/posts/a.html'), 'utf8');
  assert.ok(!post.includes('og:url') && !post.includes('canonical'));
  assert.ok(!post.includes('rss.xml') && !fs.existsSync(path.join(dir, 'dist/rss.xml')) && !fs.existsSync(path.join(dir, 'dist/sitemap.xml')));
  assert.match(fs.readFileSync(path.join(dir, 'dist/404.html'), 'utf8'), /<base href="\/">/);
});

test('예시 글: 모든 링크와 이미지가 실제 파일을 가리킨다', (t) => {
  const { out } = buildSample(t);
  assert.deepEqual(findBrokenLinks(out), []);
});

// ---------------------------------------------------------------------------
// 규칙별 확인 (임시 프로젝트)
// ---------------------------------------------------------------------------

test('다른 글을 .md 파일 이름으로 링크하면 글 주소로 바뀐다', (t) => {
  const dir = makeProject({
    '2026-01-01-a.md': '---\ntitle: A\n---\n[B 보기](2026-01-02-b.md#끝)',
    '2026-01-02-b.md': '---\ntitle: B\n---\n본문',
  });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  build({ rootDir: dir });
  const a = fs.readFileSync(path.join(dir, 'dist/posts/a.html'), 'utf8');
  assert.match(a, /<a href="\.\.\/posts\/b\.html#끝">B 보기<\/a>/);
});

test('slug를 지정하면 그 이름으로 주소를 만든다', (t) => {
  const dir = makeProject({ '2026-01-01-긴-이름.md': '---\ntitle: A\nslug: short\n---\n본문' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  build({ rootDir: dir });
  assert.ok(fs.existsSync(path.join(dir, 'dist/posts/short.html')));
});

test('description이 없으면 첫 문단으로 요약을 만든다', (t) => {
  const dir = makeProject({ '2026-01-01-a.md': '---\ntitle: A\n---\n# 제목\n\n**첫** 문단입니다.\n\n둘째 문단' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  build({ rootDir: dir });
  const index = fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
  assert.match(index, /<p class="post-item-description">첫 문단입니다\.<\/p>/);
});

test('제목에 HTML 기호가 있어도 이스케이프한다', (t) => {
  const dir = makeProject({ '2026-01-01-a.md': '---\ntitle: "<b>A</b> & B"\n---\n본문' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  build({ rootDir: dir });
  const post = fs.readFileSync(path.join(dir, 'dist/posts/a.html'), 'utf8');
  assert.match(post, /<h1 class="post-title">&lt;b&gt;A&lt;\/b&gt; &amp; B<\/h1>/);
});

test('없는 이미지와 없는 글 링크는 경고로 알려 준다', (t) => {
  const dir = makeProject({ '2026-01-01-a.md': '---\ntitle: A\n---\n![x](images/none.png) [y](없는글.md)' });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = build({ rootDir: dir });
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings[0], /posts\/2026-01-01-a\.md: 이미지 'images\/none\.png'/);
  assert.match(result.warnings[1], /링크한 글 '없는글\.md'/);
});

// ---------------------------------------------------------------------------
// 오류
// ---------------------------------------------------------------------------

test('오류는 파일 이름과 함께 한꺼번에 알려 주고, dist는 그대로 둔다', (t) => {
  const dir = makeProject({
    'no-title.md': '---\ndate: 2026-01-01\n---\n본문',
    'no-date.md': '---\ntitle: 날짜 없음\n---\n본문',
    '2026-02-30-bad-date.md': '---\ntitle: 없는 날짜\n---\n본문',
    '2026-01-01-same.md': '---\ntitle: 하나\n---\n',
    '2026-01-02-same.md': '---\ntitle: 둘\n---\n',
    'broken.md': '---\ntitle: 닫는 줄 없음\n본문',
  });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sentinel = path.join(dir, 'dist', 'keep.txt');
  fs.mkdirSync(path.dirname(sentinel));
  fs.writeFileSync(sentinel, '이전 빌드');

  assert.throws(
    () => build({ rootDir: dir }),
    (error) => {
      assert.ok(error instanceof BuildError);
      const all = error.errors.join('\n');
      assert.match(all, /posts\/no-title\.md: 'title'/);
      assert.match(all, /posts\/no-date\.md: 'date'가 없습니다/);
      assert.match(all, /posts\/2026-02-30-bad-date\.md: 날짜 '2026-02-30'/);
      assert.match(all, /posts\/2026-01-02-same\.md: 주소 이름 'same'가 .*2026-01-01-same\.md/);
      assert.match(all, /posts\/broken\.md: .*닫는 '---'/);
      assert.equal(error.errors.length, 5);
      return true;
    }
  );
  assert.ok(fs.existsSync(sentinel), '오류가 나면 이전 dist가 남아 있어야 한다');
});

test('결과 폴더가 프로젝트 폴더나 원고 폴더와 겹치면 거부한다', (t) => {
  const dir = makeProject({});
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => build({ rootDir: dir, outDir: '.' }), /프로젝트 폴더/);
  assert.throws(() => build({ rootDir: dir, outDir: 'posts' }), /postsDir/);
  assert.ok(fs.existsSync(path.join(dir, 'posts')));
});

test('글이 하나도 없어도 빌드된다', (t) => {
  const dir = makeProject({});
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = build({ rootDir: dir });
  assert.equal(result.posts, 0);
  assert.match(fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8'), /아직 글이 없습니다/);
});
