'use strict';

// 状態取得と、サーバー・INI・バックアップに対する操作。操作はすべて ops.lock で直列化する。
// 停止・バックアップ・RCON は既存の scripts\*.ps1 を呼ぶだけで、ロジックを複製しない。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const P = require('./paths');
const history = require('./history');
const settings = require('./settings');
const backups = require('./backups');
const launch = require('./launch');
const lists = require('./lists');

const STATUS_CACHE_MS = 10000;
const START_CONFIRM_MS = 20000;
const SAVE_INTERVAL_MS = 60000;
const LOCK_STALE_MS = 3 * 60 * 60 * 1000; // 更新は長時間かかることがある
const LOCK_FILE = path.join(P.DATA, 'ops.lock');

class OpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---- PowerShell 呼び出し ------------------------------------------------
// Windows PowerShell 5.1 のリダイレクト出力は OEM コードページ(日本語環境は CP932)。
function decode(buf) {
  const utf8 = buf.toString('utf8');
  return utf8.includes('�') ? new TextDecoder('shift_jis').decode(buf) : utf8;
}

function runPs(script, args, timeout) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
      { windowsHide: true, timeout, encoding: 'buffer' },
      (err, stdout, stderr) => {
        const output = `${decode(stdout)}${decode(stderr)}`.trim();
        resolve({ ok: !err, output: output || (err ? err.message : '') });
      }
    );
  });
}

// ---- 排他ロック ---------------------------------------------------------
let current = null; // { op, phase, startedAt }

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

function acquireLock(op) {
  if (current) throw new OpError(409, `別の操作（${current.op}）を実行中です`);
  fs.mkdirSync(P.DATA, { recursive: true });
  const info = { pid: process.pid, op, startedAt: new Date().toISOString() };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(LOCK_FILE, JSON.stringify(info), { flag: 'wx' });
      current = { ...info, phase: op };
      return;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let other = null;
      try {
        other = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
      } catch { /* 壊れたロックは stale 扱い */ }
      const stale = !other || !pidAlive(other.pid) || Date.now() - Date.parse(other.startedAt) > LOCK_STALE_MS;
      if (!stale) throw new OpError(409, `別の操作（${other.op}）を実行中です`);
      history.record('lock', true, `古いロックを解除: ${JSON.stringify(other)}`);
      fs.rmSync(LOCK_FILE, { force: true });
    }
  }
  throw new OpError(409, 'ロックを取得できません');
}

function releaseLock() {
  current = null;
  fs.rmSync(LOCK_FILE, { force: true });
  cache = null;
}

async function locked(op, fn) {
  acquireLock(op);
  try {
    return await fn();
  } finally {
    releaseLock();
  }
}

// ---- 状態 ---------------------------------------------------------------
let cache = null; // { at, promise }

function probe(fresh) {
  if (!fresh && cache && Date.now() - cache.at < STATUS_CACHE_MS) return cache.promise;
  const promise = runPs(P.STATUS_PS1, [], 30000).then((r) => {
    try {
      return JSON.parse(r.output.split(/\r?\n/).filter((l) => l.startsWith('{')).pop());
    } catch {
      return { error: r.output.slice(0, 500) || '状態を取得できません' };
    }
  });
  cache = { at: Date.now(), promise };
  return promise;
}

// プロセス数を確実に知る必要がある操作用
async function processCount() {
  const s = await probe(true);
  if (s.error) throw new OpError(500, `サーバーの状態を確認できません: ${s.error}`);
  return s.processes;
}

async function requireStopped() {
  if ((await processCount()) > 0) throw new OpError(409, 'サーバーが起動しています');
}

// 実行中ならプロセスの起動引数、停止中なら次回起動で使う値
function launchInfo(commandLine) {
  const mods = commandLine && /-mods=([0-9,]+)/i.exec(commandLine);
  if (commandLine) {
    const map = /\s([A-Za-z0-9_]+)\?listen/.exec(commandLine);
    const port = /-port=(\d+)/i.exec(commandLine);
    const max = /-WinLiveMaxPlayers=(\d+)/i.exec(commandLine);
    return {
      source: 'process',
      map: map && map[1],
      port: port && port[1],
      maxPlayers: max && max[1],
      battleye: !/-NoBattlEye/i.test(commandLine),
      mods: mods ? mods[1].split(',') : [],
    };
  }
  const n = launch.next();
  return { source: n.overridden ? 'webui の起動設定' : 'start_server.bat', map: n.map, port: n.port, maxPlayers: n.maxPlayers, battleye: n.battleye, mods: n.mods };
}

