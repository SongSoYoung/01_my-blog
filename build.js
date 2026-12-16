#!/usr/bin/env node
'use strict';

/**
 * 사용법
 *   node build.js                       posts/의 글을 dist/로 빌드한다
 *   node build.js --watch               미리보기: http://localhost:3000, 저장하면 자동 새로고침
 *   node build.js --watch --port 4000   다른 포트로 미리보기
 */

const path = require('node:path');
const { build, BuildError } = require('./src/builder');

function printError(error) {
  if (error instanceof BuildError) {
    console.error(`빌드 실패: 오류 ${error.errors.length}개 (dist/는 바뀌지 않았습니다)`);
    for (const message of error.errors) console.error(`  - ${message}`);
  } else {
    console.error(`빌드 실패: ${error.message}`);
    if (process.env.DEBUG) console.error(error.stack);
  }
}

function runBuild() {
  try {
    const result = build({ rootDir: __dirname });
    for (const warning of result.warnings) console.warn(`경고: ${warning}`);
    const drafts = result.drafts ? `, 초안 ${result.drafts}개 제외` : '';
    const outDir = path.relative(__dirname, result.outDir) || '.';
    console.log(
      `빌드 완료: 글 ${result.posts}개, 태그 ${result.tags}개${drafts} → ${outDir}/ (페이지 ${result.pages}개, ${result.ms}ms)`
    );
  } catch (error) {
    printError(error);
    process.exit(1);
  }
}

async function runWatch(port) {
  const { startDevServer } = require('./src/devserver');
  let dev;
  try {
    dev = await startDevServer({ rootDir: __dirname, port });
  } catch (error) {
    console.error(`미리보기 서버를 켤 수 없습니다: ${error.message}`);
    process.exit(1);
  }
  console.log('');
  console.log(`미리보기: ${dev.url}`);
  console.log('posts/, static/, templates/, blog.config.json을 저장하면 자동으로 다시 빌드합니다.');
  console.log('src/ 또는 build.js를 고쳤다면 미리보기를 껐다가 다시 켜세요. 끄려면 Ctrl+C');
  console.log('');

  const stop = async () => {
    await dev.close();
    console.log('미리보기를 종료했습니다.');
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

const args = process.argv.slice(2);

if (args.includes('--watch')) {
  const portIndex = args.indexOf('--port');
  let port;
  if (portIndex !== -1) {
    port = Number(args[portIndex + 1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      console.error('--port 뒤에는 1~65535 사이의 숫자를 쓰세요. 예: --port 4000');
      process.exit(1);
    }
  }
  runWatch(port);
} else {
  runBuild();
}
