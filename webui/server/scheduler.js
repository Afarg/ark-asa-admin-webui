'use strict';

// 停止・再起動の予約（5分後 / 時刻指定）。このプロセス内のタイマーで実行する。
// タスクスケジューラは使わないため、webui を終了すると予約は消える。予約は同時に1つ。
const control = require('./server_control');
const history = require('./history');

const KINDS = {
  stop: { label: '停止', word: 'stop', run: () => control.beginStop('予約停止') },
  restart: { label: '再起動', word: 'restart', run: () => control.beginRestart('予約再起動') },
  map: { label: 'マップ切替', word: 'map change restart', run: (option) => control.beginMapSwitch(option, '予約マップ切替') },
};

let plan = null; // { kind, at: Date, fromSettings, timers: [] }

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function get() {
  return plan ? { kind: plan.kind, at: plan.at.toISOString(), fromSettings: plan.fromSettings, option: plan.option } : null;
}

function clear() {
  if (!plan) return false;
  plan.timers.forEach(clearTimeout);
  plan = null;
  return true;
}

function resolveTime(mode, time) {
  const now = new Date();
  if (mode === 'delay5') return new Date(now.getTime() + 5 * 60000);
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ''));
  if (mode !== 'at' || !m) throw new control.OpError(400, '実行方法または時刻の指定が不正です');
  const at = new Date(now);
  at.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (at.getTime() - now.getTime() < 60000) at.setDate(at.getDate() + 1);
  return at;
}

function schedule(kind, mode, time, fromSettings = false, option = null) {
  const { label, word, run } = KINDS[kind];
  const at = resolveTime(mode, time);
  clear();
  const wait = at.getTime() - Date.now();
  const timers = [
    setTimeout(() => {
      plan = null;
      try {
        run(option);
      } catch (e) {
        history.record(kind, false, `予約した${label}を実行できませんでした: ${e.message}`);
      }
    }, wait),
  ];
  for (const min of [15, 5]) {
    const delay = wait - min * 60000;
    if (delay > 1000) timers.push(setTimeout(() => control.notify(`Server ${word} at ${hhmm(at)} (${min} min left)`), delay));
  }
  plan = { kind, at, fromSettings, option, timers };
  history.record('schedule', true, `${label}を予約: ${at.toLocaleString('ja-JP')}`);
  // 15分前通知に間に合わない予約は、登録直後に1回知らせる
  if (wait <= 15 * 60000) control.notify(`Server will ${word} at ${hhmm(at)}`);
  return get();
}

function cancel() {
  if (!plan) throw new control.OpError(404, '予約はありません');
  const { label, word } = KINDS[plan.kind];
  clear();
  history.record('schedule', true, `${label}の予約を取り消し`);
  control.notify(`Server ${word} has been cancelled`);
}

module.exports = { get, schedule, cancel, clear, resolveTime };