function mtime(file) {
  try {
    return fs.statSync(file).mtime.toISOString();
  } catch {
    return null;
  }
}

function buildId() {
  try {
    const m = /"buildid"\s+"(\d+)"/.exec(fs.readFileSync(P.APPMANIFEST, 'utf8'));
    return m && m[1];
  } catch {
    return null;
  }
}

async function getStatus() {
  const s = await probe();
  const launch = launchInfo(s.commandLine);
  let state;
  if (current && current.phase === 'stop') state = 'stopping';
  else if (current && current.phase === 'start') state = 'starting';
  else if (s.error) state = 'unknown';
  else if (s.processes === 0) state = 'stopped';
  else state = s.rcon ? 'running' : 'starting';

  const map = launch.map && /^[A-Za-z0-9_]+$/.test(launch.map) ? launch.map : null;
  return {
    state,
    busy: current && { op: current.op, phase: current.phase, startedAt: current.startedAt },
    error: s.error || null,
    pid: s.pid || null,
    startedAt: s.startedAt || null,
    memoryBytes: s.memoryBytes || null,
    rcon: !!s.rcon,
    players: s.players,
    launch,
    buildId: buildId(),
    lastSaveAt: map ? mtime(path.join(P.SAVED, 'SavedArks', map, `${map}.ark`)) : null,
    host: {
      totalBytes: os.totalmem(),
      freeBytes: os.freemem(),
      palRunning: s.error ? null : !!s.palRunning,
      palMemoryBytes: s.palMemoryBytes || 0,
    },
  };
}

// ---- 共通の手順（ロック取得済みで呼ぶ）----------------------------------
let lastResult = null; // { op, at, ok, message }

function finish(op, ok, message) {
  lastResult = { op, at: new Date().toISOString(), ok, message };
  history.record(op, ok, message);
}

async function stopStep() {
  current.phase = 'stop';
  cache = null;
  const r = await runPs(P.STOP_PS1, [], 6 * 60 * 1000);
  if (r.ok) {
    try {
      settings.checkSurvived();
    } catch (e) {
      history.record('verify', false, e.message);
    }
  }
  return r;
}

async function fullBackup(tag) {
  const r = await runPs(P.BACKUP_PS1, ['-Tag', tag], 15 * 60 * 1000);
  history.record('backup', r.ok, r.output);
  if (!r.ok) throw new OpError(500, `バックアップに失敗しました: ${r.output}`);
  return r.output;
}

// 停止中に呼ぶ。未反映の変更があれば、バックアップしてから INI に書き込む。
async function applyStep() {
  if (!settings.pendingCount()) return '';
  current.phase = 'apply';
  await requireStopped();
  if (settings.hasApplicable()) await fullBackup('webui_apply');
  const r = settings.applyPending();
  return `\n設定を反映: ${r.applied}件${r.conflicts ? `、衝突のため保留: ${r.conflicts}件` : ''}`;
}

async function tryApply() {
  try {
    return { ok: true, message: await applyStep() };
  } catch (e) {
    history.record('apply', false, e.message);
    return { ok: false, message: `\n設定の反映に失敗（未反映のまま残しています）: ${e.message}` };
  }
}

// bat が start した ARK サーバーはハンドルを引き継ぐため、パイプではなくファイルに出力する。
function runStartBat() {
  fs.mkdirSync(P.LOG_DIR, { recursive: true });
  const outFile = path.join(P.LOG_DIR, 'start_last.log');
  const fd = fs.openSync(outFile, 'w');
  return new Promise((resolve, reject) => {
    const child = spawn('cmd.exe', ['/d', '/c', P.START_BAT], {
      cwd: P.ROOT,
      stdio: ['ignore', fd, fd],
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      let output = '';
      try {
        output = decode(fs.readFileSync(outFile)).trim();
      } catch { /* 出力なし */ }
      resolve({ code, output });
    });
  }).finally(() => fs.closeSync(fd));
}

async function launchStep() {
  current.phase = 'start';
  cache = null;
  const r = await runStartBat();
  if (r.code !== 0) throw new OpError(500, `start_server.bat が失敗しました (code ${r.code}): ${r.output}`);
}

