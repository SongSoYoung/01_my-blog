'use strict';

/**
 * 블로그 빌드
 *
 *   posts/*.md  ─┐
 *   pages/*.md  ─┤
 *   templates/  ─┼─▶  dist/index.html            (글 목록)
 *   static/     ─┘    dist/posts/<slug>.html     (글)
 *                     dist/tags/<태그>.html       (태그별 목록)
 *                     dist/<파일 이름>.html       (소개 같은 고정 페이지)
 *                     dist/rss.xml, sitemap.xml  (siteUrl이 있을 때)
 *                     dist/css, js, images ...   (static/ 복사)
 *
 * 원칙
 *   - 모든 경로는 상대 경로다. dist/index.html을 더블클릭해도(file://) 동작해야 한다.
 *   - 오류가 하나라도 있으면 dist/를 건드리지 않고, 모든 오류를 한꺼번에 알려 준다.
 *   - 외부 패키지를 쓰지 않는다.
 */

const fs = require('node:fs');
const path = require('node:path');
const { parseFrontMatter } = require('./frontmatter');
const { renderMarkdown, escapeHtml } = require('./markdown');
const { renderTemplate } = require('./template');
const { renderRss, renderSitemap, absoluteUrl } = require('./feeds');

const TEMPLATE_NAMES = ['base', 'index', 'post', 'page', 'tag', 'post-item', '404'];
const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})-(.+)$/;
const SLUG_PATTERN = /^[\p{L}\p{N}_-]+$/u;
const DESCRIPTION_LENGTH = 120;

