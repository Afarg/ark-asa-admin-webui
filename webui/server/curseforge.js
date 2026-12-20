'use strict';

// CurseForge 公式 API（MOD の検索と名前の取得）。外部と通信するのはこのファイルだけ。
// ・API キーは webui\.env の CURSEFORGE_API_KEY を毎回読む（書き換えない）。ブラウザへ返さず、ログ・履歴・エラー文にも出さない。
// ・API 規約が取得データの保存を禁じているため、MOD の情報はファイルに書かず、その都度取得する。
const fs = require('fs');
const path = require('path');
const P = require('./paths');

// ASA の gameId。公式文書には番号の記載がなく、複数の公開ツールの記述による（実キーでは未確認）
const GAME_ID = 83374;
const PAGE_SIZE = 20;
const SORT = { popular: 2, updated: 3, downloads: 6 };
const ENV_FILE = path.join(P.CONFIG, '..', '.env');
// 動作確認用の模擬 API。キーが外へ出ないよう、このPC内の http だけ指定できる
const OVERRIDE = process.env.CURSEFORGE_API_BASE || '';
const BASE = /^http:\/\/127\.0\.0\.1:\d+$/.test(OVERRIDE) ? OVERRIDE : 'https://api.curseforge.com';

const fail = (status, message) => Object.assign(new Error(message), { status });

// 値は展開せず文字どおり読む（$ を含むキーがある）。前後の空白・引用符・BOM・CRLF は取り除く
function readKey() {
  let raw;
  try {
    raw = fs.readFileSync(ENV_FILE);
  } catch {
    return '';
  }
  const content = raw[0] === 0xff && raw[1] === 0xfe ? raw.toString('utf16le') : raw.toString('utf8');
  let key = '';
  for (const line of content.replace(/^\uFEFF/, '').split(/\r?\n|\r/)) {
    const m = /^\s*(?:export\s+)?CURSEFORGE_API_KEY\s*=(.*)$/.exec(line);
    if (!m) continue;
    let value = m[1].trim();
    const quoted = /^(["'])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2].trim();
    if (value) key = value;
  }
  return key;
}

const usable = (key) => /^[\x21-\x7e]{16,200}$/.test(key);
// 画面に返すのは状態だけ: unset / invalid / set
function keyState() {
  const key = readKey();
  return !key ? 'unset' : usable(key) ? 'set' : 'invalid';
}

// 401 は画面がログアウト扱いにするため、ここでは使わない
async function call(key, pathname, body) {
  let res;
  try {
    res = await fetch(BASE + pathname, {
      method: body ? 'POST' : 'GET',
      headers: { Accept: 'application/json', 'x-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw fail(502, 'CurseForge に接続できません。インターネット接続を確認して、もう一度試してください');
  }
  if (res.status === 401 || res.status === 403) throw fail(400, 'API キーが使えません。貼り間違いがないか、CurseForge でこのキーの利用が認められているかを確認してください');
  if (res.status === 429) throw fail(429, 'CurseForge への問い合わせが多すぎます。少し待ってから試してください');
  if (!res.ok) throw fail(502, `CurseForge からエラーが返りました（${res.status}）`);
  try {
    return await res.json();
  } catch {
    throw fail(502, 'CurseForge の応答を読み取れません');
  }
}

// 有料かどうか。公式の REST 文書に該当項目はないため、応答に含まれる場合だけ判定し、無ければ unknown
function price(mod) {
  const d = mod.premiumDetails;
  if (d && typeof d.isPremium === 'boolean') return !d.isPremium ? 'free' : d.isFreemium ? 'freemium' : 'paid';
  if (mod.isPremium === true || (mod.categories || []).some((c) => /premium/i.test(`${c.name} ${c.slug}`))) return 'paid';
  return 'unknown';
}

const text = (v, max) => String(v || '').slice(0, max);

function view(mod) {
  const url = text(mod.links && mod.links.websiteUrl, 300);
  return {
    id: String(mod.id),
    name: text(mod.name, 120),
    summary: text(mod.summary, 300),
    authors: (mod.authors || []).slice(0, 3).map((a) => text(a.name, 40)).join('、'),
    downloads: Number(mod.downloadCount) || 0,
    updated: mod.dateModified || null,
    url: url.startsWith('https://www.curseforge.com/') ? url : '',
    price: price(mod),
    available: mod.isAvailable !== false,
  };
}

function requireKey() {
  const key = readKey();
  if (!usable(key)) throw fail(400, 'webui\\.env の CURSEFORGE_API_KEY に API キーを貼ってください');
  return key;
}

// ID を指定して取得（導入一覧の名前表示用）
async function lookup(ids) {
  if (!Array.isArray(ids) || ids.length > 30 || !ids.every((id) => /^[1-9]\d{0,9}$/.test(String(id)))) throw fail(400, 'MOD ID が不正です');
  const key = requireKey();
  if (!ids.length) return [];
  const data = await call(key, '/v1/mods', { modIds: ids.map(Number) });
  return (data.data || []).filter((m) => m.gameId === GAME_ID).map(view);
}

async function search({ query, sort, index } = {}) {
  const q = text(query, 80).trim();
  const from = Number.isInteger(index) && index >= 0 && index <= 1000 ? index : 0;
  if (/^[1-9]\d{3,9}$/.test(q)) return { items: await lookup([q]), next: null };
  const params = new URLSearchParams({ gameId: GAME_ID, sortField: SORT[sort] || SORT.popular, sortOrder: 'desc', index: from, pageSize: PAGE_SIZE });
  if (q) params.set('searchFilter', q);
  const data = await call(requireKey(), `/v1/mods/search?${params}`);
  const total = (data.pagination && data.pagination.totalCount) || 0;
  return { items: (data.data || []).map(view), next: from + PAGE_SIZE < Math.min(total, 1000) ? from + PAGE_SIZE : null };
}

module.exports = { keyState, search, lookup };
