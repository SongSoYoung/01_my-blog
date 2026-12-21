'use strict';

/**
 * 마크다운 → HTML 변환기 (외부 라이브러리 없음)
 *
 * 지원 범위 (PLAN.md 5절)
 *   블록: 제목(# ~ ######), 문단, 수평선, 인용문, 목록(중첩·체크박스),
 *         코드 블록(``` / ~~~), 표
 *   인라인: 굵게, 기울임, 취소선, 형광펜(==글자==), 인라인 코드, 링크, 이미지, 자동 링크, 줄바꿈,
 *           백슬래시 이스케이프
 *   안전: 본문에 쓴 HTML 태그는 실행되지 않고 글자로 보인다.
 *         javascript: 같은 위험한 링크 주소는 '#'으로 바꾼다.
 *
 * 지원하지 않음: HTML 직접 삽입, 각주, 수식, 밑줄 제목(setext), 참조식 링크
 *
 * 사용법:
 *   const { renderMarkdown } = require('./markdown');
 *   const html = renderMarkdown(text, { resolveUrl: (url, kind) => url });
 *
 *   resolveUrl(url, kind): 링크(kind = 'link')와 이미지(kind = 'image') 주소를
 *   바꿀 때 쓴다. 빌드 스크립트가 글 페이지 위치에 맞게 상대 경로를 맞춰 준다.
 */

const { tokenize } = require('./highlight');

// ---------------------------------------------------------------------------
// 공통 도구
// ---------------------------------------------------------------------------

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/** http, https, mailto와 상대 경로만 허용한다. 나머지 스킴(javascript: 등)은 '#'. */
function safeUrl(url) {
  const trimmed = String(url).trim();
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  if (scheme && !/^(https?|mailto)$/i.test(scheme[1])) return '#';
  return trimmed;
}

/** 제목 글자로 앵커 id를 만든다. 한글은 그대로 둔다. */
function slugify(text) {
  const slug = String(text)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // 링크·이미지는 글자만
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return slug || 'section';
}

// 인라인 처리 중 이미 완성된 HTML 조각을 잠시 맡겨 두는 표시 (사용자 문자 영역)
const PH_OPEN = '';
const PH_CLOSE = '';
const HARD_BREAK = '';
const PH_PATTERN = /(\d+)/g;

// ---------------------------------------------------------------------------
// 인라인
// ---------------------------------------------------------------------------

const RE_IMAGE = /!\[([^\]]*)\]\(\s*<?([^\s)>]*)>?(?:\s+"([^"]*)")?\s*\)/g;
const RE_LINK = /\[([^\]]+)\]\(\s*<?([^\s)>]*)>?(?:\s+"([^"]*)")?\s*\)/g;
const RE_ANGLE_AUTOLINK = /<(https?:\/\/[^\s<>]+)>/g;
// 그냥 쓴 URL은 ASCII 문자까지만 링크로 본다. "https://a.com입니다"에서 조사가 끌려 들어가지 않게.
// 끝의 마침표·쉼표·닫는 괄호는 문장 부호로 보고 뺀다.
const RE_BARE_URL = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]*[A-Za-z0-9\-_~/#=&%+]/g;
const RE_CODE_SPAN = /(?<!\\)(`+)([\s\S]*?[^`])\1(?!`)/g;
const RE_BACKSLASH = /\\([\\`*_{}[\]()#+\-.!~=|<>&"'])/g;
// 형광펜. 코드가 아닌 본문에 쓴 a == b, a==b, a!==b 같은 비교 기호는 바꾸지 않도록
// 안쪽에 공백이 붙거나 영문·숫자·닫는 괄호 바로 뒤에서 시작하는 ==는 여는 표시로 보지 않는다.
const RE_MARK = /(?<![A-Za-z0-9_)\]!=])==(?=[^\s=])([\s\S]*?[^\s=])==(?!=)/g;

/**
 * 인라인 문법을 처리한다. 결과에는 아직 맡겨 둔 조각 표시가 남아 있고,
 * 맨 마지막에 restore()로 한꺼번에 되돌린다.
 */
