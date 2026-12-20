'use strict';

const $ = (id) => document.getElementById(id);
const STATE = { stopped: '停止中', starting: '起動中', running: '稼働中', stopping: '停止処理中', unknown: '状態不明' };
const OPS = { start: '起動', stop: '停止', restart: '再起動', mapswitch: 'マップ切替', map: 'マップ切替', update: '更新', 'update-check': '更新確認', mods: 'MOD', launch: '起動設定', list: 'リスト', ban: 'BAN', unban: 'BAN解除', rcon: 'コマンド', restore: '復元', backup: 'バックアップ', change: '設定変更', apply: '設定反映', verify: '反映確認', kick: 'キック', chat: 'チャット', save: '保存', schedule: '予約', notify: '通知', auth: '認証', lock: 'ロック' };
const KIND = { stop: '停止', restart: '再起動', map: 'マップ切替' };
const PHASE = { apply: '設定を反映中', restore: '復元中', backup: 'バックアップ中', update: '更新中' };
const MAPS = { TheIsland_WP: 'アイランド', ScorchedEarth_WP: 'スコーチドアース', TheCenter_WP: 'センター', Aberration_WP: 'アベレーション', Extinction_WP: 'エクスティンクション', Ragnarok_WP: 'ラグナロク', Valguero_WP: 'ヴァルゲロ', Genesis_WP: 'ジェネシス Part 1' };
const TAGS = { manual: '手動', webui_apply: '設定の反映前', webui_mods: 'MOD 変更前', webui_mapswitch: 'マップ切替前', webui_prerestore: '復元前', webui_update: '更新前', webui_launch: '起動設定の変更前' };
const mapName = (id) => MAPS[id] || id || '-';
// 画面に出すときだけ、長いフォルダーの場所を縮める（記録そのものは変えない）
const tidy = (text) => String(text).replace(/[A-Za-z]:\\[^\n]*?\\backups\\/g, 'backups\\');
const plain = (v) => (v === 'true' ? '有効' : v === 'false' ? '無効' : v);
let last = null;

async function api(url, body) {
  const options = body === undefined
    ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(url, options);
  if (res.status === 401) {
    location.href = '/login.html';
    throw new Error('ログインしてください');
  }
  const data = await res.json();
  if (res.status === 404) $('oldServer').hidden = false;
  if (!res.ok) throw new Error(data.error);
  return data;
}

let messageTimer = null;
function say(text, isError) {
  const box = $('message');
  $('messageText').textContent = text;
  box.className = isError ? 'message error' : 'message';
  box.hidden = false;
  clearTimeout(messageTimer);
  if (!isError) messageTimer = setTimeout(() => { box.hidden = true; }, 8000);
}
$('messageClose').addEventListener('click', () => { $('message').hidden = true; });

const gb = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
const when = (iso) => (iso ? new Date(iso).toLocaleString('ja-JP') : '-');

function definitions(el, rows) {
  el.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    return [dt, dd];
  }));
}

function uptime(iso) {
  if (!iso) return '-';
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  return `${Math.floor(min / 60)}時間${min % 60}分`;
}

