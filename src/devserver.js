'use strict';

/**
 * 미리보기 서버 (node build.js --watch)
 *
 *   1. 처음에 한 번 빌드하고, dist/를 http://localhost:3000 으로 보여 준다.
 *   2. posts/, pages/, static/, templates/, blog.config.json이 바뀌면 다시 빌드한다.
 *   3. 빌드가 끝나면 열려 있는 브라우저를 자동으로 새로고침한다 (Server-Sent Events).
 *   4. 빌드에 실패하면 브라우저 화면 위에 오류를 띄우고, 고쳐서 저장하면 사라진다.
 *
 * 자동 새로고침 스크립트는 이 서버가 HTML을 보낼 때만 끼워 넣는다.
 * dist/에 저장되는 파일에는 들어가지 않는다.
 *
 * Node.js 내장 모듈만 쓴다 (http, fs, path).
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { build, loadConfig, BuildError } = require('./builder');

const RELOAD_PATH = '/__reload';
const DEBOUNCE_MS = 120;
const HEARTBEAT_MS = 30000;
const PORT_TRIES = 10;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// 편집기가 저장할 때 잠깐 만드는 임시 파일은 무시한다
const IGNORED_FILE = /(^|[\\/])(\.#|#|~\$)|(~|\.swp|\.swx|\.tmp|\.crdownload)$/i;

// 브라우저에 끼워 넣는 스크립트: 새로고침 신호를 받고, 빌드 오류를 화면에 띄운다
const CLIENT_SCRIPT = `
<script>
(() => {
  const source = new EventSource('${RELOAD_PATH}');
  let lostConnection = false;

  source.addEventListener('reload', () => location.reload());

  source.addEventListener('build-error', (event) => {
    const errors = JSON.parse(event.data);
    let box = document.getElementById('__build-error');
    if (!box) {
      box = document.createElement('div');
      box.id = '__build-error';
      box.setAttribute('role', 'alert');
      box.style.cssText = 'position:fixed;inset:auto 0 0 0;z-index:2147483647;max-height:60vh;overflow:auto;' +
        'margin:0;padding:16px 20px;background:#2b0f12;color:#ffd7d7;border-top:4px solid #e5484d;' +
        'font:14px/1.6 ui-monospace,Consolas,monospace;white-space:pre-wrap;';
      document.body.appendChild(box);
    }
    box.textContent = '빌드 실패: 고쳐서 저장하면 자동으로 다시 빌드합니다.\\n\\n' +
      errors.map((message) => '• ' + message).join('\\n');
  });

  source.addEventListener('error', () => { lostConnection = true; });
  source.addEventListener('open', () => {
    // 미리보기 서버를 다시 켰을 때 최신 결과를 보여 준다
    if (lostConnection) location.reload();
  });
})();
</script>
`;

function timestamp() {
  return new Date().toTimeString().slice(0, 8);
}

function injectClient(html) {
  const index = html.lastIndexOf('</body>');
  return index === -1 ? html + CLIENT_SCRIPT : html.slice(0, index) + CLIENT_SCRIPT + html.slice(index);
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

/**
 * @param {{ rootDir: string, port?: number, log?: (message: string) => void }} options
 *   port: 0이면 빈 포트를 아무거나 쓴다 (테스트용). 지정한 포트가 사용 중이면 다음 번호를 시도한다.
 * @returns {Promise<{ port: number, url: string, rebuild: () => boolean, close: () => Promise<void> }>}
 */