// 起動直後に落ちないことを確認する
async function confirmStarted() {
  await new Promise((resolve) => setTimeout(resolve, START_CONFIRM_MS));
  const s = await probe(true);
  const ok = !s.error && s.processes > 0;
  return { ok, message: ok ? `起動プロセスを確認 (PID ${s.pid})` : '起動後にプロセスを確認できません。ログを確認してください' };
}

// ---- 操作 ---------------------------------------------------------------
async function start() {
  acquireLock('start');
  let applied;
  try {
    if ((await processCount()) > 0) throw new OpError(409, '既に起動しています');
    applied = await tryApply();
    await launchStep();
  } catch (e) {
    history.record('start', false, e.message);
    releaseLock();
    throw e;
  }
  // 応答は待たせず、確認が終わるまでロックを保持する
  confirmStarted()
    .then((r) => finish('start', r.ok && applied.ok, r.message + applied.message))
    .catch((e) => finish('start', false, e.message))
    .finally(releaseLock);
}

function beginStop(reason) {
  acquireLock('stop');
  lastResult = null;
  (async () => {
    const r = await stopStep();
    const applied = r.ok ? await tryApply() : { ok: true, message: '' };
    finish('stop', r.ok && applied.ok, `[${reason}] ${r.output}${applied.message}`);
  })()
    .catch((e) => finish('stop', false, e.message))
    .finally(releaseLock);
}

// 安全停止 → 未反映変更の反映 → 起動
function beginRestart(reason) {
  acquireLock('restart');
  lastResult = null;
  (async () => {
    let output = '';
    if ((await processCount()) > 0) {
      const r = await stopStep();
      if (!r.ok) return finish('restart', false, `[${reason}] 停止に失敗したため中止しました\n${r.output}`);
      output = r.output;
    }
    const applied = await tryApply();
    await launchStep();
    const started = await confirmStarted();
    finish('restart', started.ok && applied.ok, `[${reason}] ${output}${applied.message}\n${started.message}`);
  })()
    .catch((e) => finish('restart', false, `[${reason}] ${e.message}`))
    .finally(releaseLock);
}

// 停止中なら INI へ直接書き、そうでなければ pending に積む
function saveSettings(changes) {
  return locked('settings', async () => {
    const prepared = settings.prepare(changes);
    if ((await processCount()) === 0) return { written: true, count: settings.writeNow(prepared) };
    return { written: false, pending: settings.addPending(prepared) };
  });
}

function applyNow() {
  return locked('apply', async () => {
    await requireStopped();
    return (await applyStep()).trim();
  });
}

const discardPending = (key) => locked('settings', async () => settings.discard(key));
const overwriteConflict = (key) => locked('settings', async () => settings.acceptConflict(key));
const createBackup = () => locked('backup', () => fullBackup('manual'));

async function restoreBackup(name, scope, confirm) {
  const plan = backups.plan(name, scope, confirm);
  acquireLock('restore');
  lastResult = null;
  (async () => {
    let output = '';
    const wasRunning = (await processCount()) > 0;
    if (wasRunning) {
      const r = await stopStep();
      if (!r.ok) return finish('restore', false, `停止に失敗したため復元を中止しました\n${r.output}`);
      output = `${r.output}\n`;
    }
    current.phase = 'restore';
    await requireStopped();
    output += `${await fullBackup('webui_prerestore')}\n`;
    backups.restore(plan);
    finish('restore', true, `${output}${name} から復元しました（${scope}）。サーバーは停止したままです`);
  })()
    .catch((e) => finish('restore', false, e.message))
    .finally(releaseLock);
}

// ---- 起動設定・MOD・マップ・更新 -----------------------------------------
// 起動設定は次回起動から有効。稼働中のサーバーには影響しない。
const saveLaunch = (input) => locked('launch', async () => {
  const settingsInput = launch.validateSettings(input);
  if (settingsInput.exclusiveJoin && !lists.ids('join').length) throw new OpError(400, '参加許可リストが空のまま参加許可制にすると誰も参加できません');
  launch.write(settingsInput);
  history.record('launch', true, `起動設定を保存（次回起動から有効）: ${JSON.stringify(settingsInput)}`);
});

const resetLaunch = () => locked('launch', async () => {
  launch.reset();
  history.record('launch', true, '起動設定を start_server.bat の値に戻しました');
});

// MOD の構成が変わる場合は、先にワールドを含むバックアップを取る
const saveMods = (input) => locked('mods', async () => {
  const list = launch.validateMods(input);
  const changed = launch.modsChange(list);
  if (changed) await fullBackup('webui_mods');
  launch.saveMods(list);
  history.record('mods', true, `MOD 設定を保存: ${list.map((m) => `${m.id}${m.enabled ? '' : '(無効)'}`).join(', ') || 'なし'}`);
  return { changed };
});

