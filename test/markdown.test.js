'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderMarkdown: md } = require('../src/markdown');

// ---------------------------------------------------------------------------
// 제목과 문단
// ---------------------------------------------------------------------------

test('제목 1~6단계와 앵커 id', () => {
  assert.equal(md('# 제목'), '<h1 id="제목">제목</h1>');
  assert.equal(md('###### 여섯'), '<h6 id="여섯">여섯</h6>');
  assert.equal(md('## Hello World!'), '<h2 id="hello-world">Hello World!</h2>');
});

test('같은 제목이 반복되면 id에 번호를 붙인다', () => {
  assert.equal(md('## 목록\n\n## 목록'), '<h2 id="목록">목록</h2>\n<h2 id="목록-1">목록</h2>');
});

test('#바로 뒤에 공백이 없으면 제목이 아니다', () => {
  assert.equal(md('#해시태그'), '<p>#해시태그</p>');
});

test('문단은 빈 줄로 나뉘고, 이어진 줄은 같은 문단', () => {
  assert.equal(md('첫 줄\n둘째 줄\n\n새 문단'), '<p>첫 줄\n둘째 줄</p>\n<p>새 문단</p>');
});

test('줄 끝 공백 두 칸이나 백슬래시는 강제 줄바꿈', () => {
  assert.equal(md('가  \n나'), '<p>가<br>\n나</p>');
  assert.equal(md('가\\\n나'), '<p>가<br>\n나</p>');
});

// ---------------------------------------------------------------------------
// 인라인
// ---------------------------------------------------------------------------

test('굵게, 기울임, 취소선', () => {
  assert.equal(md('**굵게** *기울임* ~~취소~~'), '<p><strong>굵게</strong> <em>기울임</em> <del>취소</del></p>');
  assert.equal(md('__굵게__ _기울임_'), '<p><strong>굵게</strong> <em>기울임</em></p>');
});

test('한글 조사가 바로 붙어도 강조된다', () => {
  assert.equal(md('**블로그**를 만들어요'), '<p><strong>블로그</strong>를 만들어요</p>');
});

test('형광펜: 조사 연결, 다른 문법과 함께, 줄바꿈', () => {
  assert.equal(md('==중요한 부분==은 여기'), '<p><mark>중요한 부분</mark>은 여기</p>');
  assert.equal(md('이것은==중요==하고 "==둘=="'), '<p>이것은<mark>중요</mark>하고 &quot;<mark>둘</mark>&quot;</p>');
  assert.equal(md('==**굵게**== **==반대로==**'), '<p><mark><strong>굵게</strong></mark> <strong><mark>반대로</mark></strong></p>');
  assert.equal(md('==[링크](a.html)와 `코드`=='), '<p><mark><a href="a.html">링크</a>와 <code>코드</code></mark></p>');
  assert.equal(md('==첫 줄\n둘째 줄=='), '<p><mark>첫 줄\n둘째 줄</mark></p>');
  assert.equal(md('==<b>=='), '<p><mark>&lt;b&gt;</mark></p>');
});

test('형광펜: 비교 기호, 코드, 주소, 이스케이프는 그대로', () => {
  for (const text of ['a == b 그리고 c == d', 'a==b 그리고 c==d', 'a===b, c===d', 'a!==b, c!==d', '=====', '== 공백 ==', '====', '==안 닫음']) {
    assert.equal(md(text), `<p>${text}</p>`);
  }
  assert.equal(md('`==코드==`'), '<p><code>==코드==</code></p>');
  assert.match(md('```\n==코드==\n```'), />==코드==/);
  assert.match(md('https://a.com/?q==x== 끝'), /href="https:\/\/a\.com\/\?q==x=="/);
  assert.equal(md('\\==글자=='), '<p>==글자==</p>');
});

test('단어 안의 밑줄(snake_case)은 강조가 아니다', () => {
  assert.equal(md('my_var_name'), '<p>my_var_name</p>');
});

test('인라인 코드 안은 해석하지 않고 이스케이프한다', () => {
  assert.equal(md('`**a** <b>`'), '<p><code>**a** &lt;b&gt;</code></p>');
  assert.equal(md('`` a`b ``'), '<p><code>a`b</code></p>');
});

test('링크, 제목 속성, 링크 글자 안의 강조', () => {
  assert.equal(md('[링크](https://a.com)'), '<p><a href="https://a.com">링크</a></p>');
  assert.equal(md('[a](b.html "설명")'), '<p><a href="b.html" title="설명">a</a></p>');
  assert.equal(md('[**굵은** 링크](x)'), '<p><a href="x"><strong>굵은</strong> 링크</a></p>');
});