function render(s) {
  last = s;
  $('oldServer').hidden = s.apiVersion === 4;
  const label = (s.busy && PHASE[s.busy.phase]) || STATE[s.state];
  const running = s.state === 'running';
  const map = mapName(s.launch.map);
  $('chip').textContent = running ? `${label} ${s.players}/${s.launch.maxPlayers}人` : label;
  $('chip').className = `chip ${s.state}`;
  $('beacon').className = `beacon ${s.state}`;
  $('stateWord').textContent = label;
  $('headline').textContent = {
    running: s.players ? `${map}で ${s.players} 人が遊んでいます` : `${map}で動いています。接続している人はいません`,
    starting: `${map}を準備しています。接続できるまで数分かかります`,
    stopping: 'サーバーを終了しています',
    stopped: `次に起動するマップは${map}です`,
    unknown: 'サーバーの状態を確認できません。「詳しい情報」と記録を確認してください',
  }[s.state];
  $('seats').hidden = !running;
  if (running) {
    $('seats').replaceChildren(...Array.from({ length: Number(s.launch.maxPlayers) || 0 }, (_, n) => el('i', undefined, n < s.players ? 'taken' : '')));
  }
  const facts = running
    ? [['接続人数', `${s.players} / ${s.launch.maxPlayers} 人`], ['稼働時間', uptime(s.startedAt)], ['最後のセーブ', when(s.lastSaveAt)], ['使用メモリ', s.memoryBytes ? gb(s.memoryBytes) : '-']]
    : [['最大人数', `${s.launch.maxPlayers || '-'} 人`], ['最後のセーブ', when(s.lastSaveAt)]];
  $('facts').replaceChildren(...facts.map(([k, v]) => {
    const box = el('div');
    box.append(el('dt', k), el('dd', v));
    return box;
  }));
  definitions($('status'), [
    ['マップ', map],
    ['最大人数', s.launch.maxPlayers || '-'],
    ['ゲームポート', s.launch.port || '-'],
    ['チート対策（BattlEye）', s.launch.battleye ? '使う' : '使わない'],
    ['上の起動内容', s.launch.source === 'process' ? '今動いているサーバーのもの' : '次の起動で使うもの'],
    ['MOD', s.launch.mods && s.launch.mods.length ? s.launch.mods.join(', ') : 'なし'],
    ['サーバーの版（ビルド番号）', s.buildId || '-'],
  ]);
  $('statusError').textContent = s.error || '';

  definitions($('host'), [
    ['このPCのメモリ', `${gb(s.host.totalBytes - s.host.freeBytes)} / ${gb(s.host.totalBytes)} 使用`],
    ['Palworld サーバー', s.host.palRunning === null ? '不明' : s.host.palRunning ? `稼働中 ${gb(s.host.palMemoryBytes)}` : '停止中'],
  ]);
  $('memoryWarn').textContent = s.host.freeBytes < 4 * 1024 ** 3 ? 'このPCの空きメモリが 4GB を下回っています' : '';

  const idle = !s.busy;
  const up = s.state === 'running' || s.state === 'starting';
  $('start').disabled = !(idle && s.state === 'stopped');
  $('save').disabled = !(idle && s.state === 'running');
  $('stopNow').disabled = !(idle && s.state === 'running');
  $('stop5').disabled = $('stopAt').disabled = !(idle && up);

  $('restartNow').disabled = !(idle && s.state === 'running');
  $('restart5').disabled = $('restartAt').disabled = !(idle && up);
  $('backupNow').disabled = !idle;
  $('updateApply').disabled = $('updateCheck').disabled = !idle;
  $('chatSend').disabled = !(idle && s.state === 'running');

  // 押せない操作は隠して、今できることだけを見せる
  $('start').hidden = s.state !== 'stopped';
  $('save').hidden = s.state !== 'running';
  $('power').hidden = s.state === 'stopped';
  $('powerIdle').hidden = s.state !== 'stopped';

  $('schedule').hidden = !s.schedule;
  if (s.schedule) $('scheduleText').textContent = `${KIND[s.schedule.kind]}予約: ${when(s.schedule.at)}`;
  $('lastResult').hidden = !s.lastResult;
  if (s.lastResult) {
    $('lastResult').className = s.lastResult.ok ? 'result' : 'result failed';
    $('lastResult').textContent = `直近の${OPS[s.lastResult.op]}は${s.lastResult.ok ? '成功しました' : '失敗しました'}（${when(s.lastResult.at)}）\n${tidy(s.lastResult.message)}`;
  }
}

async function refresh() {
  try {
    const before = last && last.pendingCount;
    const state = last && last.state;
    render(await api('/api/server/status'));
    await loadPending();
    // 画面の外で反映・破棄されたときは、入力中の値を残したまま読み直す
    if (!$('settings').hidden && before !== last.pendingCount) await loadSettings();
    if (!$('mods').hidden && state !== last.state) drawMods();
    updateFlow();
    if (!$('players').hidden) await loadPlayers();
    if (!$('dashboard').hidden) {
      const { lines } = await api('/api/logs/tail');
      $('log').textContent = lines.length ? lines.join('\n') : '記録はまだありません';
    }
  } catch (e) {
    $('chip').textContent = '取得失敗';
    $('chip').className = 'chip unknown';
    $('beacon').className = 'beacon unknown';
    $('stateWord').textContent = '取得できません';
    $('headline').textContent = '管理画面の黒いウィンドウが開いているか確認してください';
    $('seats').hidden = true;
    $('facts').replaceChildren();
    $('statusError').textContent = e.message;
  }
}

