'use strict';

// ARK: Survival Ascended 管理画面（Phase 3）。設計: docs\04_admin_webui_design.md
// Node.js 標準モジュールのみ。127.0.0.1:8091 だけで待ち受ける。
const http = require('http');
const fs = require('fs');
const path = require('path');
const P = require('./paths');
const auth = require('./auth');
const control = require('./server_control');
const scheduler = require('./scheduler');
const history = require('./history');
const settings = require('./settings');
const backups = require('./backups');
const launch = require('./launch');
const lists = require('./lists');
const curseforge = require('./curseforge');

const HOST = '127.0.0.1';
// WEBUI_PORT は動作確認用（通常は 8091）
const PORT = Number(process.env.WEBUI_PORT) || 8091;
// 画面とサーバーの版が食い違う（画面更新後に webui を再起動していない）ことを検知する番号
const API_VERSION = 4;
const COOKIE = 'ark_webui_sid';
const ALLOWED_HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];

const STATIC = {
  '/': ['index.html', 'text/html', true],
  '/app.js': ['app.js', 'text/javascript', true],
  '/phase3.js': ['phase3.js', 'text/javascript', true],
  '/login.html': ['login.html', 'text/html', false],
  '/login.js': ['login.js', 'text/javascript', false],
  '/style.css': ['style.css', 'text/css', false],
};

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
};

function sendJson(res, status, obj, headers) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(obj));
}

function sessionId(req) {
  const m = new RegExp(`(?:^|;)\\s*${COOKIE}=([0-9a-f]{64})`).exec(req.headers.cookie || '');
  return m && m[1];
}

const sessionCookie = (sid, extra = '') => ({ 'Set-Cookie': `${COOKIE}=${sid}; HttpOnly; SameSite=Strict; Path=/${extra}` });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 65536) req.destroy(new Error('リクエストが大きすぎます'));
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) || {} : {});
      } catch {
        reject(new control.OpError(400, 'JSONの解析に失敗しました'));
      }
    });
    req.on('error', reject);
  });
}

// ログ末尾。万一パスワードが出力されていても画面に出さない。
function tailLog(lines) {
  let text;
  try {
    const size = fs.statSync(P.SERVER_LOG).size;
    const length = Math.min(size, 128 * 1024);
    const buf = Buffer.alloc(length);
    const fd = fs.openSync(P.SERVER_LOG, 'r');
    try {
      fs.readSync(fd, buf, 0, length, size - length);
    } finally {
      fs.closeSync(fd);
    }
    text = buf.toString('utf8');
  } catch {
    return [];
  }
  let secrets = [];
  try {
    secrets = [...fs.readFileSync(P.GUS, 'utf8').matchAll(/^[ \t]*Server(?:Admin)?Password[ \t]*=[ \t]*([^\r\n]*[^\s])/gm)].map((m) => m[1]);
  } catch { /* INI が無ければ伏せる値も無い */ }
  for (const s of secrets) text = text.split(s).join('***');
  return text.split(/\r?\n/).filter(Boolean).slice(-lines);
}

const PUBLIC_API = {
  'GET /api/auth/status': (req, res) =>
    sendJson(res, 200, { setupRequired: !auth.authFileExists(), loggedIn: auth.touchSession(sessionId(req)) }),
  'POST /api/auth/setup': async (req, res) => {
    const { password } = await readBody(req);
    try {
      auth.setupPassword(password);
    } catch (e) {
      throw new control.OpError(400, e.message);
    }
    history.record('auth', true, '初期パスワードを設定');
    sendJson(res, 200, { ok: true });
  },
  'POST /api/auth/login': async (req, res) => {
    const { password } = await readBody(req);
    const result = auth.checkPassword(password);
    if (result === 'locked') throw new control.OpError(429, '失敗が続いたため5分間ログインできません');
    if (result !== 'ok') throw new control.OpError(401, 'パスワードが違います');
    sendJson(res, 200, { ok: true }, sessionCookie(auth.createSession()));
  },
};

