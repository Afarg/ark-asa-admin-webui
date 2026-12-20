'use strict';

// 設定の読み取り・検証・未反映変更(pending)・INI への書き込み（設計書 5章・10章）。
// 書き込み系の関数は、呼び出し側が ops.lock を取得し、サーバー停止を確認してから呼ぶこと。
const fs = require('fs');
const path = require('path');
const P = require('./paths');
const ini = require('./ini_doc');
const schema = require('./param_schema');
const history = require('./history');

const FILES = { gus: P.GUS, game: P.GAMEINI };
const FILE_NAMES = { gus: 'GameUserSettings.ini', game: 'Game.ini' };
const PENDING_FILE = path.join(P.DATA, 'pending_changes.json');
const APPLIED_FILE = path.join(P.DATA, 'last_applied.json');

class InputError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw new Error(`${path.basename(file)} を読めません: ${e.message}`);
  }
}

const writeJson = (file, value) => ini.writeAtomic(file, Buffer.from(JSON.stringify(value, null, 2), 'utf8'));

const loadPending = () => readJson(PENDING_FILE, []).filter((c) => schema.byKey.has(c.key));
const savePending = (list) => writeJson(PENDING_FILE, list);

const loadDocs = () => ({ gus: ini.load(P.GUS), game: ini.load(P.GAMEINI) });
const rawOf = (docs, spec) => ini.get(docs[spec.file], spec.section, spec.key);

// 比較用の正規形。サーバーは既定値と同じキーを削除するため、未記載は既定値と同じに扱う。
function canon(spec, raw) {
  const v = raw === null || raw === undefined ? spec.def : raw;
  if (v === null) return null;
  if (spec.type === 'bool') return String(v).toLowerCase();
  if (spec.type === 'float' || spec.type === 'int') return Number.isFinite(Number(v)) ? String(Number(v)) : String(v);
  return String(v);
}

const masked = (spec, v) => (spec.type === 'password' && v !== null && v !== '' ? '***' : v);

// 画面から来た値を検証して正規形にする
function validate(spec, value) {
  const text = typeof value === 'string' ? value : String(value);
  const fail = (m) => {
    throw new InputError(`${spec.label}: ${m}`);
  };
  if (spec.type === 'bool') {
    if (!/^(true|false)$/i.test(text)) fail('True か False を指定してください');
    return text.toLowerCase();
  }
  if (spec.type === 'password') {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(text)) fail('英数字と _ - の1〜32文字で指定してください');
    return text;
  }
  if (spec.type === 'string') {
    if (!/^[\x20-\x7e]{1,63}$/.test(text) || text.trim() !== text) fail('半角英数字と記号の1〜63文字で指定してください（前後の空白は不可）');
    return text;
  }
  if (!(spec.type === 'int' ? /^\d{1,10}$/ : /^\d{1,7}(\.\d{1,10})?$/).test(text)) fail('数値を指定してください');
  const n = Number(text);
  if (n < spec.min || n > spec.max) fail(`${spec.min}〜${spec.max} の範囲で指定してください`);
  if (spec.zeroOrAtLeast && n !== 0 && n < spec.zeroOrAtLeast) fail(`0 か ${spec.zeroOrAtLeast} 以上を指定してください`);
  return String(n);
}

// INI に書く表記
function encode(spec, value, currentRaw) {
  if (spec.type === 'bool') {
    const word = value === 'true' ? 'True' : 'False';
    return currentRaw && currentRaw === currentRaw.toLowerCase() ? word.toLowerCase() : word;
  }
  if (spec.type === 'float') return value.includes('.') ? value : `${value}.0`;
  return value;
}

function view() {
  const docs = loadDocs();
  const pending = new Map(loadPending().map((c) => [c.key, c]));
  return schema.list.map((spec) => {
    const raw = rawOf(docs, spec);
    const change = pending.get(spec.key);
    const current = raw === undefined ? null : canon(spec, raw);
    return {
      key: spec.key,
      label: spec.label,
      desc: spec.desc,
      category: spec.category,
      file: FILE_NAMES[spec.file],
      type: spec.type,
      tier: spec.tier,
      min: spec.min,
      max: spec.max,
      rec: spec.rec,
      confirm: !!spec.confirm,
      def: spec.def === null ? null : String(spec.def),
      current: spec.type === 'password' ? null : current,
      isSet: raw !== null && raw !== undefined && raw !== '',
      duplicated: raw === undefined,
      pending: change ? masked(spec, change.after) : null,
    };
  });
}

function pendingView() {
  return loadPending().map((c) => {
    const spec = schema.byKey.get(c.key);
    return {
      key: c.key,
      label: spec.label,
      file: FILE_NAMES[spec.file],
      before: masked(spec, c.before),
      after: masked(spec, c.after),
      conflict: c.conflict === undefined ? null : masked(spec, c.conflict ?? '(未記載)'),
      savedAt: c.savedAt,
    };
  });
}

// changes: [{key, value}] を検証し、現在値と異なるものだけ返す
function prepare(changes) {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > schema.list.length) throw new InputError('変更がありません');
  const docs = loadDocs();
  const seen = new Set();
  return changes.map(({ key, value } = {}) => {
    const spec = schema.byKey.get(key);
    if (!spec) throw new InputError(`編集できないキーです: ${String(key).slice(0, 60)}`);
    if (seen.has(key)) throw new InputError(`${key} が重複しています`);
    seen.add(key);
    const raw = rawOf(docs, spec);
    if (raw === undefined) throw new InputError(`${spec.label}: INI に同じキーが複数行あるため編集できません`);
    return { spec, after: validate(spec, value), before: canon(spec, raw) };
  });
}