async function loadHistory() {
  const { items } = await api('/api/history');
  $('historyRows').replaceChildren(...items.map((i) => {
    const tr = el('tr', undefined, i.ok ? '' : 'failed');
    const cells = [['日時', when(i.at)], ['操作', OPS[i.op] || i.op], ['結果', i.ok ? '成功' : '失敗'], ['内容', tidy(i.message)]];
    for (const [name, v] of cells) {
      const td = el('td', v, name === '内容' ? 'wrap' : '');
      td.dataset.label = name;
      tr.append(td);
    }
    return tr;
  }));
}

function action(id, question, url, body, done) {
  $(id).addEventListener('click', async () => {
    if (question && !confirm(question())) return;
    $(id).disabled = true;
    try {
      await api(url, body());
      say(done);
    } catch (e) {
      say(e.message, true);
    }
    refresh();
  });
}

const players = () => (last && last.players ? `接続中のプレイヤーが ${last.players} 人います。` : '');

action('start', () => 'サーバーを起動します。よろしいですか？', '/api/server/start', () => ({}), '起動を開始しました。接続可能になるまで数分かかります。');
action('save', null, '/api/world/save', () => ({}), 'ワールドを保存しました。');
action('stopNow', () => `${players()}事前通知なしで今すぐ停止します。よろしいですか？`, '/api/server/stop', () => ({ mode: 'now' }), '停止処理を開始しました。');
action('stop5', () => '5分後に停止します。よろしいですか？', '/api/server/stop', () => ({ mode: 'delay5' }), '5分後の停止を予約しました。');
action('stopAt', () => `${$('stopTime').value || '(未入力)'} に停止します。よろしいですか？`, '/api/server/stop', () => ({ mode: 'at', at: $('stopTime').value }), '停止を予約しました。');
action('cancel', null, '/api/schedule/cancel', () => ({}), '予約を取り消しました。');

document.querySelectorAll('nav button').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach((b) => {
      b.classList.toggle('active', b === button);
      if (b === button) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    document.querySelectorAll('main').forEach((m) => { m.hidden = m.id !== button.dataset.tab; });
    const load = { history: loadHistory, settings: loadSettings, players: () => Promise.all([loadPlayers(), loadLists()]), backups: loadBackups, launch: loadLaunch, mods: loadMods }[button.dataset.tab];
    if (load) load().catch((e) => say(e.message, true));
  });
});

$('logout').addEventListener('click', async () => {
  if (dirtyAreas().length && !confirm('保存していない変更があります。破棄してログアウトしますか？')) return;
  discardAllDrafts();
  await api('/api/auth/logout', {});
  location.href = '/login.html';
});

$('passwordForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('newPw').value !== $('newPw2').value) return say('新しいパスワードが一致しません', true);
  try {
    await api('/api/auth/password', { current: $('curPw').value, next: $('newPw').value });
    location.href = '/login.html';
  } catch (err) {
    say(err.message, true);
  }
});

// ---- 再起動 ----------------------------------------------------------
action('restartNow', () => `${players()}事前通知なしで今すぐ再起動します。よろしいですか？`, '/api/server/restart', () => ({ mode: 'now' }), '再起動を開始しました。');
action('restart5', () => '5分後に再起動します。よろしいですか？', '/api/server/restart', () => ({ mode: 'delay5' }), '5分後の再起動を予約しました。');
action('restartAt', () => `${$('restartTime').value || '(未入力)'} に再起動します。よろしいですか？`, '/api/server/restart', () => ({ mode: 'at', at: $('restartTime').value }), '再起動を予約しました。');

// ---- 未反映の変更 ----------------------------------------------------
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const show = (v) => (v === null || v === undefined || v === '' ? 'なし' : plain(v));

async function run(fn, done) {
  try {
    const result = await fn();
    say((result && result.message) || done);
  } catch (e) {
    say(e.message, true);
  }
  refresh();
}

function smallButton(text, onClick, disabled) {
  const b = el('button', text);
  b.disabled = !!disabled;
  b.addEventListener('click', onClick);
  return b;
}

