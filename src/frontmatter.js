'use strict';

/**
 * 마크다운 파일 맨 위의 front matter(글 정보)를 읽는다.
 *
 *   ---
 *   title: 첫 번째 글
 *   date: 2026-12-11
 *   tags: [일상, 블로그]
 *   draft: false
 *   ---
 *
 * YAML 전체가 아니라 블로그에 필요한 부분만 지원한다.
 *   - key: value            (문자열, 따옴표로 감싼 문자열)
 *   - key: true / false     (불리언)
 *   - key: [a, b, c]        (한 줄 배열)
 *   - key:                  (아래 줄에 "- 항목"을 나열하는 배열)
 *       - a
 *       - b
 *   - # 으로 시작하는 줄은 주석
 *
 * 날짜 같은 값의 검사는 빌드 단계에서 한다. 여기서는 읽기만 한다.
 */

const KEY_LINE = /^([A-Za-z_][\w-]*)[ \t]*:[ \t]*(.*)$/;
const LIST_ITEM = /^[ \t]+-[ \t]+(.*)$/;
// 닫는 '---'는 반드시 줄 맨 앞에 있어야 한다 (값 안의 '---'와 구분).
const BLOCK = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;

function unquote(value) {
  const v = value.trim();
  if (v.length >= 2 && ((v[0] === '"' && v.endsWith('"')) || (v[0] === "'" && v.endsWith("'")))) {
    return v.slice(1, -1);
  }
  return v;
}

function parseValue(raw) {
  const v = raw.trim();
  if (v === '') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v.startsWith('[') && v.endsWith(']')) {
    return v
      .slice(1, -1)
      .split(',')
      .map(unquote)
      .filter((item) => item !== '');
  }
  return unquote(v);
}

/**
 * @param {string} source  파일 전체 내용
 * @param {string} [fileName]  오류 메시지에 표시할 파일 이름
 * @returns {{ data: Record<string, any>, body: string }}
 */
function parseFrontMatter(source, fileName = '(알 수 없는 파일)') {
  const text = String(source).replace(/^﻿/, '').replace(/\r\n?/g, '\n');

  if (!/^---[ \t]*\n/.test(text)) {
    return { data: {}, body: text };
  }

  const match = BLOCK.exec(text);
  if (!match) {
    throw new Error(`${fileName}: front matter를 닫는 '---' 줄을 찾을 수 없습니다.`);
  }

  const data = {};
  let lastKey = null;
  const lines = (match[1] || '').split('\n');

  lines.forEach((line, index) => {
    const lineNo = index + 2; // 파일의 1번째 줄은 '---'
    if (line.trim() === '' || line.trim().startsWith('#')) return;

    const item = LIST_ITEM.exec(line);
    if (item) {
      if (lastKey === null || (data[lastKey] !== null && !Array.isArray(data[lastKey]))) {
        throw new Error(`${fileName}:${lineNo}: 목록 항목(- ...) 앞에 'key:' 줄이 필요합니다.`);
      }
      if (data[lastKey] === null) data[lastKey] = [];
      data[lastKey].push(unquote(item[1]));
      return;
    }

    const pair = KEY_LINE.exec(line);
    if (!pair) {
      throw new Error(`${fileName}:${lineNo}: 'key: value' 형식이 아닙니다 → ${line.trim()}`);
    }
    const [, key, raw] = pair;
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      throw new Error(`${fileName}:${lineNo}: '${key}' 항목이 두 번 나옵니다.`);
    }
    data[key] = parseValue(raw);
    lastKey = key;
  });

  return { data, body: text.slice(match[0].length) };
}

module.exports = { parseFrontMatter };