const PRIVATE_API = {
  'POST /api/auth/logout': (req, res) => {
    auth.destroySession(sessionId(req));
    sendJson(res, 200, { ok: true }, sessionCookie('', '; Max-Age=0'));
  },
  'POST /api/auth/password': async (req, res) => {
    const { current, next } = await readBody(req);
    const result = auth.checkPassword(current);
    if (result === 'locked') throw new control.OpError(429, '失敗が続いたため5分間操作できません');
    if (result !== 'ok') throw new control.OpError(400, '現在のパスワードが違います');
    try {
      auth.changePassword(next);
    } catch (e) {
      throw new control.OpError(400, e.message);
    }
    history.record('auth', true, 'パスワードを変更');
    sendJson(res, 200, { ok: true });
  },
  'GET /api/server/status': async (req, res) =>
    sendJson(res, 200, {
      apiVersion: API_VERSION,
      ...(await control.getStatus()),
      schedule: scheduler.get(),
      lastResult: control.getLastResult(),
      pendingCount: settings.pendingCount(),
    }),
  'POST /api/server/start': async (req, res) => {
    await control.start();
    sendJson(res, 202, { ok: true });
  },
  'POST /api/server/stop': (req, res) => stopOrRestart('stop', req, res),
  'POST /api/server/restart': (req, res) => stopOrRestart('restart', req, res),
  'POST /api/schedule/cancel': (req, res) => {
    scheduler.cancel();
    sendJson(res, 200, { ok: true });
  },
  'POST /api/world/save': async (req, res) => sendJson(res, 200, { ok: true, message: await control.saveWorld() }),

  'GET /api/settings': (req, res) => sendJson(res, 200, { items: settings.view() }),
  'POST /api/settings/save': async (req, res) => {
    const { changes, apply } = await readBody(req);
    const mode = (apply && apply.mode) || 'hold';
    if (!['hold', 'delay5', 'at'].includes(mode)) throw new control.OpError(400, '反映方法が不正です');
    if (mode !== 'hold') scheduler.resolveTime(mode, apply.at); // 保存前に時刻を検証する
    const result = await control.saveSettings(changes);
    if (!result.written && result.pending && mode !== 'hold') {
      result.schedule = scheduler.schedule('restart', mode, apply.at, true);
    }
    cancelRestartIfNothingPending();
    sendJson(res, 200, { ok: true, ...result });
  },
  'GET /api/pending': (req, res) => sendJson(res, 200, { items: settings.pendingView() }),
  'POST /api/pending/discard': async (req, res) => {
    const { key } = await readBody(req);
    await control.discardPending(typeof key === 'string' ? key : null);
    cancelRestartIfNothingPending();
    sendJson(res, 200, { ok: true });
  },
  'POST /api/pending/overwrite': async (req, res) => {
    const { key } = await readBody(req);
    await control.overwriteConflict(key);
    sendJson(res, 200, { ok: true });
  },
  'POST /api/pending/apply': async (req, res) => sendJson(res, 200, { ok: true, message: await control.applyNow() }),

  'GET /api/players': async (req, res) => sendJson(res, 200, await control.players()),
  'POST /api/players/kick': async (req, res) => {
    const { id } = await readBody(req);
    sendJson(res, 200, { ok: true, message: await control.kick(id) });
  },
  'POST /api/chat': async (req, res) => {
    const { type, message } = await readBody(req);
    await control.chat(type, message);
    sendJson(res, 200, { ok: true });
  },

  'GET /api/backups': (req, res) => sendJson(res, 200, backups.list()),
  'POST /api/backups': async (req, res) => sendJson(res, 200, { ok: true, message: await control.createBackup() }),
  'POST /api/backups/restore': async (req, res) => {
    const { name, scope, confirm } = await readBody(req);
    await control.restoreBackup(name, scope, confirm);
    scheduler.clear();
    sendJson(res, 202, { ok: true });
  },
  'GET /api/launch': (req, res) =>
    sendJson(res, 200, { next: launch.next(), defaults: launch.batDefaults(), maps: launch.maps() }),
  'POST /api/launch/save': async (req, res) => {
    await control.saveLaunch(await readBody(req));
    sendJson(res, 200, { ok: true });
  },
  'POST /api/launch/reset': async (req, res) => {
    await control.resetLaunch();
    sendJson(res, 200, { ok: true });
  },
  'POST /api/map/switch': async (req, res) => {
    const { map, mode, at } = await readBody(req);
    control.checkMap(map);
    const s = await control.getStatus();
    if (s.state === 'stopped' || mode === 'now') {
      control.beginMapSwitch(map, '即時マップ切替');
      scheduler.clear();
      return sendJson(res, 202, { ok: true });
    }
    if (s.state !== 'running') throw new control.OpError(409, 'サーバーの起動完了後に操作してください');
    sendJson(res, 200, { ok: true, schedule: scheduler.schedule('map', mode, at, false, map) });
  },
  // CurseForge（キーは webui\.env から読む。画面には状態だけを返す）
  'GET /api/cf/status': (req, res) => sendJson(res, 200, { key: curseforge.keyState() }),
  'POST /api/cf/search': async (req, res) => sendJson(res, 200, await curseforge.search(await readBody(req))),
  'POST /api/cf/lookup': async (req, res) => {
    const { ids } = await readBody(req);
    sendJson(res, 200, { items: await curseforge.lookup(ids) });
  },
  'GET /api/mods': (req, res) => {
    const next = launch.next();
    sendJson(res, 200, { mods: launch.mods(), active: next.mods, previous: launch.previousMods() });
  },
  'POST /api/mods/save': async (req, res) => {
    const { mods } = await readBody(req);
    sendJson(res, 200, { ok: true, ...(await control.saveMods(mods)) });
  },
  'POST /api/update/check': async (req, res) => sendJson(res, 200, await control.checkUpdate()),
  'POST /api/update/apply': (req, res) => {
    control.beginUpdate();
    scheduler.clear();
    sendJson(res, 202, { ok: true });
  },
  'GET /api/lists': (req, res) => sendJson(res, 200, { admin: lists.ids('admin'), join: lists.ids('join'), bans: lists.bans() }),
  'POST /api/lists/add': async (req, res) => {
    const { kind, id } = await readBody(req);
    await control.editList('add', kind, id);
    sendJson(res, 200, { ok: true });
  },
  'POST /api/lists/remove': async (req, res) => {
    const { kind, id } = await readBody(req);
    await control.editList('remove', kind, id);
    sendJson(res, 200, { ok: true });
  },
  'POST /api/players/ban': async (req, res) => {
    const { id } = await readBody(req);
    sendJson(res, 200, { ok: true, message: await control.ban(id, false) });
  },
  'POST /api/players/unban': async (req, res) => {
    const { id } = await readBody(req);
    sendJson(res, 200, { ok: true, message: await control.ban(id, true) });
  },
  'POST /api/rcon/exec': async (req, res) => {
    const { command, argument } = await readBody(req);
    sendJson(res, 200, { ok: true, message: await control.rconCommand(command, argument) });
  },
  'GET /api/logs/tail': (req, res) => sendJson(res, 200, { lines: tailLog(50) }),
  'GET /api/history': (req, res) => sendJson(res, 200, { items: history.list(50) }),
};