// 安全停止 → 未反映変更の反映 → バックアップ → マップ変更 → 起動（停止中だった場合は起動しない）
function checkMap(map) {
  if (!launch.isMap(map)) throw new OpError(400, 'そのマップは選べません（無料マップのみ）');
  if (map === launch.profile().map) throw new OpError(409, '次回起動のマップは既にそれです');
}

function beginMapSwitch(map, reason) {
  checkMap(map);
  acquireLock('mapswitch');
  lastResult = null;
  (async () => {
    let output = '';
    const wasRunning = (await processCount()) > 0;
    if (wasRunning) {
      const r = await stopStep();
      if (!r.ok) return finish('mapswitch', false, `[${reason}] 停止に失敗したため中止しました\n${r.output}`);
      output = r.output;
    }
    const applied = await tryApply();
    current.phase = 'backup';
    await requireStopped();
    await fullBackup('webui_mapswitch');
    const from = launch.profile().map;
    launch.write({ map });
    output += `${applied.message}\nマップを ${from} から ${map} に変更しました`;
    if (!wasRunning) return finish('mapswitch', applied.ok, `[${reason}] ${output}。サーバーは停止したままです`);
    await launchStep();
    const started = await confirmStarted();
    finish('mapswitch', started.ok && applied.ok, `[${reason}] ${output}\n${started.message}`);
  })()
    .catch((e) => finish('mapswitch', false, `[${reason}] ${e.message}`))
    .finally(releaseLock);
}

function steamInfo() {
  return new Promise((resolve) => {
    execFile(
      P.STEAMCMD,
      ['+login', 'anonymous', '+app_info_update', '1', '+app_info_print', '2430930', '+quit'],
      { cwd: path.dirname(P.STEAMCMD), windowsHide: true, timeout: 3 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout) => resolve(String(stdout || ''))
    );
  });
}

const checkUpdate = () => locked('update-check', async () => {
  let latest = null;
  for (let i = 0; i < 2 && !latest; i++) {
    const m = /"branches"\s*\{\s*"public"\s*\{[^}]*?"buildid"\s*"(\d+)"/.exec(await steamInfo());
    latest = m && m[1];
  }
  const installed = buildId();
  if (!latest) throw new OpError(502, 'SteamCMD から最新のビルドIDを取得できませんでした');
  history.record('update-check', true, `導入済み ${installed} / 最新 ${latest}`);
  return { installed, latest, available: installed !== latest };
});

// update_server.bat（更新前バックアップと SteamCMD validate）を実行する
function runUpdateBat() {
  fs.mkdirSync(P.LOG_DIR, { recursive: true });
  const fd = fs.openSync(path.join(P.LOG_DIR, 'update_last.log'), 'w');
  return new Promise((resolve, reject) => {
    const child = spawn('cmd.exe', ['/d', '/c', P.UPDATE_BAT], { cwd: P.ROOT, stdio: ['ignore', fd, fd], windowsHide: true });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code));
  }).finally(() => fs.closeSync(fd));
}

function beginUpdate() {
  acquireLock('update');
  lastResult = null;
  (async () => {
    let output = '';
    const wasRunning = (await processCount()) > 0;
    if (wasRunning) {
      const r = await stopStep();
      if (!r.ok) return finish('update', false, `停止に失敗したため中止しました\n${r.output}`);
      output = `${r.output}\n`;
    }
    current.phase = 'update';
    await requireStopped();
    const code = await runUpdateBat();
    if (code !== 0) {
      return finish('update', false, `${output}更新に失敗しました (code ${code})。サーバーは起動していません。steamcmd\\update_last.log と backups\\webui_log\\update_last.log を確認してください`);
    }
    const applied = await tryApply();
    output += `更新に成功しました（ビルドID ${buildId()}）${applied.message}`;
    if (!wasRunning) return finish('update', applied.ok, output);
    await launchStep();
    const started = await confirmStarted();
    finish('update', started.ok && applied.ok, `${output}\n${started.message}`);
  })()
    .catch((e) => finish('update', false, e.message))
    .finally(releaseLock);
}

