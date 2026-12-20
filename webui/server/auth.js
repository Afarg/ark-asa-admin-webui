'use strict';

// パスワード認証（scrypt）とメモリ上のセッション。Pal 版を流用し、失敗ロックと変更を追加。
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { CONFIG } = require('./paths');

const AUTH_FILE = path.join(CONFIG, 'webui_auth.json');
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_FAILURES = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

const sessions = new Map(); // sid -> expiresAt
let failures = 0;
let lockedUntil = 0;

const authFileExists = () => fs.existsSync(AUTH_FILE);
const hashOf = (password, salt) => crypto.scryptSync(password, salt, 64);

function writePassword(password, flag) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new Error('パスワードは8〜128文字で設定してください');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  fs.mkdirSync(CONFIG, { recursive: true });
  fs.writeFileSync(
    AUTH_FILE,
    JSON.stringify({ salt, hash: hashOf(password, salt).toString('hex'), createdAt: new Date().toISOString() }, null, 2),
    { encoding: 'utf8', flag, mode: 0o600 }
  );
}

function setupPassword(password) {
  if (authFileExists()) throw new Error('既にパスワードが設定済みです');
  writePassword(password, 'wx');
}

// 戻り値: 'ok' | 'ng' | 'locked'
function checkPassword(password) {
  if (Date.now() < lockedUntil) return 'locked';
  let ok = false;
  if (authFileExists() && typeof password === 'string' && password.length > 0 && password.length <= 128) {
    const data = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
    const stored = Buffer.from(data.hash, 'hex');
    const computed = hashOf(password, data.salt);
    ok = stored.length === computed.length && crypto.timingSafeEqual(stored, computed);
  }
  if (ok) {
    failures = 0;
    return 'ok';
  }
  if (++failures >= MAX_FAILURES) {
    failures = 0;
    lockedUntil = Date.now() + LOCKOUT_MS;
  }
  return 'ng';
}

function changePassword(next) {
  writePassword(next, 'w');
  sessions.clear();
}

function createSession() {
  const sid = crypto.randomBytes(32).toString('hex');
  sessions.set(sid, Date.now() + SESSION_TTL_MS);
  return sid;
}

// Pal 版同様、アクセスのたびに有効期限を延長する
function touchSession(sid) {
  const expiresAt = sid && sessions.get(sid);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    sessions.delete(sid);
    return false;
  }
  sessions.set(sid, Date.now() + SESSION_TTL_MS);
  return true;
}

const destroySession = (sid) => sessions.delete(sid);

module.exports = { authFileExists, setupPassword, checkPassword, changePassword, createSession, touchSession, destroySession };