test('이미지', () => {
  assert.equal(
    md('![견본 *이미지*](images/a.svg)'),
    '<p><img src="images/a.svg" alt="견본 이미지" loading="lazy"></p>'
  );
});

test('resolveUrl로 링크와 이미지 주소를 바꿀 수 있다', () => {
  const html = md('[a](x.html) ![b](images/b.png)', { resolveUrl: (url, kind) => `${kind}:${url}` });
  assert.equal(html, '<p><a href="link:x.html">a</a> <img src="image:images/b.png" alt="b" loading="lazy"></p>');
});

test('그냥 쓴 URL은 자동 링크, 끝의 문장 부호와 한글 조사는 제외', () => {
  assert.equal(md('주소: https://a.com/x.'), '<p>주소: <a href="https://a.com/x">https://a.com/x</a>.</p>');
  assert.equal(md('https://a.com입니다'), '<p><a href="https://a.com">https://a.com</a>입니다</p>');
  assert.equal(md('<https://a.com>'), '<p><a href="https://a.com">https://a.com</a></p>');
});

test('링크 주소 안의 밑줄이 강조로 바뀌지 않는다', () => {
  assert.equal(md('https://a.com/my_page_name'), '<p><a href="https://a.com/my_page_name">https://a.com/my_page_name</a></p>');
});

test('백슬래시로 기호를 글자 그대로 쓴다', () => {
  assert.equal(md('\\*별표\\* \\# \\`'), '<p>*별표* # `</p>');
});

// ---------------------------------------------------------------------------
// 안전
// ---------------------------------------------------------------------------

