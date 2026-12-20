'use strict';

// 操作履歴: backups\webui_log\op_*.json（1操作1ファイル）。パスワードは記録しない。
const fs = require('fs');
const path = require('path');
const { LOG_DIR } = require('./paths');

let seq = 0;

function record(op, ok, message) {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:.TZ]/g, '');
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(LOG_DIR, `op_${stamp}_${++seq}.json`),
      JSON.stringify({ at: now.toISOString(), op, ok, message: String(message || '').slice(0, 2000) }, null, 2),
      'utf8'
    );
  } catch (e) {
    console.error(`履歴の記録に失敗: ${e.message}`);
  }
}

function list(limit = 50) {
  let names;
  try {
    names = fs.readdirSync(LOG_DIR).filter((n) => /^op_.*\.json$/.test(n));
  } catch {
    return [];
  }
  return names.sort().reverse().slice(0, limit).flatMap((n) => {
    try {
      return [JSON.parse(fs.readFileSync(path.join(LOG_DIR, n), 'utf8'))];
    } catch {
      return [];
    }
  });
}

module.exports = { record, list };
