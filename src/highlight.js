'use strict';

/**
 * 코드 색칠 (외부 라이브러리 없음, PLAN.md 14-2절)
 *
 * 코드를 [종류, 글자] 조각으로 나눈다. 조각을 이어 붙이면 항상 원래 코드와 같다.
 * 간단한 규칙으로 구분하므로 복잡한 코드에서는 VS Code와 색이 다를 수 있다.
 *
 * 종류: comment(주석) keyword(키워드) string(문자열) number(숫자·상수)
 *       name(태그·함수·명령 이름, CSS 선택자) attr(속성·변수·옵션) ''(색 없음)
 *
 * 언어를 추가하려면 LANGUAGES에 규칙 목록을, ALIASES에 이름을 넣는다.
 * 규칙은 [종류, 정규식] 또는 함수이고, 위에서부터 처음 맞는 것을 쓴다.
 *   - 정규식은 현재 위치에서만 맞춰 보도록 y(sticky) 플래그를 붙인다.
 *   - 함수는 (src, pos, prev)를 받아 조각 목록을 돌려준다. 맞지 않으면 null.
 *     prev는 바로 앞까지의 코드에서 공백과 주석을 뺀 마지막 조각이다.
 */

const words = (text) => text.trim().split(/\s+/);

function matchAt(regex, src, pos) {
  regex.lastIndex = pos;
  const m = regex.exec(src);
  return m && m[0] !== '' ? m[0] : null;
}

/** start부터 색칠한다. untilBrace면 짝이 맞지 않는 } 바로 앞에서 멈춘다 (템플릿 문자열의 ${ } 안쪽). */
function run(src, rules, start = 0, untilBrace = false) {
  const tokens = [];
  let prev = '';
  let depth = 0;
  const push = (type, text) => {
    const last = tokens[tokens.length - 1];
    if (last && last[0] === type) last[1] += text;
    else tokens.push([type, text]);
    if (type !== 'comment' && text.trim() !== '') prev = text.trim();
  };

  let pos = start;
  while (pos < src.length) {
    if (untilBrace && src[pos] === '}' && depth-- === 0) break;
    if (untilBrace && src[pos] === '{') depth++;
    let found = null;
    for (const rule of rules) {
      if (typeof rule === 'function') {
        found = rule(src, pos, prev);
      } else {
        const text = matchAt(rule[1], src, pos);
        if (text) found = [[rule[0], text]];
      }
      if (found) break;
    }
    for (const [type, text] of found || [['', src[pos]]]) {
      push(type, text);
      pos += text.length;
    }
  }
  return tokens;
}