async function loadPending() {
  if (!last || !last.pendingCount) {
    $('pendingBanner').hidden = true;
    return;
  }
  const { items } = await api('/api/pending');
  $('pendingBanner').hidden = !items.length;
  const stopped = last.state === 'stopped' && !last.busy;
  $('pendingTitle').textContent = `未反映の変更が ${items.length} 件`;
  $('pendingNote').textContent = stopped
    ? '今すぐ書き込めます'
    : '次の停止・再起動で反映します';
  // 対応が必要なときは中身を開いて見せる
  // 同じ状況では一度だけ開く（閉じた後に自動更新で開き直さない）
  const attention = items.some((c) => c.conflict !== null) ? 'conflict' : stopped ? 'stopped' : '';
  if (attention && attention !== $('pendingDetails').dataset.attention) $('pendingDetails').open = true;
  $('pendingDetails').dataset.attention = attention;
  $('applyNow').hidden = !stopped;
  $('applyRestart').hidden = last.state !== 'running' || !!last.busy;
  $('pendingList').replaceChildren(...items.map((c) => {
    const li = el('li', `${c.label}: ${show(c.before)} から ${plain(c.after)} へ`);
    if (c.conflict !== null) {
      li.append(el('span', ` 設定ファイル側の値が ${plain(c.conflict)} に変わったため保留中 `, 'error'),
        smallButton('この画面の値で上書き', () => run(() => api('/api/pending/overwrite', { key: c.key }), '次の反映で上書きします。')));
    }
    li.append(smallButton('破棄', () => run(async () => {
      await api('/api/pending/discard', { key: c.key });
      await loadSettings();
    }, '破棄しました。')));
    return li;
  }));
}

$('applyNow').addEventListener('click', () => run(async () => {
  const r = await api('/api/pending/apply', {});
  await loadSettings();
  return r;
}, '書き込みました。'));
action('applyRestart', () => `${players()}今すぐ再起動して反映します。よろしいですか？`, '/api/server/restart', () => ({ mode: 'now' }), '再起動を開始しました。');
$('discardAll').addEventListener('click', () => {
  if (!confirm('未反映の変更をすべて破棄します。よろしいですか？')) return;
  run(async () => {
    await api('/api/pending/discard', {});
    await loadSettings();
  }, '破棄しました。');
});

// ---- ゲーム設定 ------------------------------------------------------
let items = [];
const edits = new Map(); // key -> 入力中の値

const baseValue = (i) => (i.pending !== null && i.type !== 'password' ? i.pending : i.current);

const sameValue = (item, value) => {
  const original = String(baseValue(item) ?? '');
  return value === original || (item.type !== 'string' && item.type !== 'password' && item.type !== 'bool' && value !== '' && original !== '' && Number(value) === Number(original));
};

async function loadSettings() {
  try {
    ({ items } = await api('/api/settings'));
  } catch (e) {
    $('loadError').hidden = false;
    throw e;
  }
  $('loadError').hidden = true;
  for (const [key, value] of edits) {
    const item = items.find((i) => i.key === key);
    if (!item || sameValue(item, value)) edits.delete(key);
  }
  drawSettings();
}

function control(item) {
  let input;
  if (item.type === 'bool') {
    input = el('select');
    for (const v of ['true', 'false']) input.append(new Option(plain(v), v));
  } else {
    input = el('input');
    input.type = item.type === 'password' ? 'password' : item.type === 'string' ? 'text' : 'number';
    if (input.type === 'number') {
      input.min = item.min;
      input.max = item.max;
      input.step = 'any';
    }
    if (item.type === 'password') {
      input.autocomplete = 'new-password';
      input.placeholder = item.pending !== null ? '変更を保留中' : item.isSet ? '設定済み（変更する場合のみ入力）' : '未設定';
    }
  }
  input.value = edits.has(item.key) ? edits.get(item.key) : baseValue(item) ?? '';
  input.disabled = item.duplicated;
  return input;
}

function updateReview() {
  $('review').disabled = !edits.size;
  $('saveBar').hidden = !edits.size;
  $('editCount').textContent = `${edits.size} 件を変更中（まだ保存していません）`;
  updateFlow();
}

