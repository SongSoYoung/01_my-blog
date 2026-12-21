'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tokenize } = require('../src/highlight');
const { renderMarkdown } = require('../src/markdown');

/** 색이 있는 조각만 '종류:글자'로 돌려준다. */
const colors = (code, lang) =>
  tokenize(code, lang).filter(([type]) => type).map(([type, text]) => `${type}:${text}`);

function has(code, lang, expected) {
  const actual = colors(code, lang);
  for (const item of expected) assert.ok(actual.includes(item), `${item} 이 없음 → ${JSON.stringify(actual)}`);
}

test('JavaScript', () => {
  assert.deepEqual(colors("const name = '내 블로그'; // 이름", 'js'), [
    'keyword:const', "string:'내 블로그'", 'comment:// 이름',
  ]);
  has('/* 여러\n줄 */ async function 인사(n = 0x1F) { return null }', 'javascript', [
    'comment:/* 여러\n줄 */', 'keyword:function', 'name:인사', 'number:0x1F', 'keyword:return', 'number:null',
  ]);
  assert.deepEqual(colors("url = 'https://a.com'", 'js'), ["string:'https://a.com'"], '문자열 안의 //는 주석이 아니다');
  assert.deepEqual(colors('obj.default = constant', 'js'), [], '속성 이름과 단어 일부는 키워드가 아니다');
});

test('JavaScript: 템플릿 문자열과 정규식', () => {
  assert.deepEqual(colors('`글 ${a.map((x) => `<${x}>`).length}개`; 1', 'js'), [
    'string:`글 ', 'name:map', 'string:`<', 'string:>`', 'string:개`', 'number:1',
  ]);
  assert.deepEqual(colors('`${{ a: { b: 1 } }}끝`', 'js'), ['string:`', 'number:1', 'string:끝`'], '식 안의 중괄호 짝');
  assert.deepEqual(colors(`s.split(/['"/]/g); 'a'`, 'js'), ['name:split', `string:/['"/]/g`, "string:'a'"]);
  assert.deepEqual(colors("a / b / c; 'x'", 'js'), ["string:'x'"], '나눗셈은 정규식이 아니다');
});

test('JavaScript: 템플릿 문자열이 깊게 겹쳐도 느려지지 않는다', { timeout: 5000 }, () => {
  const code = '`${'.repeat(200);
  assert.equal(tokenize(code, 'js').map(([, text]) => text).join(''), code);
});

test('JSON', () => {
  assert.deepEqual(colors('{"title": "내 블로그", "n": -1.5, "ok": true}', 'json'), [
    'attr:"title"', 'string:"내 블로그"', 'attr:"n"', 'number:-1.5', 'attr:"ok"', 'number:true',
  ]);
});

test('CSS', () => {
  assert.deepEqual(colors('a:hover, .btn { color: #fff; margin: 0 1.5rem !important; }', 'css'), [
    'name:a:hover', 'name:.btn', 'attr:color', 'number:#fff', 'attr:margin', 'number:0', 'number:1.5rem', 'keyword:!important',
  ]);
  assert.deepEqual(colors('@media (min-width: 600px) { #main { --gap: 1px } }', 'css'), [
    'keyword:@media', 'attr:min-width', 'number:600px', 'name:#main', 'attr:--gap', 'number:1px',
  ]);
  has('/* 설명 */ p { background: url(a.png) }', 'css', ['comment:/* 설명 */', 'name:url', 'string:a.png']);
});

test('HTML: 태그, 속성, <script>와 <style> 안쪽', () => {
  assert.deepEqual(colors('<!DOCTYPE html><!-- 주석 --><a href="b.html" hidden>const 1 &amp;</a>', 'html'), [
    'keyword:<!DOCTYPE html>', 'comment:<!-- 주석 -->', 'name:a', 'attr:href', 'string:"b.html"', 'attr:hidden',
    'number:&amp;', 'name:a',
  ]);
  has('<style>p { color: red }</style><script>let a = 1;</script>', 'html', ['name:p', 'attr:color', 'keyword:let', 'number:1', 'name:script']);
});

test('PowerShell', () => {
  assert.deepEqual(colors('Get-ChildItem -Path "D:\\글" | Where-Object { $_.Length -gt 10 } # 큰 파일', 'powershell'), [
    'name:Get-ChildItem', 'attr:-Path', 'string:"D:\\글"', 'name:Where-Object', 'attr:$_', 'keyword:-gt', 'number:10',
    'comment:# 큰 파일',
  ]);
  has('<# 설명 #>\nforeach ($f in $files) { node build.js --watch }', 'ps1', [
    'comment:<# 설명 #>', 'keyword:foreach', 'attr:$f', 'keyword:in', 'name:node', 'attr:--watch',
  ]);
});

test('Bash', () => {
  assert.deepEqual(colors('git commit -m "새 글: 제목" && git push # 배포', 'bash'), [
    'name:git', 'attr:-m', 'string:"새 글: 제목"', 'name:git', 'comment:# 배포',
  ]);
  has('NAME=1\nfor f in *.md; do echo "$f" ${NAME}; done', 'sh', [
    'attr:NAME', 'number:1', 'keyword:for', 'keyword:in', 'keyword:do', 'name:echo', 'attr:${NAME}', 'keyword:done',
  ]);
  has("cat <<'EOF' > a.txt\nif 안내\nEOF\nls", 'bash', ["string:<<'EOF'", 'string:\nif 안내\nEOF', 'name:ls']);
  assert.deepEqual(colors('echo a#b', 'bash'), ['name:echo'], '단어 중간의 #은 주석이 아니다');
});

test('Python', () => {
  assert.deepEqual(colors('@cache\ndef 인사(n=1):\n    """설명"""\n    return f"{n}개" if n else None  # 끝', 'python'), [
    'name:@cache', 'keyword:def', 'name:인사', 'number:1', 'string:"""설명"""', 'keyword:return', 'string:f"{n}개"',
    'keyword:if', 'keyword:else', 'number:None', 'comment:# 끝',
  ]);
});

test('지원하지 않는 언어와 언어 없는 코드 블록은 색칠하지 않는다', () => {
  for (const lang of ['', undefined, 'markdown', 'java', 'constructor', '__proto__']) assert.equal(tokenize('a', lang), null);
  assert.equal(renderMarkdown('```java\nint a = 1;\n```'), '<pre><code class="language-java">int a = 1;</code></pre>');
});

test('HTML 기호를 이스케이프하고, 대문자 언어 이름도 알아본다', () => {
  assert.equal(
    renderMarkdown('```JS\n"<b>"\n```'),
    '<pre><code class="language-JS"><span class="tok-string">&quot;&lt;b&gt;&quot;</span></code></pre>'
  );
});

test('조각을 이어 붙이면 원래 코드와 같다 (프로젝트 파일과 일부러 자른 코드)', () => {
  const root = path.resolve(__dirname, '..');
  const files = ['src/markdown.js', 'src/highlight.js', 'templates/base.html', 'static/css/style.css', 'test/fixtures/blog.config.json'];
  for (const file of files) {
    const code = fs.readFileSync(path.join(root, file), 'utf8');
    for (const lang of ['js', 'json', 'css', 'html', 'powershell', 'bash', 'python']) {
      const pieces = [code, ...Array.from({ length: 20 }, (_, k) => code.slice(k * 37, k * 53 + 11))];
      for (const piece of pieces) {
        assert.equal(tokenize(piece, lang).map(([, text]) => text).join(''), piece, `${file} (${lang})`);
      }
    }
  }
});