// 停止・再起動（即時 / 5分後 / 時刻指定）
async function stopOrRestart(kind, req, res) {
  const { mode, at, fromSettings } = await readBody(req);
  if (mode === 'now') {
    if (kind === 'stop') control.beginStop('即時停止');
    else control.beginRestart('即時再起動');
    scheduler.clear();
    return sendJson(res, 202, { ok: true });
  }
  const s = await control.getStatus();
  if (s.state !== 'running' && s.state !== 'starting') throw new control.OpError(409, 'サーバーは起動していません');
  sendJson(res, 200, { ok: true, schedule: scheduler.schedule(kind, mode, at, kind === 'restart' && fromSettings === true && settings.pendingCount() > 0) });
}

// 保存に伴う再起動予約は、未反映の変更がなくなったら取り消す
function cancelRestartIfNothingPending() {
  const s = scheduler.get();
  if (s && s.fromSettings && !settings.pendingCount()) scheduler.cancel();
}

async function handle(req, res) {
  // 待受は 127.0.0.1 のみだが、二重の安全策として送信元と Host も確認する
  const remote = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (remote !== '127.0.0.1' || !ALLOWED_HOSTS.includes(req.headers.host)) {
    return sendJson(res, 403, { error: `このPCの http://127.0.0.1:${PORT} からのみ利用できます` });
  }
  const { pathname } = new URL(req.url, `http://${HOST}`);
  const key = `${req.method} ${pathname}`;

  if (req.method === 'POST' && req.headers.origin !== `http://${req.headers.host}`) {
    return sendJson(res, 403, { error: 'Origin が一致しません' });
  }

  if (Object.hasOwn(PUBLIC_API, key)) return PUBLIC_API[key](req, res);
  const loggedIn = auth.touchSession(sessionId(req));
  if (pathname.startsWith('/api/')) {
    if (!loggedIn) return sendJson(res, 401, { error: '認証が必要です' });
    if (Object.hasOwn(PRIVATE_API, key)) return PRIVATE_API[key](req, res);
    return sendJson(res, 404, { error: 'not found' });
  }

  if (req.method !== 'GET' || !Object.hasOwn(STATIC, pathname)) return sendJson(res, 404, { error: 'not found' });
  const [file, type, needsAuth] = STATIC[pathname];
  if (needsAuth && !loggedIn) {
    res.writeHead(302, { ...SECURITY_HEADERS, Location: '/login.html' });
    return res.end();
  }
  const content = fs.readFileSync(path.join(P.PUBLIC, file));
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': `${type}; charset=utf-8` });
  res.end(content);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (!e.status) console.error(e);
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e.message });
  });
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `ポート ${PORT} は使用中です（既に起動していないか確認してください）` : e.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => console.log(`ARK webui: http://${HOST}:${PORT}`));