function card(item) {
  const box = el('div', undefined, 'param');
  const info = el('div');
  const edit = el('div', undefined, 'edit');
  box.append(info, edit);
  const range = item.min !== undefined ? `（${item.min}〜${item.max}）` : '';
  const desc = item.desc.replace(/True で/g, '有効にすると').replace(/False で/g, '無効にすると');
  const current = item.type === 'password'
    ? (item.isSet ? '設定済み' : '未設定')
    : `今の値 ${show(item.current)}、初期値 ${show(item.def)}`;
  info.append(
    el('h4', item.label),
    el('p', desc + range, 'note'),
    el('p', current + (item.pending !== null && item.type !== 'password' ? `、反映待ち ${plain(item.pending)}` : item.pending !== null ? '、反映待ちあり' : ''), 'note'),
    el('span', `${item.key} [${item.file}]`, 'key'));
  const input = control(item);
  input.setAttribute('aria-label', item.label);
  const warn = el('p', item.duplicated ? '設定ファイルに同じ項目が複数行あるため編集できません' : '', 'error');
  const onInput = () => {
    const original = baseValue(item) ?? '';
    const same = input.value === original || (input.type === 'number' && input.value !== '' && original !== '' && Number(input.value) === Number(original));
    if (input.value === '' || same) edits.delete(item.key);
    else edits.set(item.key, input.value);
    box.classList.toggle('changed', edits.has(item.key));
    warn.textContent = item.rec && Number(input.value) > item.rec ? `推奨の上限 ${item.rec} を超えています` : '';
    updateReview();
  };
  input.addEventListener('input', onInput);
  edit.append(input, warn);
  if (item.def !== null && item.type !== 'password' && !item.duplicated) {
    edit.append(smallButton('初期値にする', () => {
      input.value = item.def;
      onInput();
    }));
  }
  box.classList.toggle('changed', edits.has(item.key));
  return box;
}

function drawSettings() {
  const word = $('search').value.trim().toLowerCase();
  const commonOnly = $('commonOnly').checked;
  // 検索中と「変更中だけ」のときは、絞り込みに関係なく全項目から探す
  const shown = items.filter((i) =>
    (!word || `${i.label} ${i.key}`.toLowerCase().includes(word)) &&
    (word || $('changedOnly').checked || !commonOnly || i.tier === 1) &&
    (!$('changedOnly').checked || edits.has(i.key) || i.pending !== null));
  $('shownCount').textContent = `全 ${items.length} 件中 ${shown.length} 件を表示`;
  const nodes = [];
  let category = null;
  let grid;
  for (const item of shown) {
    if (item.category !== category) {
      category = item.category;
      grid = el('div', undefined, 'grid');
      const heading = el('h3', category.replace('（Game.ini）', ''));
      if (category.includes('（Game.ini）')) heading.append(el('span', '反映未確認', 'tag'));
      nodes.push(heading, grid);
    }
    grid.append(card(item));
  }
  $('params').classList.toggle('show-keys', !!word);
  const headings = nodes.filter((n) => n.tagName === 'H3');
  $('catNav').replaceChildren(...headings.map((h) => smallButton(h.firstChild.textContent, () => h.scrollIntoView())));
  $('params').replaceChildren(...(nodes.length ? nodes : [el('p', '該当する項目がありません')]));
  updateReview();
}

for (const id of ['search', 'commonOnly', 'changedOnly']) $(id).addEventListener('input', drawSettings);
$('revertEdits').addEventListener('click', () => {
  if (!confirm('入力中の変更を取り消して、元の値に戻します。よろしいですか？')) return;
  edits.clear();
  drawSettings();
});
$('reload').addEventListener('click', () => loadSettings().catch((e) => say(e.message, true)));

