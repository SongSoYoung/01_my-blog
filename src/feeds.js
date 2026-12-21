'use strict';

/**
 * RSS 피드(rss.xml)와 사이트맵(sitemap.xml) 만들기 (PLAN.md 14-4, 14-5절)
 * 둘 다 절대 주소가 필요하므로 blog.config.json의 siteUrl이 있을 때만 만든다.
 */

const { escapeHtml } = require('./markdown');

const RSS_LIMIT = 10; // 피드에 넣는 최근 글 수
const TIME_ZONE = '+0900'; // 글에는 날짜만 있으므로 한국 시간 0시로 본다

/** XML에 쓸 수 없는 제어 문자를 빼고 기호를 이스케이프한다. */
const escapeXml = (value) => escapeHtml(String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''));

/** 사이트 안의 파일 → 절대 주소. 첫 화면은 index.html을 뺀 대표 주소를 쓴다. */
function absoluteUrl(config, file) {
  return new URL(file === 'index.html' ? '' : file, config.siteUrl).href;
}

/** 2026-12-21 → Mon, 21 Dec 2026 00:00:00 +0900 (RSS가 정한 날짜 형식) */
function rssDate(date) {
  return new Date(`${date}T00:00:00Z`).toUTCString().replace('GMT', TIME_ZONE);
}

/** posts는 최신순으로 정렬되어 있어야 한다. */
function renderRss(config, posts) {
  const items = posts.slice(0, RSS_LIMIT).map((post) => {
    const url = escapeXml(absoluteUrl(config, `posts/${post.slug}.html`));
    return [
      '    <item>',
      `      <title>${escapeXml(post.title)}</title>`,
      `      <link>${url}</link>`,
      `      <guid isPermaLink="true">${url}</guid>`,
      `      <pubDate>${rssDate(post.date)}</pubDate>`,
      ...post.tags.map((tag) => `      <category>${escapeXml(tag.name)}</category>`),
      `      <description>${escapeXml(post.description)}</description>`,
      '    </item>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(config.title)}</title>`,
    `    <link>${escapeXml(absoluteUrl(config, 'index.html'))}</link>`,
    `    <description>${escapeXml(config.description || config.title)}</description>`,
    `    <language>${escapeXml(config.language)}</language>`,
    `    <atom:link href="${escapeXml(absoluteUrl(config, 'rss.xml'))}" rel="self" type="application/rss+xml"/>`,
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

/** files: 검색 엔진에 알릴 페이지 파일 목록 (404 제외) */
function renderSitemap(config, files) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...files.map((file) => `  <url><loc>${escapeXml(absoluteUrl(config, file))}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

module.exports = { renderRss, renderSitemap, absoluteUrl };