/** 단어를 통째로 읽고, 목록에 있으면 키워드·상수로, 뒤에 (가 오면 함수 이름으로 본다. */
function wordRule(regex, { keywords, constants }) {
  const kw = new Set(words(keywords));
  const consts = new Set(words(constants));
  return (src, pos, prev) => {
    const word = matchAt(regex, src, pos);
    if (!word) return null;
    const isMember = prev.endsWith('.') && !prev.endsWith('...'); // obj.default 의 default는 키워드가 아니다
    let type = '';
    if (!isMember && kw.has(word)) type = 'keyword';
    else if (!isMember && consts.has(word)) type = 'number';
    else if (matchAt(/[ \t]*\(/y, src, pos + word.length)) type = 'name';
    return [[type, word]];
  };
}

const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y;

// ---------------------------------------------------------------------------
// JavaScript
// ---------------------------------------------------------------------------

/** `글자 ${식} 글자`: 식 안쪽은 다시 JavaScript로 색칠한다. */
function jsTemplate(src, pos) {
  if (src[pos] !== '`') return null;
  const tokens = [];
  let start = pos;
  let i = pos + 1;
  while (i < src.length) {
    if (src[i] === '\\') {
      i += 2;
    } else if (src[i] === '`') {
      i++;
      break;
    } else if (src[i] === '$' && src[i + 1] === '{') {
      const inner = run(src, JS_RULES, i + 2, true);
      const end = i + 2 + inner.reduce((sum, [, text]) => sum + text.length, 0);
      tokens.push(['string', src.slice(start, i)], ['', '${'], ...inner);
      if (end < src.length) tokens.push(['', '}']);
      start = i = Math.min(end + 1, src.length);
    } else {
      i++;
    }
  }
  tokens.push(['string', src.slice(start, i)]);
  return tokens.filter(([, text]) => text !== '');
}

/** /정규식/ 과 나눗셈을 앞 조각으로 구분한다. */
function jsRegex(src, pos, prev) {
  if (src[pos] !== '/') return null;
  const canStart = prev === '' || /[([{,;:=!&|?+\-*%<>~^}]$/.test(prev) || /(?:^|\W)(?:return|typeof|case|in|of|delete|void|throw|await|yield|else|do)$/.test(prev);
  if (!canStart) return null;
  const text = matchAt(/\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y, src, pos);
  return text ? [['string', text]] : null;
}

const JS_RULES = [
  ['comment', /\/\/.*|\/\*[\s\S]*?(?:\*\/|$)/y],
  ['string', /'(?:[^'\\\n]|\\[\s\S])*'?|"(?:[^"\\\n]|\\[\s\S])*"?/y],
  jsTemplate,
  jsRegex,
  ['number', NUMBER],
  wordRule(/[\p{L}_$#][\p{L}\p{N}_$]*/uy, {
    keywords: `async await break case catch class const continue debugger default delete do else export
      extends finally for from function get if import in instanceof let new of return set static super
      switch this throw try typeof var void while with yield`,
    constants: 'true false null undefined NaN Infinity',
  }),
];

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

const JSON_RULES = [
  ['comment', /\/\/.*|\/\*[\s\S]*?(?:\*\/|$)/y],
  ['attr', /"(?:[^"\\\n]|\\.)*"(?=\s*:)/y],
  ['string', /"(?:[^"\\\n]|\\.)*"?/y],
  ['number', /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|(?:true|false|null)(?![\w])/y],
  ['', /[\p{L}\p{N}_]+/uy],
];

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