function inline(text, ctx, store, { links = true } = {}) {
  const hold = (html) => {
    store.push(html);
    return PH_OPEN + (store.length - 1) + PH_CLOSE;
  };
  const resolve = (url, kind) => ctx.resolveUrl(safeUrl(url), kind);
  let s = text;

  // 1) 이미지: alt 글자에서 마크다운 기호만 걷어 낸다
  s = s.replace(RE_IMAGE, (_, alt, url, title) => {
    const altText = alt.replace(/[`*_~\\]|==/g, '');
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    return hold(
      `<img src="${escapeHtml(resolve(url, 'image'))}" alt="${escapeHtml(altText)}"${titleAttr} loading="lazy">`
    );
  });

  // 2) 인라인 코드: 안쪽은 아무것도 해석하지 않는다
  s = s.replace(RE_CODE_SPAN, (_, ticks, code) => {
    let body = code.replace(/\n/g, ' ');
    if (/^ .* $/.test(body) && body.trim() !== '') body = body.slice(1, -1);
    return hold(`<code>${escapeHtml(body)}</code>`);
  });

  if (links) {
    // 3) 링크: 링크 글자 안의 굵게·코드 등은 처리하되, 링크 안에 링크는 만들지 않는다
    s = s.replace(RE_LINK, (_, label, url, title) => {
      const inner = inline(label, ctx, store, { links: false });
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return hold(`<a href="${escapeHtml(resolve(url, 'link'))}"${titleAttr}>${inner}</a>`);
    });

    // 4) 자동 링크: <https://...> 와 그냥 쓴 https://...
    const autolink = (url) => hold(`<a href="${escapeHtml(resolve(url, 'link'))}">${escapeHtml(url)}</a>`);
    s = s.replace(RE_ANGLE_AUTOLINK, (_, url) => autolink(url));
    s = s.replace(RE_BARE_URL, (url) => autolink(url));
  }

  // 5) 백슬래시 이스케이프: \* 는 별표 글자 그대로
  s = s.replace(RE_BACKSLASH, (_, ch) => hold(escapeHtml(ch)));

  // 6) 남은 글자의 HTML 기호를 이스케이프 (본문에 쓴 <script> 등은 글자로 보인다)
  s = escapeHtml(s);

  // 7) 강조. 한글 조사가 바로 붙는 경우(**굵게**를)도 동작하도록 단순한 규칙을 쓴다.
  //    밑줄(_)은 단어 안(snake_case 등)에서는 강조로 보지 않는다.
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^\p{L}\p{N}_])__(?=\S)([\s\S]*?\S)__(?![\p{L}\p{N}_])/gu, '$1<strong>$2</strong>');
  s = s.replace(/\*(?=\S)([\s\S]*?\S)\*/g, '<em>$1</em>');
  s = s.replace(/(^|[^\p{L}\p{N}_])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>');
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
  s = s.replace(RE_MARK, '<mark>$1</mark>');

  return s;
}

function restore(s, store) {
  let prev;
  do {
    prev = s;
    s = s.replace(PH_PATTERN, (_, n) => store[Number(n)]);
  } while (s !== prev);
  return s;
}

function renderInline(text, ctx) {
  const store = [];
  return restore(inline(text, ctx, store), store).replace(new RegExp(HARD_BREAK, 'g'), '<br>');
}

/** 문단의 여러 줄을 합친다. 줄 끝 공백 두 칸이나 백슬래시는 강제 줄바꿈. */
function renderLines(lines, ctx) {
  const joined = lines
    .map((raw, index) => {
      const line = raw.replace(/^ +/, '');
      const isLast = index === lines.length - 1;
      if (!isLast && / {2,}$/.test(line)) return line.replace(/ +$/, '') + HARD_BREAK;
      if (!isLast && /\\$/.test(line)) return line.slice(0, -1) + HARD_BREAK;
      return line.replace(/ +$/, '');
    })
    .join('\n');
  return renderInline(joined, ctx);
}

// ---------------------------------------------------------------------------
// 블록
// ---------------------------------------------------------------------------

const RE_FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
const RE_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RE_HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const RE_QUOTE = /^ {0,3}> ?/;
const RE_LIST = /^( *)([-*+]|\d{1,9}[.)])( +|$)/;
const RE_TABLE_DELIM = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

const SHORT_CELL = 12; // 표에서 이 글자 수 이하인 칸은 한 줄로 유지한다

const isBlank = (line) => line.trim() === '';
const indentOf = (line) => line.match(/^ */)[0].length;

/** 코드 블록 안쪽. 지원하는 언어면 종류별로 <span class="tok-종류">를 붙인다. */
function renderCode(code, lang) {
  const tokens = tokenize(code, lang) || [['', code]];
  return tokens
    .map(([type, text]) => (type ? `<span class="tok-${type}">${escapeHtml(text)}</span>` : escapeHtml(text)))
    .join('');
}

function isFenceClose(line, fence) {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return Boolean(m && m[1][0] === fence[0] && m[1].length >= fence.length);
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cell = '';
  for (let k = 0; k < s.length; k++) {
    if (s[k] === '\\' && s[k + 1] === '|') {
      cell += '|';
      k++;
    } else if (s[k] === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += s[k];
    }
  }
  cells.push(cell.trim());
  return cells;
}

function isTableStart(lines, i) {
  if (i + 1 >= lines.length) return false;
  const head = lines[i];
  const delim = lines[i + 1];
  if (!head.includes('|') || !delim.includes('|') || !RE_TABLE_DELIM.test(delim)) return false;
  return splitRow(head).length === splitRow(delim).length;
}

/** 문단을 끊고 새 블록이 시작되는 줄인가 */
function startsBlock(lines, i) {
  const line = lines[i];
  if (RE_FENCE_OPEN.test(line) || RE_HEADING.test(line) || RE_HR.test(line) || RE_QUOTE.test(line)) {
    return true;
  }
  const list = RE_LIST.exec(line);
  if (list && list[3] !== '') {
    // 순서 있는 목록은 1번으로 시작할 때만 문단을 끊는다 ("2026. 12월" 같은 문장 보호)
    if (!/\d/.test(list[2]) || /^1[.)]$/.test(list[2])) return true;
  }
  return isTableStart(lines, i);
}

function renderTable(lines, i, ctx, out) {
  const header = splitRow(lines[i]);
  const aligns = splitRow(lines[i + 1]).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return null;
  });
  i += 2;

  const rows = [];
  // 빈 줄이나 다른 블록이 나올 때까지는 표의 행이다 (| 없이 한 칸만 쓴 줄 포함)
  while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
    rows.push(splitRow(lines[i]));
    i++;
  }

  // 짧은 칸(마크다운 기호를 뺀 글자 수 SHORT_CELL 이하)은 줄을 바꾸지 않도록 표시한다 (PLAN.md 9-1절)
  const cell = (tag, text, col) => {
    const raw = text ?? '';
    const plain = raw.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~\\]|==/g, '').trim();
    const cls = plain !== '' && Array.from(plain).length <= SHORT_CELL ? ' class="cell-short"' : '';
    const align = aligns[col] ? ` style="text-align: ${aligns[col]}"` : '';
    return `<${tag}${cls}${align}>${renderInline(raw, ctx)}</${tag}>`;
  };
  const head = `<tr>${header.map((text, col) => cell('th', text, col)).join('')}</tr>`;
  const body = rows
    .map((row) => `<tr>${header.map((_, col) => cell('td', row[col], col)).join('')}</tr>`)
    .join('\n');

  // 표는 넘칠 때 상자 안에서만 가로 스크롤되도록 감싼다 (PLAN.md 9-1절)
  out.push(
    '<div class="table-wrap" tabindex="0" role="region" aria-label="표">\n' +
      `<table>\n<thead>\n${head}\n</thead>\n` +
      (rows.length ? `<tbody>\n${body}\n</tbody>\n` : '') +
      '</table>\n</div>'
  );
  return i;
}

function renderList(lines, start, ctx, out) {
  const first = RE_LIST.exec(lines[start]);
  const baseIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const markerChar = first[2].slice(-1); // '-', '*', '+', '.', ')'
  const sameKind = (m) => /\d/.test(m[2]) === ordered && m[2].slice(-1) === markerChar;

  const items = [];
  let loose = false;
  let pendingBlank = false;
  let i = start;

  while (i < lines.length) {
    const line = lines[i];
    const current = items[items.length - 1];

    if (isBlank(line)) {
      // 빈 줄 다음에도 목록이 이어지는지 미리 본다
      let j = i + 1;
      while (j < lines.length && isBlank(lines[j])) j++;
      if (j >= lines.length) break;
      const next = RE_LIST.exec(lines[j]);
      const continuesItem = indentOf(lines[j]) >= current.contentIndent;
      const nextItem = next && next[1].length === baseIndent && sameKind(next) && !RE_HR.test(lines[j]);
      if (!continuesItem && !nextItem) break;
      for (let k = i; k < j; k++) current.lines.push('');
      pendingBlank = true;
      i = j;
      continue;
    }

    const m = RE_LIST.exec(line);
    if (m && m[1].length === baseIndent && !RE_HR.test(line)) {
      if (!sameKind(m)) break;
      if (pendingBlank) loose = true;
      pendingBlank = false;
      const markerEnd = baseIndent + m[2].length;
      const spaces = m[3].length;
      const gap = spaces === 0 ? 0 : spaces > 4 ? 1 : spaces;
      items.push({
        number: ordered ? parseInt(m[2], 10) : null,
        contentIndent: markerEnd + Math.max(gap, 1),
        lines: [line.slice(markerEnd + gap)],
      });
      i++;
      continue;
    }

    const indent = indentOf(line);
    if (indent >= current.contentIndent) {
      if (pendingBlank) loose = true;
      pendingBlank = false;
      current.lines.push(line.slice(current.contentIndent));
      i++;
      continue;
    }
    if (m && indent > baseIndent) {
      // 들여쓰기가 조금 모자란 하위 목록도 받아 준다
      current.lines.push(line.slice(indent));
      i++;
      continue;
    }
    if (!pendingBlank && !startsBlock(lines, i)) {
      // 들여쓰지 않고 이어 쓴 줄은 같은 항목의 문단으로 본다
      current.lines.push(line.trimStart());
      i++;
      continue;
    }
    break;
  }

  let hasTask = false;
  const lis = items.map((item) => {
    const task = /^\[([ xX])\](?:[ \t]+|$)/.exec(item.lines[0]);
    let prefix = '';
    let cls = '';
    if (task) {
      hasTask = true;
      item.lines[0] = item.lines[0].slice(task[0].length);
      prefix = `<input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}> `;
      cls = ' class="task-list-item"';
    }
    return `<li${cls}>${prefix}${renderBlocks(item.lines, ctx, !loose)}</li>`;
  });

  const tag = ordered ? 'ol' : 'ul';
  const startAttr = ordered && items[0].number !== 1 ? ` start="${items[0].number}"` : '';
  const listCls = hasTask ? ' class="contains-task-list"' : '';
  out.push(`<${tag}${startAttr}${listCls}>\n${lis.join('\n')}\n</${tag}>`);
  return i;
}

/**
 * @param {string[]} lines
 * @param {object} ctx
 * @param {boolean} tight  촘촘한 목록 안에서는 문단을 <p>로 감싸지 않는다
 */
function renderBlocks(lines, ctx, tight = false) {
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    let m;

    if (isBlank(line)) {
      i++;
      continue;
    }

    // 코드 블록
    if ((m = RE_FENCE_OPEN.exec(line))) {
      const [, indent, fence, lang] = m;
      const body = [];
      i++;
      while (i < lines.length && !isFenceClose(lines[i], fence)) {
        const codeLine = lines[i];
        body.push(codeLine.slice(Math.min(indent.length, indentOf(codeLine))));
        i++;
      }
      i++; // 닫는 줄 (없으면 문서 끝까지 코드)
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      out.push(`<pre><code${cls}>${renderCode(body.join('\n'), lang)}</code></pre>`);
      continue;
    }

    // 제목
    if ((m = RE_HEADING.exec(line))) {
      const level = m[1].length;
      const text = (m[2] || '').trim();
      let id = slugify(text);
      const seen = ctx.slugs.get(id) || 0;
      ctx.slugs.set(id, seen + 1);
      if (seen) id = `${id}-${seen}`;
      out.push(`<h${level} id="${escapeHtml(id)}">${renderInline(text, ctx)}</h${level}>`);
      i++;
      continue;
    }

    // 수평선 (목록보다 먼저 검사: "- - -"는 수평선)
    if (RE_HR.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // 인용문
    if (RE_QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && !isBlank(lines[i])) {
        inner.push(RE_QUOTE.test(lines[i]) ? lines[i].replace(RE_QUOTE, '') : lines[i]);
        i++;
      }
      out.push(`<blockquote>\n${renderBlocks(inner, ctx)}\n</blockquote>`);
      continue;
    }

    // 목록
    if (RE_LIST.test(line)) {
      i = renderList(lines, i, ctx, out);
      continue;
    }

    // 표
    if (isTableStart(lines, i)) {
      i = renderTable(lines, i, ctx, out);
      continue;
    }

    // 문단
    const para = [line];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
      para.push(lines[i]);
      i++;
    }
    const html = renderLines(para, ctx);
    out.push(tight ? html : `<p>${html}</p>`);
  }

  return out.join('\n');
}

// ---------------------------------------------------------------------------
// 공개 함수
// ---------------------------------------------------------------------------

/**
 * @param {string} markdown
 * @param {{ resolveUrl?: (url: string, kind: 'link' | 'image') => string }} [options]
 * @returns {string} HTML
 */
function renderMarkdown(markdown, options = {}) {
  const ctx = {
    resolveUrl: options.resolveUrl || ((url) => url),
    slugs: new Map(),
  };
  const source = String(markdown)
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[-]/g, ''); // 내부 표시 문자와 겹치지 않게
  return renderBlocks(source.split('\n'), ctx);
}

module.exports = { renderMarkdown, escapeHtml, slugify, safeUrl };
