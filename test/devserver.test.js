'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { startDevServer } = require('../src/devserver');

const PROJECT = path.resolve(__dirname, '..');

function makeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-blog-dev-'));
  fs.cpSync(path.join(PROJECT, 'templates'), path.join(dir, 'templates'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'blog.config.json'), path.join(dir, 'blog.config.json'));
  fs.mkdirSync(path.join(dir, 'posts'));
  fs.mkdirSync(path.join(dir, 'pages'));
  fs.mkdirSync(path.join(dir, 'static', 'images'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'static', 'images', 'a.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync(path.join(dir, 'posts', '2026-01-01-a.md'), '---\ntitle: 처음 글\n---\n본문');
  return dir;
}

/** fetch는 주소의 ../를 미리 정리해 버리므로, 경로를 그대로 보내는 요청을 쓴다. */
function rawGet(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** 새로고침 신호(SSE)를 듣는다. waitFor(event)로 특정 신호가 올 때까지 기다린다. */
function listenEvents(port) {
  let buffer = '';
  const waiters = [];
  const req = http.get({ host: '127.0.0.1', port, path: '/__reload' }, (res) => {
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buffer += chunk;
      for (const waiter of [...waiters]) {
        const match = new RegExp(`event: ${waiter.event}\\ndata: (.*)\\n\\n`).exec(buffer);
        if (match) {
          buffer = buffer.slice(match.index + match[0].length);
          waiters.splice(waiters.indexOf(waiter), 1);
          waiter.resolve(match[1]);
        }
      }
    });
  });
  req.on('error', () => {});
  return {
    waitFor(event, ms = 5000) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`'${event}' 신호가 ${ms}ms 안에 오지 않았습니다`)), ms);
        waiters.push({ event, resolve: (data) => (clearTimeout(timer), resolve(data)) });
      });
    },
    close: () => req.destroy(),
  };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('미리보기 서버', async (t) => {
  const dir = makeProject();
  const logs = [];
  const dev = await startDevServer({ rootDir: dir, port: 0, log: (m) => logs.push(m) });
  t.after(async () => {
    await dev.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await t.test('시작할 때 빌드하고 HTML에 새로고침 스크립트를 끼워 넣는다', async () => {
    const res = await rawGet(dev.port, '/');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/html/);
    assert.match(res.body, /<h1 class="intro-title">내 블로그<\/h1>/);
    assert.match(res.body, /new EventSource\('\/__reload'\)/);
    assert.ok(logs.some((m) => m.includes('빌드 완료: 글 1개')));
  });

  await t.test('dist에 저장된 파일에는 스크립트가 들어가지 않는다', () => {
    const saved = fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8');
    assert.ok(!saved.includes('__reload'));
  });

  await t.test('글, 이미지, 한글 주소를 알맞은 형식으로 보낸다', async () => {
    assert.equal((await rawGet(dev.port, '/posts/a.html')).status, 200);
    const svg = await rawGet(dev.port, '/images/a.svg');
    assert.equal(svg.headers['content-type'], 'image/svg+xml');
    assert.ok(!svg.body.includes('__reload'), 'HTML이 아닌 파일에는 끼워 넣지 않는다');
    fs.writeFileSync(path.join(dir, 'dist', '한글.txt'), '가');
    assert.equal((await rawGet(dev.port, `/${encodeURIComponent('한글')}.txt`)).body, '가');
  });

  await t.test('없는 파일은 404, dist 바깥 파일은 절대 보내지 않는다', async () => {
    const missing = await rawGet(dev.port, '/posts/nope/deep.html');
    assert.equal(missing.status, 404);
    assert.match(missing.body, /페이지를 찾을 수 없습니다/, '빌드된 404.html을 보여 준다');
    assert.match(missing.body, /<base href="\/">/, '미리보기에서는 기준 주소를 / 로 바꾼다');
    assert.match(missing.body, /__reload/);

    // 서버 코드까지 들어온 ../ 는 403으로 막는다
    assert.equal((await rawGet(dev.port, '/..%2Fblog.config.json')).status, 403);

    // %2e%2e 나 \ 는 URL 해석 단계에서 /blog.config.json 으로 정리되어 dist 안을 찾는다 (없으므로 404)
    for (const rawPath of ['/%2e%2e/blog.config.json', '/..\\blog.config.json', '/../../blog.config.json']) {
      const res = await rawGet(dev.port, rawPath);
      assert.notEqual(res.status, 200, rawPath);
      assert.ok(!res.body.includes('siteUrl'), `${rawPath}: 설정 파일 내용이 나가면 안 된다`);
    }
  });

  await t.test('글을 저장하면 다시 빌드하고 새로고침 신호를 보낸다', async () => {
    const events = listenEvents(dev.port);
    await delay(200);
    fs.writeFileSync(path.join(dir, 'posts', '2026-01-02-b.md'), '---\ntitle: 새 글\n---\n본문');
    await events.waitFor('reload');
    events.close();
    const res = await rawGet(dev.port, '/');
    assert.match(res.body, /새 글/);
  });

  await t.test('고정 페이지(pages/)를 저장해도 다시 빌드한다', async () => {
    const events = listenEvents(dev.port);
    await delay(200);
    fs.writeFileSync(path.join(dir, 'pages', 'about.md'), '---\ntitle: 소개\n---\n바뀐 소개');
    await events.waitFor('reload');
    events.close();
    assert.match((await rawGet(dev.port, '/about.html')).body, /바뀐 소개/);
  });

  await t.test('빌드가 실패하면 오류 신호를 보내고, 고치면 다시 새로고침', async () => {
    const events = listenEvents(dev.port);
    await delay(200);
    const broken = path.join(dir, 'posts', '2026-01-03-c.md');
    fs.writeFileSync(broken, '---\ndate: 2026-01-03\n---\n제목 없음');
    const data = await events.waitFor('build-error');
    assert.match(JSON.parse(data).join('\n'), /posts\/2026-01-03-c\.md: 'title'/);

    // 실패 중에도 이전 결과는 계속 보인다
    assert.equal((await rawGet(dev.port, '/posts/b.html')).status, 200);

    fs.writeFileSync(broken, '---\ntitle: 고친 글\n---\n본문');
    await events.waitFor('reload');
    events.close();
    assert.equal((await rawGet(dev.port, '/posts/c.html')).status, 200);
  });

  await t.test('실패 상태에서 새로 접속한 브라우저에도 오류를 바로 보여 준다', async () => {
    const events = listenEvents(dev.port);
    await delay(200);
    fs.writeFileSync(path.join(dir, 'posts', '2026-01-04-d.md'), '---\ntitle: d\ndate: 2026-13-01\n---\n');
    await events.waitFor('build-error');
    events.close();

    const late = listenEvents(dev.port);
    const data = await late.waitFor('build-error', 2000);
    late.close();
    assert.match(data, /2026-13-01/);
  });
});

test('사용 중인 포트면 다음 포트를 쓴다', async (t) => {
  const blocker = http.createServer();
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const busyPort = blocker.address().port;
  const dir = makeProject();
  const logs = [];
  const dev = await startDevServer({ rootDir: dir, port: busyPort, log: (m) => logs.push(m) });
  t.after(async () => {
    await dev.close();
    blocker.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  assert.notEqual(dev.port, busyPort);
  assert.ok(logs.some((m) => m.includes(`포트 ${busyPort}는 사용 중`)));
});