// ---- リスト -------------------------------------------------------------
const editList = (action, kind, id) => locked('list', async () => {
  if (action === 'remove' && kind === 'join' && launch.profile().exclusiveJoin && lists.ids('join').length <= 1) {
    throw new OpError(400, '参加許可制が有効な間は、最後の1件を削除できません');
  }
  lists[action](kind, id);
  history.record('list', true, `${kind === 'admin' ? '管理者' : '参加許可'}リスト ${action === 'add' ? '追加' : '削除'}: ${id}`);
});

// ---- RCON ---------------------------------------------------------------
async function rcon(command) {
  const r = await runPs(P.RCON_PS1, [command], 60000);
  return r;
}

let lastSaveRequest = 0;

async function saveWorld() {
  if (Date.now() - lastSaveRequest < SAVE_INTERVAL_MS) throw new OpError(429, 'ワールド保存は60秒に1回までです');
  return locked('save', async () => {
    lastSaveRequest = Date.now();
    const r = await rcon('SaveWorld');
    const ok = r.ok && /World Saved/i.test(r.output);
    history.record('save', ok, r.output);
    if (!ok) throw new OpError(502, `保存を確認できません: ${r.output}`);
    return r.output;
  });
}

async function players() {
  const s = await probe();
  return { available: !!s.rcon, players: s.playerList || [] };
}

async function kick(id) {
  const s = await probe(true);
  const target = (s.playerList || []).find((p) => p.id === id);
  if (!target || !/^[A-Za-z0-9]{8,64}$/.test(target.id)) throw new OpError(404, 'そのプレイヤーは接続していません');
  const r = await rcon(`KickPlayer ${target.id}`);
  cache = null;
  history.record('kick', r.ok, `${target.name} (${target.id}) / ${r.output}`);
  if (!r.ok) throw new OpError(502, r.output);
  return r.output;
}

// ASA の RCON で日本語が表示できるか未確認のため、ASCII に限定する
async function chat(type, message) {
  const command = { chat: 'ServerChat', broadcast: 'Broadcast' }[type];
  if (!command) throw new OpError(400, '種別が不正です');
  if (typeof message !== 'string' || !/^[\x20\x21\x23-\x7e]{1,200}$/.test(message) || !message.trim()) {
    throw new OpError(400, '本文は半角英数字と記号の1〜200文字です（ダブルクォートと日本語は使えません）');
  }
  const r = await rcon(`${command} ${message}`);
  history.record('chat', r.ok, `${command} ${message} / ${r.output}`);
  if (!r.ok) throw new OpError(502, r.output);
}

// ID は ASA では EOS ID とされる（wiki の表記は SteamID。実機の参加者では未確認）
async function ban(id, unban) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]{8,64}$/.test(id)) throw new OpError(400, 'ID が不正です');
  const s = await probe(true);
  if (!s.rcon) throw new OpError(409, 'サーバーが RCON に応答していません');
  const name = (s.playerList || []).find((p) => p.id === id)?.name ?? '';
  const r = await rcon(`${unban ? 'UnbanPlayer' : 'BanPlayer'} ${id}`);
  cache = null;
  history.record(unban ? 'unban' : 'ban', r.ok, `${name} (${id}) / ${r.output}`);
  if (!r.ok) throw new OpError(502, r.output);
  lists.recordBan(id, unban ? null : name);
  return r.output;
}

// 自由入力は受け付けず、許可したコマンドだけを実行する
async function rconCommand(command, argument) {
  let line;
  if (command === 'SetTimeOfDay') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(argument))) throw new OpError(400, '時刻は HH:MM で指定してください');
    line = `SetTimeOfDay ${argument}:00`;
  } else if (['DestroyWildDinos', 'GetChat', 'ListPlayers'].includes(command)) {
    line = command;
  } else {
    throw new OpError(400, '実行できないコマンドです');
  }
  const r = await rcon(line);
  history.record('rcon', r.ok, `${line} / ${r.output}`);
  if (!r.ok) throw new OpError(502, r.output);
  return r.output;
}

async function notify(message) {
  const r = await rcon(`ServerChat ${message}`);
  history.record('notify', r.ok, `${message} / ${r.output}`);
}

module.exports = {
  OpError, getStatus, start, beginStop, beginRestart, saveSettings, applyNow, discardPending, overwriteConflict,
  createBackup, restoreBackup, saveLaunch, resetLaunch, saveMods, checkMap, beginMapSwitch, checkUpdate, beginUpdate, editList, ban, rconCommand, saveWorld, players, kick, chat, notify, getLastResult: () => lastResult,
};
