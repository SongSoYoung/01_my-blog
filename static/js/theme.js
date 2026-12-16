/*
 * 다크 모드 전환 버튼 (PLAN.md 8절)
 *
 *   - 처음에는 운영체제 설정을 따른다 (CSS의 prefers-color-scheme).
 *   - 버튼을 누르면 밝게/어둡게를 바꾸고, 선택을 localStorage('theme')에 저장한다.
 *   - 페이지를 열 때 저장된 선택을 적용하는 일은 <head> 안의 짧은 스크립트가 한다.
 *     (CSS보다 먼저 적용해야 흰 화면이 번쩍이지 않으므로 이 파일이 아니라 head에 있다)
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'theme';
  var root = document.documentElement;
  var button = document.querySelector('.theme-toggle');
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  if (!button) return;

  function currentTheme() {
    var chosen = root.getAttribute('data-theme');
    if (chosen === 'light' || chosen === 'dark') return chosen;
    return systemDark.matches ? 'dark' : 'light';
  }

  function updateButton() {
    var dark = currentTheme() === 'dark';
    var label = dark ? '밝은 화면으로 전환' : '어두운 화면으로 전환';
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
  }

  function save(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      // 저장소를 쓸 수 없는 환경(일부 사생활 보호 모드 등)에서는 이번 페이지에만 적용한다
    }
  }

  button.addEventListener('click', function () {
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    save(next);
    updateButton();
  });

  // 직접 고른 적이 없을 때 운영체제 설정이 바뀌면 버튼 설명도 맞춘다
  if (systemDark.addEventListener) {
    systemDark.addEventListener('change', updateButton);
  }

  button.hidden = false;
  updateButton();
})();
