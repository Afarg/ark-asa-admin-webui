'use strict';

// バックアップの一覧と復元（設計書 9章）。取得は scripts\backup.ps1 に任せる。
const fs = require('fs');
const path = require('path');
const P = require('./paths');

const NAME_RE = /^(\d{8}_\d{6})_([A-Za-z0-9_-]{1,40})$/;
// 復元の単位。バックアップ内の相対パス（= Saved からの相対パス）
const SCOPES = {
  world: ['SavedArks', 'SaveGames'],
  config: [path.join('Config', 'WindowsServer')],
};
SCOPES.both = [...SCOPES.world, ...SCOPES.config];

const sizes = new Map();

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function list() {
  let names = [];
  try {
    names = fs.readdirSync(P.BACKUPS).filter((n) => NAME_RE.test(n));
  } catch { /* まだ無い */ }
  const items = names.sort().reverse().map((name) => {
    const dir = path.join(P.BACKUPS, name);
    const [, stamp, tag] = NAME_RE.exec(name);
    if (!sizes.has(name)) sizes.set(name, dirSize(dir));
    return {
      name,
      stamp,
      tag,
      size: sizes.get(name),
      contents: fs.readdirSync(dir),
      maps: fs.existsSync(path.join(dir, 'SavedArks')) ? fs.readdirSync(path.join(dir, 'SavedArks')) : [],
      confirm: `RESTORE-${stamp}`,
    };
  });
  let freeBytes = null;
  try {
    const s = fs.statfsSync(P.ROOT);
    freeBytes = s.bavail * s.bsize;
  } catch { /* 表示しないだけ */ }
  return { items, totalBytes: items.reduce((a, b) => a + b.size, 0), freeBytes };
}

// 復元元と対象を検証する
function plan(name, scope, confirm) {
  const bad = (message) => Object.assign(new Error(message), { status: 400 });
  const m = NAME_RE.exec(String(name));
  if (!m) throw bad('バックアップ名が不正です');
  if (!Object.hasOwn(SCOPES, scope)) throw bad('復元範囲が不正です');
  if (confirm !== `RESTORE-${m[1]}`) throw bad('確認文字列が一致しません');
  const dir = path.join(P.BACKUPS, name);
  const parts = SCOPES[scope]
    .filter((rel) => fs.existsSync(path.join(dir, rel)))
    .flatMap((rel) => (rel === 'SavedArks' ? fs.readdirSync(path.join(dir, rel)).map((map) => path.join(rel, map)) : [rel]));
  if (parts.length === 0) throw bad('このバックアップには指定した範囲のデータがありません');
  return { dir, parts };
}

// 対象フォルダをバックアップの内容に置き換える。途中で失敗したら元に戻す。
// 呼び出し前に、サーバー停止と現状の退避バックアップが済んでいること。
function restore({ dir, parts }) {
  const moved = [];
  try {
    for (const rel of parts) {
      const target = path.join(P.SAVED, rel);
      const aside = `${target}.webui_old`;
      if (fs.existsSync(aside)) throw new Error(`前回の復元の残りがあります: ${aside}`);
      const existed = fs.existsSync(target);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (existed) fs.renameSync(target, aside);
      moved.push({ target, aside, existed });
      fs.cpSync(path.join(dir, rel), target, { recursive: true, preserveTimestamps: true });
    }
  } catch (e) {
    for (const { target, aside, existed } of moved.reverse()) {
      fs.rmSync(target, { recursive: true, force: true });
      if (existed) fs.renameSync(aside, target);
    }
    throw e;
  }
  // 内容は退避バックアップにあるため、置き換え前のフォルダは削除する
  for (const { aside } of moved) fs.rmSync(aside, { recursive: true, force: true });
}

module.exports = { list, plan, restore };
