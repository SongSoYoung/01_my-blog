'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFrontMatter } = require('../src/frontmatter');

test('기본 항목을 읽는다', () => {
  const { data, body } = parseFrontMatter(
    '---\ntitle: 첫 번째 글\ndate: 2026-12-11\ntags: [일상, 블로그]\ndraft: false\n---\n\n본문'
  );
  assert.deepEqual(data, { title: '첫 번째 글', date: '2026-12-11', tags: ['일상', '블로그'], draft: false });
  assert.equal(body, '\n본문');
});

test('따옴표 값, 콜론이 들어간 값, 불리언', () => {
  const { data } = parseFrontMatter('---\ntitle: "제목: 부제"\nnote: \'작은따옴표\'\ndraft: true\n---\n');
  assert.equal(data.title, '제목: 부제');
  assert.equal(data.note, '작은따옴표');
  assert.equal(data.draft, true);
});

test('여러 줄 목록 형식의 배열', () => {
  const { data } = parseFrontMatter('---\ntags:\n  - 일상\n  - "개발"\n---\n');
  assert.deepEqual(data.tags, ['일상', '개발']);
});

test('빈 배열과 주석 줄', () => {
  const { data } = parseFrontMatter('---\n# 주석입니다\ntags: []\n---\n');
  assert.deepEqual(data.tags, []);
});

test('front matter가 없으면 전체가 본문', () => {
  const { data, body } = parseFrontMatter('# 제목\n\n본문');
  assert.deepEqual(data, {});
  assert.equal(body, '# 제목\n\n본문');
});

test('Windows 줄바꿈(CRLF)과 BOM을 처리한다', () => {
  const { data, body } = parseFrontMatter('﻿---\r\ntitle: 윈도우\r\n---\r\n본문\r\n');
  assert.equal(data.title, '윈도우');
  assert.equal(body, '본문\n');
});

test('값 안의 ---는 닫는 줄로 보지 않는다', () => {
  const { data, body } = parseFrontMatter('---\ntitle: a---\n---\n본문');
  assert.equal(data.title, 'a---');
  assert.equal(body, '본문');
});

test('비어 있는 front matter', () => {
  const { data, body } = parseFrontMatter('---\n---\n본문');
  assert.deepEqual(data, {});
  assert.equal(body, '본문');
});

test('닫는 ---가 없으면 파일 이름과 함께 오류', () => {
  assert.throws(() => parseFrontMatter('---\ntitle: 제목\n본문', 'a.md'), /a\.md: .*닫는 '---'/);
});

test('형식이 틀린 줄은 줄 번호와 함께 오류', () => {
  assert.throws(() => parseFrontMatter('---\ntitle: 제목\n이상한 줄\n---\n', 'b.md'), /b\.md:3: /);
});

test('같은 항목이 두 번 나오면 오류', () => {
  assert.throws(() => parseFrontMatter('---\ntitle: a\ntitle: b\n---\n', 'c.md'), /c\.md:3: 'title'/);
});