const CSS_VALUES = [
  ['comment', /\/\*[\s\S]*?(?:\*\/|$)/y],
  ['string', /"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|(?<=url\()[^)"'\s]+/y],
  ['attr', /--[\p{L}\p{N}_-]+/uy],
];
const CSS_NUMBERS = [
  ['number', /#[\da-fA-F]{3,8}(?![\w-])|[+-]?(?:\d+\.?\d*|\.\d+)(?:%|[a-zA-Z]+)?/y],
  ['keyword', /!\s*important\b/y],
  ['name', /-?[a-zA-Z_][\w-]*(?=\()/y],
  ['', /[\p{L}\p{N}_-]+/uy],
];
const CSS_PROPERTY = ['attr', /-?[a-zA-Z_][\w-]*(?=\s*:)/y];

/** @media (...) 처럼 { 나 ; 앞까지의 조건에는 선택자 규칙을 쓰지 않는다. */
function cssAtRule(src, pos) {
  const name = matchAt(/@[\w-]+/y, src, pos);
  if (!name) return null;
  const rest = matchAt(/[^{};]*/y, src, pos + name.length) || '';
  return [['keyword', name], ...run(rest, [...CSS_VALUES, CSS_PROPERTY, ...CSS_NUMBERS])];
}

/** 뒤에 { 가 나오면 선택자다. a:hover { 의 a를 속성으로 보지 않도록 속성보다 먼저 본다. */
const CSS_SELECTOR = ['name', /(?:[.#]?-?[\p{L}_][\p{L}\p{N}_-]*|::?[a-z-]+)(?=[^{};]{0,500}\{)/uy];

const CSS_RULES = [...CSS_VALUES, cssAtRule, CSS_SELECTOR, CSS_PROPERTY, ...CSS_NUMBERS];

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------

const HTML_TAG_RULES = [
  ['string', /(?<==\s*)(?:"[^"]*"?|'[^']*'?|[^\s"'>]+)/y],
  ['attr', /[^\s"'<>/=]+/y],
];

function htmlTag(src, pos) {
  const open = matchAt(/<\/?[a-zA-Z][\w:-]*/y, src, pos);
  if (!open) return null;
  const nameAt = open.startsWith('</') ? 2 : 1;
  const name = open.slice(nameAt);
  const attrs = matchAt(/(?:"[^"]*"|'[^']*'|[^"'>])*/y, src, pos + open.length) || '';
  const tokens = [['', open.slice(0, nameAt)], ['name', name], ...run(attrs, HTML_TAG_RULES)];

  // <script>와 <style> 안쪽은 각 언어로 색칠한다
  const inner = { script: JS_RULES, style: CSS_RULES }[name.toLowerCase()];
  const bodyAt = pos + open.length + attrs.length + 1;
  if (inner && nameAt === 1 && src[bodyAt - 1] === '>' && !attrs.endsWith('/')) {
    const close = src.slice(bodyAt).search(new RegExp(`</${name}`, 'i'));
    const body = close === -1 ? src.slice(bodyAt) : src.slice(bodyAt, bodyAt + close);
    tokens.push(['', '>'], ...run(body, inner));
  }
  return tokens;
}

const HTML_RULES = [
  ['comment', /<!--[\s\S]*?(?:-->|$)/y],
  ['keyword', /<![a-zA-Z][^>]*>?/y],
  htmlTag,
  ['number', /&(?:#\d+|#[xX][\da-fA-F]+|[a-zA-Z]\w*);/y],
  ['', /[^<&]+/y],
];

// ---------------------------------------------------------------------------
// 터미널 (PowerShell, Bash)
// ---------------------------------------------------------------------------

/** 줄의 처음이나 | ; && ( { 바로 다음처럼 명령 이름이 올 자리인가 */
function isCommandPosition(src, pos, continuation) {
  let i = pos - 1;
  while (i >= 0 && (src[i] === ' ' || src[i] === '\t')) i--;
  if (i < 0) return true;
  if (src[i] === '\n') return src[i - 1] !== continuation; // 앞줄에서 이어지는 줄은 제외
  return /[|;&({]/.test(src[i]);
}

/** #은 단어 처음에 있을 때만 주석이다 (a#b는 주석이 아니다). */
const SHELL_COMMENT = ['comment', /(?<![^\s;|&(){}])#.*/y];

const PS_KEYWORDS = new Set(words(`begin break catch class continue data do dynamicparam else elseif end enum
  exit filter finally for foreach from function if in param process return switch throw trap try until
  using while`));
const PS_OPERATOR = /^-(?:[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split)|and|or|not|xor|band|bor|bnot|is|isnot|as|join|f)$/i;

function psWord(src, pos) {
  const word = matchAt(/[^\s"'`$|;&(){}[\],=<>@#+*]+/y, src, pos);
  if (!word) return null;
  let type = '';
  if (/^--?[\p{L}]/u.test(word)) type = PS_OPERATOR.test(word) ? 'keyword' : 'attr';
  else if (/^\d+(?:\.\d+)?(?:[kmgtp]b)?$/i.test(word)) type = 'number';
  else if (PS_KEYWORDS.has(word.toLowerCase())) type = isCommandPosition(src, pos, '`') || /^(?:in|from|else|elseif|catch|finally|until|while)$/i.test(word) ? 'keyword' : '';
  else if (/^[a-zA-Z]+-[a-zA-Z]\w*$/.test(word) || isCommandPosition(src, pos, '`')) type = 'name';
  return [[type, word]];
}

const POWERSHELL_RULES = [
  ['comment', /<#[\s\S]*?(?:#>|$)/y],
  SHELL_COMMENT,
  ['string', /@'[ \t]*\n[\s\S]*?(?:\n'@|$)|@"[ \t]*\n[\s\S]*?(?:\n"@|$)/y],
  ['string', /'(?:[^']|'')*'|"(?:[^"`]|`[\s\S]|"")*"/y],
  ['number', /\$(?:true|false|null)\b/iy],
  ['attr', /\$(?:\{[^}\n]*\}|(?:[a-zA-Z]+:)?[\p{L}\p{N}_]+|[?^$])/uy],
  ['', /`[\s\S]/y],
  psWord,
];

const BASH_KEYWORDS = new Set(words(`case do done elif else esac fi for function if in select then time until while`));
const BASH_BEFORE_COMMAND = /(?:^|[\s;|&(])(?:do|then|else|elif|if|while|until|time|!)$/;

function bashWord(src, pos, prev) {
  const assign = matchAt(/[a-zA-Z_]\w*(?=\+?=)/y, src, pos);
  const atCommand = isCommandPosition(src, pos, '\\') || BASH_BEFORE_COMMAND.test(prev);
  if (assign && (atCommand || /(?:^|\s)(?:export|local|readonly|declare)$/.test(prev))) return [['attr', assign]];
  const word = matchAt(/[^\s"'`$|;&(){}<>\\=]+/y, src, pos);
  if (!word) return null;
  let type = '';
  if (/^--?[\p{L}]/u.test(word)) type = 'attr';
  else if (/^\d+(?:\.\d+)?$/.test(word)) type = 'number';
  else if (BASH_KEYWORDS.has(word) && (atCommand || word === 'in')) type = 'keyword';
  else if (atCommand && /^[\p{L}_.~/]/u.test(word)) type = 'name';
  return [[type, word]];
}

/** <<'EOF' ... EOF : 여는 줄의 나머지는 평소처럼, 다음 줄부터 닫는 줄까지는 문자열로 본다. */
function bashHeredoc(src, pos) {
  if (src[pos] !== '<') return null;
  const m = /<<-?[ \t]*(["']?)([A-Za-z_]\w*)\1/y;
  m.lastIndex = pos;
  const open = m.exec(src);
  const lineEnd = src.indexOf('\n', pos);
  if (!open || lineEnd === -1) return null;
  const rest = src.slice(pos + open[0].length, lineEnd);
  const body = src.slice(lineEnd);
  const close = new RegExp(`\\n[ \\t]*${open[2]}(?=\\n|$)`).exec(body);
  const text = close ? body.slice(0, close.index + close[0].length) : body;
  return [['string', open[0]], ...run(rest, BASH_RULES), ['string', text]];
}

const BASH_RULES = [
  SHELL_COMMENT,
  ['', /<<</y],
  bashHeredoc,
  ['string', /\$?'(?:[^'])*'|"(?:[^"\\]|\\[\s\S])*"/y],
  ['attr', /\$(?:\{[^}\n]*\}|[a-zA-Z_]\w*|[\d?!#@*$-])/y],
  ['', /\\[\s\S]/y],
  bashWord,
];

// ---------------------------------------------------------------------------
// Python
// ---------------------------------------------------------------------------

const PYTHON_RULES = [
  ['comment', /#.*/y],
  ['string', /(?:[rbuf]|rb|br|rf|fr)?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$))/iy],
  ['string', /(?:[rbuf]|rb|br|rf|fr)?(?:"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?)/iy],
  ['name', /(?<=^[ \t]*)@[\p{L}_][\p{L}\p{N}_.]*/muy],
  ['number', /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)j?/y],
  wordRule(/[\p{L}_][\p{L}\p{N}_]*/uy, {
    keywords: `and as assert async await break class continue def del elif else except finally for from
      global if import in is lambda nonlocal not or pass raise return try while with yield`,
    constants: 'True False None',
  }),
];

// ---------------------------------------------------------------------------

const LANGUAGES = {
  javascript: JS_RULES,
  json: JSON_RULES,
  css: CSS_RULES,
  html: HTML_RULES,
  powershell: POWERSHELL_RULES,
  bash: BASH_RULES,
  python: PYTHON_RULES,
};

const ALIASES = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', node: 'javascript',
  jsonc: 'json',
  htm: 'html', xml: 'html', svg: 'html',
  ps1: 'powershell', ps: 'powershell', pwsh: 'powershell',
  sh: 'bash', shell: 'bash', zsh: 'bash',
  py: 'python', python3: 'python',
};

/** 코드를 [종류, 글자] 조각 목록으로 나눈다. 지원하지 않는 언어면 null. */
function tokenize(code, lang) {
  const key = String(lang || '').toLowerCase();
  const name = Object.hasOwn(ALIASES, key) ? ALIASES[key] : key;
  return Object.hasOwn(LANGUAGES, name) ? run(String(code), LANGUAGES[name]) : null;
}

module.exports = { tokenize };
