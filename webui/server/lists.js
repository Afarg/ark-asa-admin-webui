'use strict';

// 管理者・参加許可リスト（1行1 EOS ID。反映は再起動後）と、webui から実行した BAN の控え。
// ファイル位置は ark.wiki.gg の Server configuration に基づく。
const fs = require('fs');
const path = require('path');
const P = require('./paths');
const ini = require('./ini_doc');

const FILES = { admin: P.ADMIN_LIST, join: P.JOIN_LIST };
const EOS_RE = /^[0-9a-fA-F]{32}$/;

const bad = (message) => Object.assign(new Error(message), { status: 400 });

function fileOf(kind) {
  if (!Object.hasOwn(FILES, kind)) throw bad('リストの種類が不正です');
  return FILES[kind];
}

function lines(kind) {
  try {
    return fs.readFileSync(fileOf(kind), 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

const ids = (kind) => lines(kind).map((l) => l.trim()).filter((l) => EOS_RE.test(l));

// 書き換え前に控えを取る。EOS ID 以外の行はそのまま残す。
function save(kind, next) {
  const file = fileOf(kind);
  if (fs.existsSync(file)) {
    fs.mkdirSync(P.INI_BACKUP, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
    fs.copyFileSync(file, path.join(P.INI_BACKUP, `${stamp}_${path.basename(file)}.bak`));
  }
  ini.writeAtomic(file, Buffer.from(next.map((l) => `${l}\r\n`).join(''), 'utf8'));
}

function add(kind, id) {
  if (!EOS_RE.test(String(id))) throw bad('EOS ID は32文字の16進数です');
  if (ids(kind).some((x) => x.toLowerCase() === id.toLowerCase())) throw bad('登録済みです');
  save(kind, [...lines(kind), id]);
}

function remove(kind, id) {
  const all = lines(kind);
  const rest = all.filter((l) => l.trim().toLowerCase() !== String(id).toLowerCase());
  if (rest.length === all.length) throw bad('登録されていません');
  save(kind, rest);
}

function bans() {
  try {
    return JSON.parse(fs.readFileSync(P.BANS, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

function recordBan(id, name) {
  const rest = bans().filter((b) => b.id !== id);
  if (name !== null) rest.push({ id, name, at: new Date().toISOString() });
  ini.writeAtomic(P.BANS, Buffer.from(JSON.stringify(rest, null, 2), 'utf8'));
}

module.exports = { ids, add, remove, bans, recordBan };
