'use strict';

const { escapeHtml } = require('./markdown');

/**
 * 아주 작은 템플릿 엔진
 *   {{ name }}    → 값을 HTML 이스케이프해서 넣는다 (글 제목 등)
 *   {{{ name }}}  → 이미 만든 HTML을 그대로 넣는다 (본문, 목록 등)
 *
 * 반복이나 조건은 템플릿이 아니라 builder.js의 JavaScript에서 처리한다.
 * 템플릿에 쓴 이름에 해당하는 값이 없으면 오타일 가능성이 높으므로 오류를 낸다.
 */
function renderTemplate(template, vars, name = '템플릿') {
  return template.replace(/\{\{\{\s*(\w+)\s*\}\}\}|\{\{\s*(\w+)\s*\}\}/g, (_, raw, escaped) => {
    const key = raw || escaped;
    if (!Object.prototype.hasOwnProperty.call(vars, key)) {
      throw new Error(`${name}: '${key}' 값이 없습니다. 템플릿의 이름을 확인하세요.`);
    }
    const value = vars[key] ?? '';
    return raw ? String(value) : escapeHtml(value);
  });
}

module.exports = { renderTemplate };