async function startDevServer({ rootDir, port, log = console.log }) {
  rootDir = path.resolve(rootDir);

  let config;
  try {
    config = loadConfig(rootDir);
  } catch (error) {
    // 설정 파일이 깨져 있어도 서버는 켠다. 고치면 다시 빌드된다.
    config = { postsDir: 'posts', pagesDir: 'pages', staticDir: 'static', templatesDir: 'templates', outDir: 'dist' };
    log(`경고: ${error.message}`);
  }
  const outDir = path.resolve(rootDir, config.outDir);

  const clients = new Set();
  let lastErrors = null;

  function broadcast(event, data = '') {
    for (const res of clients) res.write(`event: ${event}\ndata: ${data}\n\n`);
  }

  function rebuild() {
    try {
      const result = build({ rootDir });
      for (const warning of result.warnings) log(`경고: ${warning}`);
      const drafts = result.drafts ? `, 초안 ${result.drafts}개 제외` : '';
      log(`[${timestamp()}] 빌드 완료: 글 ${result.posts}개, 태그 ${result.tags}개${drafts} (${result.ms}ms)`);
      lastErrors = null;
      broadcast('reload');
      return true;
    } catch (error) {
      lastErrors = error instanceof BuildError ? error.errors : [error.message];
      log(`[${timestamp()}] 빌드 실패: 오류 ${lastErrors.length}개 (브라우저에는 이전 결과가 보입니다)`);
      for (const message of lastErrors) log(`  - ${message}`);
      broadcast('build-error', JSON.stringify(lastErrors));
      return false;
    }
  }

  // ---- HTTP -------------------------------------------------------------

  function openEventStream(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    clients.add(res);
    if (lastErrors) res.write(`event: build-error\ndata: ${JSON.stringify(lastErrors)}\n\n`);
    req.on('close', () => clients.delete(res));
  }

  function sendText(res, status, text, method) {
    const body = injectClient(
      `<!DOCTYPE html><meta charset="utf-8"><title>${status}</title>` +
        `<body style="font-family:sans-serif;padding:2rem"><h1>${status}</h1><p>${text}</p></body>`
    );
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(method === 'HEAD' ? undefined : body);
  }

  /**
   * 없는 주소: 빌드된 404.html을 보여 준다. 404.html의 기준 주소(<base>)는 실제 사이트용
   * (예: /01_my-blog/)이므로, 미리보기 서버의 최상위(/)로 바꿔서 보낸다.
   */
  function sendNotFound(res, pathname, method) {
    const page = path.join(outDir, '404.html');
    if (!fs.existsSync(page)) return sendText(res, 404, `${pathname} 파일이 없습니다.`, method);
    const html = injectClient(fs.readFileSync(page, 'utf8').replace(/<base href="[^"]*">/, '<base href="/">'));
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(method === 'HEAD' ? undefined : html);
  }

  function handleRequest(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === RELOAD_PATH) return openEventStream(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return sendText(res, 400, '잘못된 주소입니다.', req.method);
    }
    if (pathname.includes('\0')) return sendText(res, 400, '잘못된 주소입니다.', req.method);

    // dist 바깥의 파일은 절대 보내지 않는다 (../ 로 빠져나가기 방지)
    let file = path.join(outDir, pathname);
    if (file !== outDir && !file.startsWith(outDir + path.sep)) {
      return sendText(res, 403, '접근할 수 없는 주소입니다.', req.method);
    }

    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return sendNotFound(res, pathname, req.method);
    }
    if (stat.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { Location: `${url.pathname}/${url.search}` });
        return res.end();
      }
      file = path.join(file, 'index.html');
      if (!fs.existsSync(file)) return sendNotFound(res, pathname, req.method);
    }

    const type = MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    let body = fs.readFileSync(file);
    if (type.startsWith('text/html')) body = Buffer.from(injectClient(body.toString('utf8')));
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  // ---- 파일 감시 ---------------------------------------------------------

  let timer = null;
  const changed = new Set();
  function schedule(label) {
    changed.add(label);
    clearTimeout(timer);
    timer = setTimeout(() => {
      log(`[${timestamp()}] 변경 감지: ${[...changed].join(', ')}`);
      changed.clear();
      rebuild();
    }, DEBOUNCE_MS);
  }

  const watchers = [];
  for (const key of ['postsDir', 'pagesDir', 'staticDir', 'templatesDir']) {
    const dir = path.resolve(rootDir, config[key]);
    if (!fs.existsSync(dir)) continue;
    watchers.push(
      fs.watch(dir, { recursive: true }, (event, fileName) => {
        if (fileName && IGNORED_FILE.test(fileName)) return;
        schedule(fileName ? `${config[key]}/${String(fileName).split(path.sep).join('/')}` : config[key]);
      })
    );
  }
  // 설정 파일은 파일 자체가 아니라 폴더를 감시한다 (저장할 때 파일을 바꿔치기하는 편집기 대비)
  watchers.push(
    fs.watch(rootDir, (event, fileName) => {
      if (fileName === 'blog.config.json') schedule('blog.config.json');
    })
  );

  // ---- 시작 --------------------------------------------------------------

  rebuild();

  const server = http.createServer(handleRequest);
  const heartbeat = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, HEARTBEAT_MS);

  const firstPort = port ?? config.devPort ?? 3000;
  let actualPort;
  for (let attempt = 0; ; attempt++) {
    const tryPort = firstPort === 0 ? 0 : firstPort + attempt;
    try {
      actualPort = await listen(server, tryPort);
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || firstPort === 0 || attempt >= PORT_TRIES - 1) {
        clearInterval(heartbeat);
        watchers.forEach((watcher) => watcher.close());
        throw error;
      }
      log(`포트 ${tryPort}는 사용 중이라 ${tryPort + 1}번을 시도합니다.`);
    }
  }

  async function close() {
    clearTimeout(timer);
    clearInterval(heartbeat);
    watchers.forEach((watcher) => watcher.close());
    for (const res of clients) res.end();
    clients.clear();
    await new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  return { port: actualPort, url: `http://localhost:${actualPort}/`, rebuild, close };
}

module.exports = { startDevServer, injectClient, RELOAD_PATH };