class BuildError extends Error {
  constructor(errors) {
    super(errors.join('\n'));
    this.name = 'BuildError';
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------
// 작은 도구들
// ---------------------------------------------------------------------------

const toPosix = (p) => p.split(path.sep).join('/');

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function formatDate(value) {
  const [y, m, d] = value.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/** 태그 이름 → 파일 이름. Windows에서 파일 이름에 못 쓰는 글자와 URL에 곤란한 글자를 뺀다. */
function tagSlug(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|#%&{}$!'@+`=^[\]()~,;.]/g, '')
    .replace(/\s+/g, '-');
}

function htmlToText(html) {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text, length) {
  const chars = Array.from(text);
  return chars.length <= length ? text : `${chars.slice(0, length).join('').trimEnd()}…`;
}

/** description이 없을 때 쓸 요약: 첫 문단 */
function summarize(html) {
  const firstParagraph = /<p>([\s\S]*?)<\/p>/.exec(html);
  return truncate(htmlToText(firstParagraph ? firstParagraph[1] : html), DESCRIPTION_LENGTH);
}

// ---------------------------------------------------------------------------
// 설정과 템플릿
// ---------------------------------------------------------------------------

function loadConfig(rootDir) {
  const file = path.join(rootDir, 'blog.config.json');
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new BuildError([`blog.config.json을 읽을 수 없습니다: ${error.message}`]);
  }
  config = {
    language: 'ko',
    locale: 'ko_KR',
    description: '',
    siteUrl: '',
    ogImage: '',
    postsDir: 'posts',
    pagesDir: 'pages',
    staticDir: 'static',
    templatesDir: 'templates',
    outDir: 'dist',
    wordsPerMinute: 500,
    ...config,
  };
  const missing = ['title', 'author'].filter((key) => !config[key]);
  if (missing.length) {
    throw new BuildError(missing.map((key) => `blog.config.json: '${key}' 값이 필요합니다.`));
  }

  // siteUrl: 링크 미리보기용 절대 주소와 404 페이지의 기준 경로를 만든다. 없으면 그 기능만 빠진다.
  config.basePath = '/';
  if (config.siteUrl) {
    let url;
    try {
      url = new URL(config.siteUrl);
    } catch {
      throw new BuildError([`blog.config.json: siteUrl '${config.siteUrl}'이 올바른 주소가 아닙니다.`]);
    }
    if (!/^https?:$/.test(url.protocol)) {
      throw new BuildError([`blog.config.json: siteUrl은 http:// 또는 https://로 시작해야 합니다.`]);
    }
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    config.siteUrl = url.href;
    config.basePath = url.pathname;
  }
  return config;
}

function loadTemplates(dir, rootDir, errors) {
  const templates = {};
  for (const name of TEMPLATE_NAMES) {
    const file = path.join(dir, `${name}.html`);
    try {
      templates[name] = fs.readFileSync(file, 'utf8');
    } catch {
      errors.push(`템플릿 파일이 없습니다: ${toPosix(path.relative(rootDir, file))}`);
    }
  }
  return templates;
}

/**
 * 링크 미리보기에 쓸 대표 이미지(blog.config.json의 ogImage, static/ 기준 경로)를 확인한다.
 * PNG면 크기도 읽는다. 크기를 알려 주면 처음 공유할 때도 그림이 바로 나온다.
 */
function loadOgImage(config, staticDir, warnings) {
  if (!config.ogImage || !config.siteUrl) return null;
  const file = path.join(staticDir, config.ogImage);
  if (!fs.existsSync(file)) {
    warnings.push(`blog.config.json: 대표 이미지(ogImage) '${config.ogImage}'가 static/ 폴더에 없습니다.`);
    return null;
  }
  const image = { url: absoluteUrl(config, config.ogImage) };
  const head = fs.readFileSync(file).subarray(0, 24);
  if (head.length === 24 && head.toString('latin1', 1, 4) === 'PNG') {
    image.width = head.readUInt32BE(16);
    image.height = head.readUInt32BE(20);
  }
  return image;
}

/** dist를 지우기 전에, 지우면 안 되는 폴더가 아닌지 확인한다. */
function checkOutDir(rootDir, outDir, config) {
  const inside = (parent, child) => child === parent || child.startsWith(parent + path.sep);
  if (inside(outDir, rootDir)) {
    throw new BuildError([`outDir(${config.outDir})가 프로젝트 폴더 자신이거나 그 상위 폴더입니다.`]);
  }
  for (const key of ['postsDir', 'pagesDir', 'staticDir', 'templatesDir']) {
    const dir = path.resolve(rootDir, config[key]);
    if (inside(outDir, dir) || inside(dir, outDir)) {
      throw new BuildError([`outDir(${config.outDir})가 ${key}(${config[key]}) 폴더와 겹칩니다.`]);
    }
  }
}

// ---------------------------------------------------------------------------
// 글 읽기
// ---------------------------------------------------------------------------

function readPosts(postsDir, rootDir, errors) {
  let names;
  try {
    names = fs.readdirSync(postsDir).filter((name) => name.toLowerCase().endsWith('.md')).sort();
  } catch {
    errors.push(`글 폴더가 없습니다: ${toPosix(path.relative(rootDir, postsDir))}`);
    return { posts: [], drafts: 0 };
  }

  const posts = [];
  let drafts = 0;

  for (const fileName of names) {
    const file = path.join(postsDir, fileName);
    const label = toPosix(path.relative(rootDir, file));
    const fileErrors = [];

    let data;
    let body;
    try {
      ({ data, body } = parseFrontMatter(fs.readFileSync(file, 'utf8'), label));
    } catch (error) {
      errors.push(error.message);
      continue;
    }

    if (data.draft === true) {
      drafts++;
      continue;
    }

    const baseName = fileName.slice(0, -3);
    const prefix = DATE_PREFIX.exec(baseName);

    const title = typeof data.title === 'string' ? data.title.trim() : '';
    if (!title) fileErrors.push(`${label}: 'title'(제목)이 필요합니다.`);

    const date = data.date ?? (prefix ? prefix[1] : null);
    if (!date) {
      fileErrors.push(`${label}: 'date'가 없습니다. front matter에 'date: 2026-12-11'처럼 쓰거나, 파일 이름을 날짜로 시작하세요.`);
    } else if (!isValidDate(String(date))) {
      fileErrors.push(`${label}: 날짜 '${date}'가 올바르지 않습니다. 'YYYY-MM-DD' 형식으로 쓰세요.`);
    }

    const slug = data.slug ? String(data.slug).trim() : prefix ? prefix[2] : baseName;
    if (!SLUG_PATTERN.test(slug)) {
      fileErrors.push(`${label}: 주소 이름(slug) '${slug}'에는 글자, 숫자, '-', '_'만 쓸 수 있습니다.`);
    }

    let tags = data.tags ?? [];
    if (!Array.isArray(tags)) tags = [String(tags)];
    const seenTags = new Set();
    tags = tags
      .map((name) => String(name).trim())
      .filter((name) => name !== '')
      .map((name) => ({ name, slug: tagSlug(name) }))
      .filter((tag) => {
        if (!tag.slug) {
          fileErrors.push(`${label}: 태그 '${tag.name}'로는 주소를 만들 수 없습니다.`);
          return false;
        }
        if (seenTags.has(tag.slug)) return false;
        seenTags.add(tag.slug);
        return true;
      });

    if (fileErrors.length) {
      errors.push(...fileErrors);
      continue;
    }

    posts.push({
      fileName,
      label,
      title,
      date: String(date),
      slug,
      tags,
      description: typeof data.description === 'string' ? data.description.trim() : '',
      body,
    });
  }

  // 주소가 겹치는 글
  const bySlug = new Map();
  for (const post of posts) {
    if (bySlug.has(post.slug)) {
      errors.push(`${post.label}: 주소 이름 '${post.slug}'가 ${bySlug.get(post.slug).label}과 겹칩니다. front matter에 'slug:'를 지정하세요.`);
    } else {
      bySlug.set(post.slug, post);
    }
  }

  return { posts, drafts };
}

/**
 * 고정 페이지(pages/about.md → about.html)를 파일 이름순으로 읽는다. 폴더가 없으면 페이지도 없다.
 * 글이 아니므로 날짜와 태그가 없고, 글 목록에 나오지 않는다. 꼬리말에 링크가 생긴다.
 */
function readPages(pagesDir, rootDir, errors) {
  if (!fs.existsSync(pagesDir)) return [];
  const sitePages = [];
  for (const fileName of fs.readdirSync(pagesDir).filter((name) => name.toLowerCase().endsWith('.md')).sort()) {
    const file = path.join(pagesDir, fileName);
    const label = toPosix(path.relative(rootDir, file));
    let data;
    let body;
    try {
      ({ data, body } = parseFrontMatter(fs.readFileSync(file, 'utf8'), label));
    } catch (error) {
      errors.push(error.message);
      continue;
    }
    if (data.draft === true) continue;

    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const slug = fileName.slice(0, -3);
    if (!title) errors.push(`${label}: 'title'(제목)이 필요합니다.`);
    if (!SLUG_PATTERN.test(slug)) {
      errors.push(`${label}: 파일 이름에는 글자, 숫자, '-', '_'만 쓸 수 있습니다.`);
    } else if (['index', '404'].includes(slug.toLowerCase())) {
      errors.push(`${label}: '${slug}'는 블로그가 이미 쓰는 이름입니다. 파일 이름을 바꾸세요.`);
    }
    const description = typeof data.description === 'string' ? data.description.trim() : '';
    sitePages.push({ fileName, label, title, slug, description, body });
  }
  return sitePages;
}

// ---------------------------------------------------------------------------
// 경로 맞추기
// ---------------------------------------------------------------------------

/**
 * 글 안의 링크·이미지 주소를 페이지 위치에 맞게 바꾼다.
 *   images/a.png, /images/a.png  → ../images/a.png   (사이트 기준 경로)
 *   2026-12-11-hello.md          → ../posts/hello.html (다른 글 링크)
 *   about.md                     → ../about.html       (고정 페이지 링크)
 *   ./x, ../x, #id, https://...   → 그대로
 */
function makeUrlResolver({ root, post, linkTargets, staticDir, warnings }) {
  return (url, kind) => {
    if (!url || url.startsWith('#') || url.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
    if (url.startsWith('./') || url.startsWith('../')) return url;

    const [, rawPath, suffix] = /^([^?#]*)(.*)$/.exec(url.startsWith('/') ? url.slice(1) : url);

    if (kind === 'link' && rawPath.toLowerCase().endsWith('.md')) {
      const target = linkTargets.get(path.posix.basename(rawPath));
      if (target) return root + target + suffix;
      warnings.push(`${post.label}: 링크한 글 '${url}'을 찾을 수 없습니다. (초안이거나 파일 이름이 다를 수 있어요)`);
      return url;
    }

    if (kind === 'image') {
      let decoded = rawPath;
      try {
        decoded = decodeURI(rawPath);
      } catch {
        /* 잘못된 % 인코딩은 그대로 둔다 */
      }
      if (!fs.existsSync(path.join(staticDir, decoded))) {
        warnings.push(`${post.label}: 이미지 '${url}'가 static/ 폴더에 없습니다.`);
      }
    }
    return root + rawPath + suffix;
  };
}

// ---------------------------------------------------------------------------
// 페이지 만들기
// ---------------------------------------------------------------------------

function renderTags(tags, root) {
  if (!tags.length) return '';
  const items = tags
    .map((tag) => `<li><a class="tag" href="${escapeHtml(`${root}tags/${tag.slug}.html`)}">#${escapeHtml(tag.name)}</a></li>`)
    .join('');
  return `<ul class="tag-list" aria-label="태그">${items}</ul>`;
}

function renderPostList(posts, root, templates) {
  if (!posts.length) return '<p class="empty">아직 글이 없습니다.</p>';
  const items = posts.map((post) =>
    renderTemplate(
      templates['post-item'],
      {
        url: `${root}posts/${post.slug}.html`,
        title: post.title,
        date: post.date,
        dateText: formatDate(post.date),
        readingTime: post.readingTime,
        description: post.description,
        tagsHtml: renderTags(post.tags, root),
      },
      'templates/post-item.html'
    )
  );
  return `<ul class="post-list">\n${items.join('\n')}\n</ul>`;
}

function renderPostNav(newer, older, root) {
  if (!newer && !older) return '';
  const link = (post, cls, label, rel) =>
    post
      ? `<a class="${cls}" href="${escapeHtml(`${root}posts/${post.slug}.html`)}" rel="${rel}">` +
        `<span class="post-nav-label">${label}</span>` +
        `<span class="post-nav-title">${escapeHtml(post.title)}</span></a>`
      : '<span></span>';
  return (
    '<nav class="post-nav" aria-label="이전 글과 다음 글">\n' +
    `${link(older, 'post-nav-prev', '← 이전 글', 'prev')}\n` +
    `${link(newer, 'post-nav-next', '다음 글 →', 'next')}\n` +
    '</nav>'
  );
}

/** 꼬리말의 고정 페이지와 RSS 링크 */
function renderFooterNav(config, sitePages, root, currentFile) {
  const links = sitePages.map((page) => {
    const file = `${page.slug}.html`;
    const current = file === currentFile ? ' aria-current="page"' : '';
    return `<a href="${escapeHtml(root + file)}"${current}>${escapeHtml(page.title)}</a>`;
  });
  if (config.siteUrl) links.push(`<a href="${root}rss.xml">RSS</a>`);
  if (!links.length) return '';
  return `<nav class="footer-nav" aria-label="꼬리말 메뉴">${links.join('')}</nav>`;
}

/**
 * 링크 미리보기(카카오톡, 슬랙, 페이스북 등)와 검색 엔진용 메타 태그.
 * 미리보기 서비스는 절대 주소가 필요하므로 blog.config.json의 siteUrl을 쓴다.
 */
function renderMetaTags(config, { file, title, description, type, published, tags = [], noindex = false, image = null }) {
  const tag = (attr, key, value) => `<meta ${attr}="${key}" content="${escapeHtml(value)}">`;
  const lines = [];
  const url = config.siteUrl && !noindex ? absoluteUrl(config, file) : '';

  if (noindex) lines.push('<meta name="robots" content="noindex">');
  if (url) lines.push(`<link rel="canonical" href="${escapeHtml(url)}">`);
  lines.push(tag('property', 'og:site_name', config.title));
  lines.push(tag('property', 'og:title', title));
  if (description) lines.push(tag('property', 'og:description', description));
  lines.push(tag('property', 'og:type', type));
  if (url) lines.push(tag('property', 'og:url', url));
  lines.push(tag('property', 'og:locale', config.locale));
  if (image) {
    lines.push(tag('property', 'og:image', image.url));
    if (image.width) {
      lines.push(tag('property', 'og:image:width', image.width));
      lines.push(tag('property', 'og:image:height', image.height));
    }
    lines.push(tag('property', 'og:image:alt', config.title));
  }
  lines.push(tag('name', 'twitter:card', image ? 'summary_large_image' : 'summary'));
  if (published) lines.push(tag('property', 'article:published_time', published));
  for (const name of tags) lines.push(tag('property', 'article:tag', name));
  return lines.join('\n  ');
}

function renderPage({ templates, config, sitePages, ogImage }, page) {
  const { root, pageTitle, pageDescription, content, notFound = false } = page;
  return renderTemplate(
    templates.base,
    {
      lang: config.language,
      // 404 페이지는 아무 주소에서나 보이므로 기준 주소를 사이트 최상위로 고정한다
      baseTag: notFound ? `<base href="${escapeHtml(config.basePath)}">` : '',
      metaTags: renderMetaTags(config, {
        file: page.file,
        title: page.ogTitle || pageTitle,
        description: pageDescription,
        type: page.ogType || 'website',
        published: page.published,
        tags: page.tags,
        noindex: notFound,
        image: ogImage,
      }),
      feedLink: config.siteUrl
        ? `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(config.title)}" href="${root}rss.xml">`
        : '',
      root,
      pageTitle,
      pageDescription,
      siteTitle: config.title,
      author: config.author,
      year: new Date().getFullYear(),
      footerNav: renderFooterNav(config, sitePages, root, page.file),
      content,
    },
    'templates/base.html'
  );
}

// ---------------------------------------------------------------------------
// 빌드
// ---------------------------------------------------------------------------

/**
 * @param {{ rootDir?: string, outDir?: string }} [options]
 *   rootDir: 프로젝트 폴더 (기본: 현재 폴더)
 *   outDir: 결과 폴더 (기본: blog.config.json의 outDir). 테스트에서 임시 폴더를 쓸 때 지정한다.
 */
function build(options = {}) {
  const started = Date.now();
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const config = loadConfig(rootDir);
  const outDir = path.resolve(rootDir, options.outDir || config.outDir);
  const postsDir = path.resolve(rootDir, config.postsDir);
  const pagesDir = path.resolve(rootDir, config.pagesDir);
  const staticDir = path.resolve(rootDir, config.staticDir);
  const templatesDir = path.resolve(rootDir, config.templatesDir);
  checkOutDir(rootDir, outDir, config);

  const errors = [];
  const warnings = [];
  const templates = loadTemplates(templatesDir, rootDir, errors);
  const { posts, drafts } = readPosts(postsDir, rootDir, errors);
  const sitePages = readPages(pagesDir, rootDir, errors);
  if (errors.length) throw new BuildError(errors);

  // 본문 변환 (모든 글의 목록이 있어야 글 사이 링크를 맞출 수 있다)
  const linkTargets = new Map([
    ...sitePages.map((page) => [page.fileName, `${page.slug}.html`]),
    ...posts.map((post) => [post.fileName, `posts/${post.slug}.html`]),
  ]);
  for (const post of posts) {
    post.html = renderMarkdown(post.body, {
      resolveUrl: makeUrlResolver({ root: '../', post, linkTargets, staticDir, warnings }),
    });
    const text = htmlToText(post.html);
    post.readingTime = Math.max(1, Math.ceil(text.replace(/\s/g, '').length / config.wordsPerMinute));
    if (!post.description) post.description = summarize(post.html);
  }
  for (const page of sitePages) {
    page.html = renderMarkdown(page.body, {
      resolveUrl: makeUrlResolver({ root: '', post: page, linkTargets, staticDir, warnings }),
    });
    if (!page.description) page.description = summarize(page.html);
  }

  // 최신 글이 먼저. 날짜가 같으면 제목 순.
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'ko'));

  // 태그 모으기
  const tags = new Map();
  for (const post of posts) {
    for (const tag of post.tags) {
      if (!tags.has(tag.slug)) tags.set(tag.slug, { name: tag.name, slug: tag.slug, posts: [] });
      tags.get(tag.slug).posts.push(post);
    }
  }

  const site = { templates, config, sitePages, ogImage: loadOgImage(config, staticDir, warnings) };
  const pages = [];

  // 홈
  pages.push({
    file: 'index.html',
    html: renderPage(site, {
      file: 'index.html',
      root: '',
      pageTitle: config.title,
      pageDescription: config.description,
      content: renderTemplate(
        templates.index,
        {
          siteTitle: config.title,
          siteDescription: config.description,
          postList: renderPostList(posts, '', templates),
        },
        'templates/index.html'
      ),
    }),
  });

  // 글
  posts.forEach((post, index) => {
    const root = '../';
    pages.push({
      file: `posts/${post.slug}.html`,
      html: renderPage(site, {
        file: `posts/${post.slug}.html`,
        root,
        pageTitle: `${post.title} | ${config.title}`,
        pageDescription: post.description,
        ogTitle: post.title,
        ogType: 'article',
        published: post.date,
        tags: post.tags.map((tag) => tag.name),
        content: renderTemplate(
          templates.post,
          {
            title: post.title,
            date: post.date,
            dateText: formatDate(post.date),
            readingTime: post.readingTime,
            tagsHtml: renderTags(post.tags, root),
            content: post.html,
            navHtml: renderPostNav(posts[index - 1], posts[index + 1], root),
          },
          'templates/post.html'
        ),
      }),
    });
  });

  // 태그
  for (const tag of tags.values()) {
    const root = '../';
    pages.push({
      file: `tags/${tag.slug}.html`,
      html: renderPage(site, {
        file: `tags/${tag.slug}.html`,
        root,
        pageTitle: `#${tag.name} | ${config.title}`,
        pageDescription: `${config.title}의 #${tag.name} 태그 글 목록`,
        content: renderTemplate(
          templates.tag,
          {
            root,
            tagName: tag.name,
            postCount: tag.posts.length,
            postList: renderPostList(tag.posts, root, templates),
          },
          'templates/tag.html'
        ),
      }),
    });
  }

  // 고정 페이지 (소개 등)
  for (const page of sitePages) {
    const file = `${page.slug}.html`;
    pages.push({
      file,
      html: renderPage(site, {
        file,
        root: '',
        pageTitle: `${page.title} | ${config.title}`,
        pageDescription: page.description,
        ogTitle: page.title,
        content: renderTemplate(templates.page, { title: page.title, content: page.html }, 'templates/page.html'),
      }),
    });
  }

  // 404 (GitHub Pages는 없는 주소에 이 파일을 보여 준다)
  pages.push({
    file: '404.html',
    html: renderPage(site, {
      file: '404.html',
      root: '',
      notFound: true,
      pageTitle: `페이지를 찾을 수 없습니다 | ${config.title}`,
      pageDescription: '',
      content: renderTemplate(templates['404'], { root: '' }, 'templates/404.html'),
    }),
  });

  // RSS 피드와 사이트맵
  const feeds = [];
  if (config.siteUrl) {
    const indexed = pages.map((page) => page.file).filter((file) => file !== '404.html');
    feeds.push({ file: 'rss.xml', text: renderRss(config, posts) });
    feeds.push({ file: 'sitemap.xml', text: renderSitemap(config, indexed) });
  }

  // 여기까지 오류가 없을 때만 dist를 새로 쓴다
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  if (fs.existsSync(staticDir)) {
    fs.cpSync(staticDir, outDir, { recursive: true, filter: (src) => path.basename(src) !== '.gitkeep' });
  }
  for (const page of pages) {
    const file = path.join(outDir, page.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, page.html);
  }
  for (const feed of feeds) fs.writeFileSync(path.join(outDir, feed.file), feed.text);

  return {
    outDir,
    posts: posts.length,
    tags: tags.size,
    drafts,
    pages: pages.length,
    warnings,
    ms: Date.now() - started,
  };
}

module.exports = { build, loadConfig, BuildError, tagSlug, isValidDate };