test('본문의 HTML 태그는 실행되지 않고 글자로 보인다', () => {
  assert.equal(md('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.equal(md('a < b && c > d'), '<p>a &lt; b &amp;&amp; c &gt; d</p>');
});

test('javascript: 같은 위험한 주소는 #으로 바꾼다', () => {
  assert.equal(md('[클릭](javascript:alert(1))'), '<p><a href="#">클릭</a>)</p>');
  assert.equal(md('![x](data:image/svg+xml,abc)'), '<p><img src="#" alt="x" loading="lazy"></p>');
});

test('속성 값의 따옴표를 이스케이프한다', () => {
  assert.equal(md('[a](x "say \\"hi")'), '<p>[a](x &quot;say &quot;hi&quot;)</p>');
  assert.equal(md('![a"b](x.png)'), '<p><img src="x.png" alt="a&quot;b" loading="lazy"></p>');
});

// ---------------------------------------------------------------------------
// 수평선, 인용문
// ---------------------------------------------------------------------------

test('수평선', () => {
  assert.equal(md('---'), '<hr>');
  assert.equal(md('* * *'), '<hr>');
  assert.equal(md('___'), '<hr>');
});

test('인용문, 여러 문단, 안쪽 문법', () => {
  assert.equal(md('> 한 줄'), '<blockquote>\n<p>한 줄</p>\n</blockquote>');
  assert.equal(
    md('> 첫 문단\n>\n> **둘째** 문단'),
    '<blockquote>\n<p>첫 문단</p>\n<p><strong>둘째</strong> 문단</p>\n</blockquote>'
  );
});

// ---------------------------------------------------------------------------
// 목록
// ---------------------------------------------------------------------------

test('순서 없는 목록', () => {
  assert.equal(md('- 가\n- 나'), '<ul>\n<li>가</li>\n<li>나</li>\n</ul>');
  assert.equal(md('* 가\n+ 나'), '<ul>\n<li>가</li>\n</ul>\n<ul>\n<li>나</li>\n</ul>');
});

test('순서 있는 목록과 시작 번호', () => {
  assert.equal(md('1. 가\n2. 나'), '<ol>\n<li>가</li>\n<li>나</li>\n</ol>');
  assert.equal(md('3. 셋\n4. 넷'), '<ol start="3">\n<li>셋</li>\n<li>넷</li>\n</ol>');
});

test('중첩 목록', () => {
  assert.equal(
    md('- 가\n  - 가-1\n  - 가-2\n- 나'),
    '<ul>\n<li>가\n<ul>\n<li>가-1</li>\n<li>가-2</li>\n</ul></li>\n<li>나</li>\n</ul>'
  );
  assert.equal(
    md('1. 하나\n   1. 하나-1\n2. 둘'),
    '<ol>\n<li>하나\n<ol>\n<li>하나-1</li>\n</ol></li>\n<li>둘</li>\n</ol>'
  );
});

test('항목 사이에 빈 줄이 있으면 문단으로 감싼다', () => {
  assert.equal(md('- 가\n\n- 나'), '<ul>\n<li><p>가</p></li>\n<li><p>나</p></li>\n</ul>');
});

test('체크박스 목록', () => {
  assert.equal(
    md('- [x] 완료\n- [ ] 할 일'),
    '<ul class="contains-task-list">\n' +
      '<li class="task-list-item"><input type="checkbox" disabled checked> 완료</li>\n' +
      '<li class="task-list-item"><input type="checkbox" disabled> 할 일</li>\n</ul>'
  );
});

test('문장 중간의 "2026. 12월"은 목록이 아니다', () => {
  assert.equal(md('올해는\n2026. 12월에 시작'), '<p>올해는\n2026. 12월에 시작</p>');
});

test('목록 다음 문단은 빈 줄로 끝난다', () => {
  assert.equal(md('- 가\n\n문단'), '<ul>\n<li>가</li>\n</ul>\n<p>문단</p>');
});

// ---------------------------------------------------------------------------
// 코드 블록
// ---------------------------------------------------------------------------

test('코드 블록: 언어 클래스, 이스케이프, 안쪽 문법 무시', () => {
  assert.equal(
    md('```js\nconst a = 1 < 2; // **x**\n```'),
    '<pre><code class="language-js"><span class="tok-keyword">const</span> a = <span class="tok-number">1</span> &lt; <span class="tok-number">2</span>; <span class="tok-comment">// **x**</span></code></pre>'
  );
});

test('코드 블록: 언어 없음, 들여쓰기와 빈 줄 유지', () => {
  assert.equal(md('```\n가\n\n  나\n```'), '<pre><code>가\n\n  나</code></pre>');
});

test('코드 블록: ~~~ 울타리와 안쪽의 ```', () => {
  assert.equal(md('~~~\n```\n~~~'), '<pre><code>```</code></pre>');
});

test('코드 블록: 닫는 줄이 없으면 문서 끝까지', () => {
  assert.equal(md('```\n가'), '<pre><code>가</code></pre>');
});

test('코드 블록 안의 # 은 제목이 아니다', () => {
  assert.equal(md('```\n# 주석\n```'), '<pre><code># 주석</code></pre>');
});

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

test('표: 머리행, 정렬, 스크롤 상자로 감싸기', () => {
  assert.equal(
    md('| 이름 | 날짜 |\n|---|:---:|\n| **가** | 1 |'),
    '<div class="table-wrap" tabindex="0" role="region" aria-label="표">\n<table>\n<thead>\n' +
      '<tr><th class="cell-short">이름</th><th class="cell-short" style="text-align: center">날짜</th></tr>\n</thead>\n<tbody>\n' +
      '<tr><td class="cell-short"><strong>가</strong></td><td class="cell-short" style="text-align: center">1</td></tr>\n</tbody>\n</table>\n</div>'
  );
});

test('표: 12자 이하 칸만 cell-short (마크다운 기호는 세지 않음), 빈 칸은 표시 없음', () => {
  const html = md('| a | b | c |\n|---|---|---|\n| 2026-12-14 | 열두 글자를 넘는 긴 문장입니다 | |\n| **[열두글자짜리링크제목](https://example.com/very/long)** | x | y |');
  assert.match(html, /<td class="cell-short">2026-12-14<\/td>/);
  assert.match(html, /<td>열두 글자를 넘는 긴 문장입니다<\/td>/);
  assert.match(html, /<td><\/td>/);
  assert.match(html, /<td class="cell-short"><strong><a href/);
});

test('표: 칸이 모자라면 빈 칸, 넘치면 버림, \\| 는 글자', () => {
  const html = md('a | b\n--|--:\n1\n2 | 3 | 4\nx \\| y | z');
  assert.match(html, /<tr><td class="cell-short">1<\/td><td style="text-align: right"><\/td><\/tr>/);
  assert.match(html, /<tr><td class="cell-short">2<\/td><td class="cell-short" style="text-align: right">3<\/td><\/tr>/);
  assert.match(html, /<tr><td class="cell-short">x \| y<\/td>/);
});

test('구분 줄이 없으면 표가 아니다', () => {
  assert.equal(md('a | b\nc | d'), '<p>a | b\nc | d</p>');
});

test('문단 바로 다음 줄에서 표가 시작될 수 있다', () => {
  assert.match(md('설명\n| a |\n|---|\n| 1 |'), /^<p>설명<\/p>\n<div class="table-wrap"/);
});

// ---------------------------------------------------------------------------
// 기타
// ---------------------------------------------------------------------------

test('Windows 줄바꿈(CRLF)', () => {
  assert.equal(md('# 제목\r\n\r\n본문\r\n'), '<h1 id="제목">제목</h1>\n<p>본문</p>');
});

test('빈 문서', () => {
  assert.equal(md(''), '');
});