$('review').addEventListener('click', () => {
  $('diff').replaceChildren(...[...edits].map(([key, value]) => {
    const i = items.find((x) => x.key === key);
    const text = i.type === 'password' ? '新しいパスワードに変更' : `${show(baseValue(i))} から ${plain(value)} へ`;
    return el('li', `${i.label}: ${text}`);
  }));
  const stopped = last && last.state === 'stopped';
  $('applyChoice').hidden = stopped;
  $('stoppedNote').hidden = !stopped;
  $('reviewDialog').showModal();
});
$('closeDialog').addEventListener('click', () => $('reviewDialog').close());
$('confirmSave').addEventListener('click', async () => {
  const risky = [...edits.keys()].map((k) => items.find((x) => x.key === k)).filter((i) => i.confirm);
  if (risky.length && !confirm(`影響の大きい項目を含みます: ${risky.map((i) => i.label).join('、')}\n本当に保存しますか？`)) return;
  // いつ反映するかは、保存した後の「次の操作」で選ぶ
  const body = { changes: [...edits].map(([key, value]) => ({ key, value })), apply: { mode: 'hold' } };
  $('reviewDialog').close();
  await run(async () => {
    const r = await api('/api/settings/save', body);
    edits.clear();
    if (r.written || r.pending) showNext('ゲーム設定');
    await loadSettings();
    return { message: r.written ? `${r.count} 件を書き込みました。` : `保存しました（反映待ち ${r.pending} 件）。` };
  });
});

// ---- プレイヤー ------------------------------------------------------
async function loadPlayers() {
  const { available, players: list } = await api('/api/players');
  $('playersNote').textContent = !available ? 'サーバーが動いていないか、応答していないため表示できません' : list.length ? '' : '接続中のプレイヤーはいません';
  $('playerRows').replaceChildren(...list.map((p) => {
    const tr = el('tr');
    const td = el('td', undefined, 'ops');
    td.append(smallButton('キック', () => {
      if (confirm(`${p.name} をキックします。よろしいですか？`)) run(() => api('/api/players/kick', { id: p.id }), 'キックしました。');
    }));
    const ban = smallButton('BAN', () => {
      if (confirm(`${p.name} を BAN します。よろしいですか？`)) run(async () => {
        await api('/api/players/ban', { id: p.id });
        await loadLists();
      }, 'BAN しました。');
    });
    ban.className = 'danger';
    td.append(ban);
    const name = el('td', p.name);
    const id = el('td', p.id, 'id');
    name.dataset.label = '名前';
    id.dataset.label = 'ID';
    tr.append(name, id, td);
    return tr;
  }));
}

$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const type = document.querySelector('input[name=chatType]:checked').value;
  run(async () => {
    await api('/api/chat', { type, message: $('chatText').value });
    $('chatText').value = '';
  }, '送信しました。');
});

// ---- バックアップ ----------------------------------------------------
const size = (b) => `${(b / 1024 ** 2).toFixed(0)} MB`;

async function loadBackups() {
  const data = await api('/api/backups');
  $('backupInfo').textContent = `合計 ${gb(data.totalBytes)}${data.freeBytes === null ? '' : ` / ドライブ空き ${gb(data.freeBytes)}`}`;
  $('backupRows').replaceChildren(...data.items.map((b) => {
    const tr = el('tr');
    const s = b.stamp;
    const date = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13)}`;
    const scope = el('select');
    scope.append(new Option('ワールドのみ', 'world'), new Option('設定のみ', 'config'), new Option('両方', 'both'));
    const td = el('td', undefined, 'ops');
    scope.setAttribute('aria-label', '復元する範囲');
    td.append(scope, smallButton('復元する', () => {
      const typed = prompt(`${b.name} から「${scope.selectedOptions[0].text}」を復元します。\nサーバーは安全停止し、復元後は停止したままになります。\n続けるには ${b.confirm} と入力してください。`);
      if (typed === null) return;
      run(() => api('/api/backups/restore', { name: b.name, scope: scope.value, confirm: typed.trim() }), '復元を開始しました。結果はダッシュボードに表示します。');
    }, !!(last && last.busy)));
    const parts = b.contents.map((c) => (c === 'Config' ? '設定' : c === 'SavedArks' ? 'ワールド' : c)).join('、');
    const cells = [['日時', date], ['きっかけ', TAGS[b.tag] || b.tag], ['内容', parts + (b.maps.length ? `（${b.maps.map(mapName).join('、')}）` : '')], ['サイズ', size(b.size)]];
    tr.append(...cells.map(([name, v]) => {
      const cell = el('td', v);
      cell.dataset.label = name;
      return cell;
    }), td);
    return tr;
  }));
}

$('backupNow').addEventListener('click', async () => {
  $('backupNow').disabled = true;
  say('バックアップを取得しています…');
  await run(async () => {
    const r = await api('/api/backups', {});
    await loadBackups();
    return r;
  }, 'バックアップしました。');
});