const describe = (spec, before, after) => `${spec.key}: ${masked(spec, before) ?? '(未設定)'} -> ${masked(spec, after)}`;

function backupIni(file) {
  if (!fs.existsSync(file)) return;
  fs.mkdirSync(P.INI_BACKUP, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
  fs.copyFileSync(file, path.join(P.INI_BACKUP, `${stamp}_${path.basename(file)}.bak`), fs.constants.COPYFILE_EXCL);
}

// items: [{spec, after}] を INI に書き込み、読み直して検証する。失敗時は元の内容に戻す。
function writeIni(items) {
  const docs = loadDocs();
  const touched = [...new Set(items.map((i) => i.spec.file))];
  for (const { spec, after } of items) {
    const raw = rawOf(docs, spec);
    ini.set(docs[spec.file], spec.section, spec.key, encode(spec, after, raw));
  }
  const originals = new Map();
  for (const name of touched) {
    const file = FILES[name];
    originals.set(name, fs.existsSync(file) ? fs.readFileSync(file) : null);
    backupIni(file);
  }
  try {
    for (const name of touched) ini.writeAtomic(FILES[name], ini.serialize(docs[name]));
    const check = loadDocs();
    for (const { spec, after } of items) {
      if (canon(spec, rawOf(check, spec)) !== after) throw new Error(`${spec.key} の書き込み結果を確認できません`);
    }
  } catch (e) {
    for (const [name, buf] of originals) {
      if (buf) ini.writeAtomic(FILES[name], buf);
      else fs.rmSync(FILES[name], { force: true });
    }
    throw e;
  }
}

function rememberApplied(items) {
  const applied = readJson(APPLIED_FILE, {});
  for (const { spec, after } of items) applied[spec.key] = after;
  writeJson(APPLIED_FILE, applied);
}

// サーバー停止中の即時保存
function writeNow(prepared) {
  const items = prepared.filter((i) => i.after !== i.before);
  if (items.length) writeIni(items);
  const keys = new Set(prepared.map((i) => i.spec.key));
  savePending(loadPending().filter((c) => !keys.has(c.key)));
  if (items.length) {
    rememberApplied(items);
    history.record('change', true, `INI に書き込み\n${items.map((i) => describe(i.spec, i.before, i.after)).join('\n')}`);
  }
  return items.length;
}

// 稼働中の保存。INI には触れず pending に積む。
function addPending(prepared) {
  const pending = new Map(loadPending().map((c) => [c.key, c]));
  const added = [];
  for (const { spec, before, after } of prepared) {
    const old = pending.get(spec.key);
    const base = old && old.conflict === undefined ? old.before : before;
    if (after === before) {
      pending.delete(spec.key);
      continue;
    }
    pending.set(spec.key, { key: spec.key, before: base, after, savedAt: new Date().toISOString() });
    added.push(describe(spec, before, after));
  }
  savePending([...pending.values()]);
  if (added.length) history.record('change', true, `未反映の変更として保存\n${added.join('\n')}`);
  return pending.size;
}

function discard(key) {
  const pending = loadPending();
  const rest = key === null ? [] : pending.filter((c) => c.key !== key);
  if (rest.length === pending.length) throw new InputError('対象の未反映変更がありません');
  savePending(rest);
  history.record('change', true, `未反映の変更を破棄: ${key === null ? 'すべて' : key}`);
  return rest.length;
}

// 衝突した変更を「こちらの値で上書きする」にする
function acceptConflict(key) {
  const pending = loadPending();
  const change = pending.find((c) => c.key === key && c.conflict !== undefined);
  if (!change) throw new InputError('対象の衝突がありません');
  change.before = change.conflict;
  delete change.conflict;
  savePending(pending);
}

// pending を「適用できるもの」「適用済み」「衝突」に分ける
function classify() {
  const docs = loadDocs();
  const ready = [];
  const done = [];
  const conflicts = [];
  for (const change of loadPending()) {
    const spec = schema.byKey.get(change.key);
    const raw = rawOf(docs, spec);
    const now = raw === undefined ? undefined : canon(spec, raw);
    if (now === change.after) done.push(change);
    else if (now === change.before) ready.push({ spec, after: change.after, before: change.before });
    else conflicts.push({ ...change, conflict: now ?? null });
  }
  return { ready, done, conflicts };
}

function applyPending() {
  const { ready, conflicts } = classify();
  if (ready.length) {
    writeIni(ready);
    rememberApplied(ready);
    history.record('apply', true, `未反映の変更を反映\n${ready.map((i) => describe(i.spec, i.before, i.after)).join('\n')}`);
  }
  savePending(conflicts);
  if (conflicts.length) {
    history.record('apply', false, `INI 側の値が変わっているため保留: ${conflicts.map((c) => c.key).join(', ')}`);
  }
  return { applied: ready.length, conflicts: conflicts.length };
}

// サーバー停止後、前回書き込んだ値が書き戻しで変わっていないか確認する
function checkSurvived() {
  const applied = readJson(APPLIED_FILE, null);
  if (!applied) return;
  const docs = loadDocs();
  const lost = Object.entries(applied).filter(([key, value]) => {
    const spec = schema.byKey.get(key);
    return spec && canon(spec, rawOf(docs, spec)) !== value;
  });
  history.record(
    'verify',
    lost.length === 0,
    lost.length ? `サーバーが値を変更しました: ${lost.map(([k]) => k).join(', ')}` : `反映した値は停止後も残っています: ${Object.keys(applied).join(', ')}`
  );
  fs.rmSync(APPLIED_FILE, { force: true });
}

module.exports = {
  view, pendingView, prepare, writeNow, addPending, discard, acceptConflict, applyPending, checkSurvived,
  hasApplicable: () => classify().ready.length > 0,
  pendingCount: () => loadPending().length,
};
