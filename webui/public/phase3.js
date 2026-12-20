'use strict';
/* global $, api, el, run, say, smallButton, players, last, edits, drawSettings, mapName, refresh */

// ---- 起動設定・マップ -------------------------------------------------
let launchData = null;

let launchSaved = null; // 読み込んだ時点の入力欄の内容。違っていれば未保存
const launchForm = () => JSON.stringify([$('maxPlayers').value, $('battleye').checked, $('platform').value, $('idleKick').checked, $('exclusiveJoin').checked]);
const launchDirty = () => launchSaved !== null && launchSaved !== launchForm();

async function loadLaunch() {
  launchData = await api('/api/launch');
  const { next, maps } = launchData;
  if (!launchDirty()) {
    $('maxPlayers').value = next.maxPlayers;
    $('battleye').checked = next.battleye;
    $('platform').value = next.platform;
    $('idleKick').checked = next.idleKick;
    $('exclusiveJoin').checked = next.exclusiveJoin;
    launchSaved = launchForm();
  }
  updateFlow();
  $('launchSource').textContent = next.overridden
    ? 'この画面で保存した設定を使っています。'
    : '初期の設定を使っています。';
  $('mapRows').replaceChildren(...maps.map((m) => {
    const current = m.id === next.map;
    const tr = el('tr', undefined, current ? 'current' : '');
    const td = el('td', undefined, 'ops');
    if (current) td.append(el('strong', '選択中'));
    else {
      const button = smallButton('このマップに切り替える', () => switchMap(m), !!(last && last.busy));
      button.setAttribute('aria-label', `${m.label}に切り替える`);
      td.append(button);
    }
    const name = el('td', m.label);
    name.title = m.id;
    const save = el('td', m.hasSave ? 'あり' : 'なし（最初は新しい世界）');
    save.dataset.label = 'セーブ';
    tr.dataset.map = m.id;
    tr.append(name, save, td);
    return tr;
  }));
}

function switchMap(map) {
  const stopped = last && last.state === 'stopped';
  const mode = stopped ? 'now' : $('mapMode').value;
  const how = stopped ? 'サーバーは停止したままになります。' : mode === 'now' ? '今すぐ安全停止して切り替え、起動します。' : mode === 'delay5' ? '5分後に切り替えます。' : `${$('mapTime').value || '(未入力)'} に切り替えます。`;
  if (!confirm(`${map.label}に切り替えます。\n${stopped ? '' : players()}${how}\n\n・元のマップのセーブは残ります。キャラクターやアイテムは引き継がれません。\n・MOD がこのマップに対応しているか確認してください。`)) return;
  run(async () => {
    await api('/api/map/switch', { map: map.id, mode, at: $('mapTime').value });
    if (stopped) showNext('マップ');
    await loadLaunch();
  }, mode === 'now' ? 'マップ切替を開始しました。結果はダッシュボードに表示します。' : 'マップ切替を予約しました。');
}

$('launchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!confirm('起動設定を保存します。次回の起動・再起動から有効になります。よろしいですか？')) return;
  run(async () => {
    await api('/api/launch/save', {
      maxPlayers: Number($('maxPlayers').value),
      battleye: $('battleye').checked,
      platform: $('platform').value,
      idleKick: $('idleKick').checked,
      exclusiveJoin: $('exclusiveJoin').checked,
    });
    launchSaved = null;
    showNext('起動の設定');
    await loadLaunch();
  }, '保存しました。');
});

$('launchReset').addEventListener('click', () => {
  if (!confirm('起動の設定（マップと MOD を含む）を初期の設定に戻します。よろしいですか？')) return;
  run(async () => {
    await api('/api/launch/reset', {});
    launchSaved = null;
    showNext('起動の設定');
    await loadLaunch();
  }, '初期の設定に戻しました。');
});

// ---- MOD ---------------------------------------------------------------
let modList = [];
let modData = null;
let cfReady = false;
let results = [];
let nextIndex = null;
// CurseForge から取得した情報。保存はせず、この画面を開いている間だけ持つ
const modInfo = new Map();

const modsDirty = () => !!modData && JSON.stringify(modList) !== JSON.stringify(modData.mods);
const modName = (m) => (modInfo.get(m.id) || {}).name || m.name || `MOD ${m.id}`;

function modStatus(m) {
  const saved = modData.mods.find((x) => x.id === m.id);
  if (!saved || saved.enabled !== m.enabled) return ['未保存', 'hold'];
  if (!m.enabled) return ['使わない設定', 'off'];
  const inUse = last && last.state !== 'stopped' && last.launch.source === 'process' && (last.launch.mods || []).includes(m.id);
  if (inUse) return ['この MOD を指定して起動中', 'on'];
  return modData.active.includes(m.id) ? ['次の起動で自動ダウンロード', 'on'] : ['起動には使われません（起動の設定が初期状態）', 'off'];
}

function drawMods() {
  $('modEmpty').hidden = !!modList.length;
  $('modRows').replaceChildren(...modList.map((m, index) => {
    const li = el('li');
    const info = modInfo.get(m.id);
    const [status, tone] = modStatus(m);
    const title = el('div', undefined, 'mod-title');
    title.append(el('strong', modName(m)), el('span', status, `tag ${tone}`));
    if (info && info.price === 'paid') title.append(el('span', '有料 MOD', 'tag hold'));
    const sub = el('p', `番号 ${m.id}${info && m.name && m.name !== info.name ? `、メモ: ${m.name}` : ''}`, 'note');
    const main = el('div');
    main.append(title, sub);
    const use = el('label', undefined, 'inline');
    const enabled = el('input');
    enabled.type = 'checkbox';
    enabled.checked = m.enabled;
    enabled.setAttribute('aria-label', `${modName(m)}を使う`);
    enabled.addEventListener('change', () => { m.enabled = enabled.checked; drawMods(); });
    use.append(enabled, ' 使う');
    const move = (to) => {
      modList.splice(index, 1);
      modList.splice(to, 0, m);
      drawMods();
    };
    const ops = el('div', undefined, 'actions');
    ops.append(
      use,
      smallButton('上へ', () => move(index - 1), index === 0),
      smallButton('下へ', () => move(index + 1), index === modList.length - 1),
      smallButton('外す', () => {
        modList.splice(index, 1);
        drawMods();
        drawResults();
      })
    );
    li.append(main, ops);
    return li;
  }));
  const active = modData.active.length;
  $('modActive').textContent = active ? `保存済みの構成では、次の起動で ${active} 件の MOD を使います。` : '保存済みの構成では、MOD を使いません。';
  $('modSaveBar').hidden = !modsDirty();
  updateFlow();
}

async function fetchNames() {
  const ids = modList.map((m) => m.id).filter((id) => !modInfo.has(id));
  if (!cfReady || !ids.length) return;
  const { items } = await api('/api/cf/lookup', { ids });
  for (const item of items) modInfo.set(item.id, item);
}

async function loadMods() {
  const keep = modsDirty();
  modData = await api('/api/mods');
  if (!keep) modList = modData.mods.map((m) => ({ ...m }));
  $('modRevert').disabled = !modData.previous;
  drawMods();
  const { key } = await api('/api/cf/status');
  cfReady = key === 'set';
  $('cfSetup').hidden = cfReady;
  $('cfSearch').hidden = !cfReady;
  $('cfState').textContent = { set: 'API キー: 設定済み', unset: 'API キー: 未設定', invalid: 'API キー: 値の形が違うようです。貼り直してください' }[key];
  $('cfState').className = key === 'set' ? 'tag on' : 'tag hold';
  if (!cfReady) return;
  try {
    await fetchNames();
    drawMods();
    if (!results.length) await searchMods(0);
  } catch (e) {
    $('cfMessage').textContent = e.message;
  }
}

function addMod(id, name) {
  if (modList.some((m) => m.id === id)) return say('その MOD はもう一覧にあります', true);
  modList.push({ id, name, enabled: true });
  drawMods();
  drawResults();
  say('一覧に追加しました。まだ導入されていません。下の「MOD の構成を保存」を押してください。');
}

function drawResults() {
  $('cfResults').replaceChildren(...results.map((r) => {
    const li = el('li');
    const main = el('div');
    const title = el('div', undefined, 'mod-title');
    title.append(el('strong', r.name));
    if (r.price === 'paid') title.append(el('span', '有料 MOD', 'tag hold'));
    if (r.price === 'freemium') title.append(el('span', '一部有料', 'tag hold'));
    if (r.price === 'unknown') title.append(el('span', '有料かは未確認', 'tag'));
    const facts = [r.authors && `作者 ${r.authors}`, `ダウンロード ${r.downloads.toLocaleString('ja-JP')} 回`, r.updated && `更新 ${new Date(r.updated).toLocaleDateString('ja-JP')}`].filter(Boolean);
    main.append(title, el('p', r.summary, 'summary'), el('p', facts.join('、'), 'note'));
    if (r.url) {
      const link = el('a', 'CurseForge で詳しく見る');
      link.href = r.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      main.append(link);
    }
    const added = modList.some((m) => m.id === r.id);
    const blocked = r.price === 'paid' ? '有料のため追加しません' : !r.available ? '公開されていません' : '';
    const button = smallButton(added ? '追加済み' : blocked || '追加', () => {
      modInfo.set(r.id, r);
      addMod(r.id, '');
    }, added || !!blocked);
    if (!added && !blocked) {
      button.className = 'primary';
      button.setAttribute('aria-label', `${r.name}を追加`);
    }
    li.append(main, button);
    return li;
  }));
  $('cfMore').hidden = nextIndex === null;
}

async function searchMods(index) {
  $('cfMessage').textContent = '検索しています…';
  if (!index) {
    results = [];
    nextIndex = null;
    drawResults();
  }
  try {
    const r = await api('/api/cf/search', { query: $('cfQuery').value, sort: $('cfSort').value, index });
    results = index ? results.concat(r.items) : r.items;
    nextIndex = r.next;
    $('cfMessage').textContent = results.length ? '' : '見つかりませんでした。MOD 名の英語表記で試してください。';
  } catch (e) {
    $('cfMessage').textContent = e.message;
  }
  drawResults();
}

$('cfForm').addEventListener('submit', (e) => { e.preventDefault(); searchMods(0); });
$('cfSort').addEventListener('change', () => searchMods(0));
$('cfMore').addEventListener('click', () => searchMods(nextIndex));
$('cfRecheck').addEventListener('click', () => loadMods()
  .then(() => say(cfReady ? 'API キーを読み込みました。' : 'まだキーを読み取れません。.env を保存したか確認してください。', !cfReady))
  .catch((e) => say(e.message, true)));

function saveMods(list, question, after) {
  if (!confirm(question)) return;
  say('保存しています（構成が変わる場合はバックアップを取ります）…');
  run(async () => {
    const r = await api('/api/mods/save', { mods: list });
    modList = list.map((m) => ({ ...m }));
    modData = { ...modData, mods: list.map((m) => ({ ...m })) };
    if (r.changed) showNext('MOD の構成');
    await loadMods();
    if (after) after();
  }, 'MOD の構成を保存しました。');
}

$('modAdd').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = $('modId').value.trim();
  if (!/^[1-9]\d{0,9}$/.test(id)) return say('番号は数字で入力してください', true);
  if (modList.some((m) => m.id === id)) return say('その MOD はもう一覧にあります', true);
  addMod(id, $('modName').value.trim());
  $('modAdd').reset();
  fetchNames().then(drawMods).catch((err) => { $('cfMessage').textContent = err.message; });
});
$('modSave').addEventListener('click', () => saveMods(modList, 'MOD の構成を保存します。\nMOD を外すと、その MOD の建造物・生物・アイテムがワールドから消える可能性があります。保存しますか？'));
$('modDiscard').addEventListener('click', () => {
  if (!confirm('MOD の未保存の変更を取り消します。よろしいですか？')) return;
  modList = modData.mods.map((m) => ({ ...m }));
  drawMods();
  drawResults();
});
$('modRevert').addEventListener('click', () => saveMods(modData.previous, '一つ前に保存していた MOD の構成に戻して保存します。今の未保存の変更は消えます。よろしいですか？'));

// ---- BAN・リスト・コマンド ---------------------------------------------
async function loadLists() {
  const data = await api('/api/lists');
  for (const kind of ['admin', 'join']) {
    $(`${kind}Rows`).replaceChildren(...data[kind].map((id) => {
      const li = el('li');
      li.append(el('span', id, 'id'));
      li.append(smallButton('削除', () => {
        if (confirm(`${id} を削除します。よろしいですか？`)) run(async () => {
          await api('/api/lists/remove', { kind, id });
          showNext('プレイヤーのリスト');
          await loadLists();
        }, '削除しました。再起動後に反映されます。');
      }));
      return li;
    }));
  }
  $('banRows').replaceChildren(...data.bans.map((b) => {
    const li = el('li');
    const who = el('span', `${b.name || '名前不明'} `);
    who.append(el('span', b.id, 'id'));
    li.append(who, smallButton('BAN 解除', () => unban(b.id)));
    return li;
  }));
}

function unban(id) {
  if (!confirm(`${id} の BAN を解除します。よろしいですか？`)) return;
  run(async () => {
    await api('/api/players/unban', { id });
    await loadLists();
  }, 'BAN を解除しました。');
}

for (const kind of ['admin', 'join']) {
  $(`${kind}Form`).addEventListener('submit', (e) => {
    e.preventDefault();
    if (kind === 'admin' && !confirm('この ID のプレイヤーは、ゲーム内で管理者コマンドを使えるようになります。追加しますか？')) return;
    run(async () => {
      await api('/api/lists/add', { kind, id: $(`${kind}Id`).value.trim() });
      $(`${kind}Id`).value = '';
      showNext('プレイヤーのリスト');
      await loadLists();
    }, '追加しました。再起動後に反映されます。');
  });
}
$('unbanForm').addEventListener('submit', (e) => {
  e.preventDefault();
  unban($('unbanId').value.trim());
});

$('rconForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const command = $('rconName').value;
  if (command === 'DestroyWildDinos' && !confirm('野生生物をすべて消して再出現させます。よろしいですか？')) return;
  run(async () => {
    const r = await api('/api/rcon/exec', { command, argument: $('rconArg').value });
    $('rconResult').textContent = r.message;
    $('rconResult').hidden = !r.message;
  }, '実行しました。');
});

$('rconName').addEventListener('change', () => { $('rconArg').hidden = $('rconName').value !== 'SetTimeOfDay'; });

// ---- 更新 ---------------------------------------------------------------
$('updateCheck').addEventListener('click', async () => {
  $('updateCheck').disabled = true;
  $('updateInfo').textContent = '確認中（1分ほどかかることがあります）…';
  try {
    const r = await api('/api/update/check', {});
    $('updateInfo').textContent = `${r.available ? '更新があります' : '最新です'}（今の版 ${r.installed}、最新の版 ${r.latest}）`;
  } catch (e) {
    $('updateInfo').textContent = e.message;
  }
  $('updateCheck').disabled = false;
});
$('updateApply').addEventListener('click', () => {
  if (!confirm(`${players()}サーバーを更新します。稼働中の場合は安全停止し、バックアップと更新のあとで起動します（停止中なら停止のまま）。数分以上かかります。よろしいですか？`)) return;
  run(() => api('/api/update/apply', {}), '更新を開始しました。結果はダッシュボードに表示します。');
});

// ---- 変更 → 保存 → 反映 の案内 ------------------------------------------
let nextWhat = null; // 保存した直後の内容。null なら案内を出さない

const showTab = (id) => document.querySelector(`nav [data-tab=${id}]`).click();

function dirtyAreas() {
  return [
    edits.size && { tab: 'settings', name: `ゲーム設定（${edits.size}件）` },
    launchDirty() && { tab: 'launch', name: '起動の設定' },
    modsDirty() && { tab: 'mods', name: 'MOD' },
  ].filter(Boolean);
}

function discardDraft(tab) {
  if (tab === 'settings') {
    edits.clear();
    drawSettings();
  } else if (tab === 'launch') {
    launchSaved = null;
    loadLaunch().catch((e) => say(e.message, true));
  } else {
    modList = modData.mods.map((m) => ({ ...m }));
    drawMods();
    drawResults();
  }
  updateFlow();
}

// ログアウト用（画面を離れるので描き直さない）
function discardAllDrafts() {
  edits.clear();
  launchSaved = null;
  modData = null;
}

function showNext(what) {
  nextWhat = what;
  updateFlow();
  window.scrollTo(0, 0);
}

function updateNext() {
  // 別の場所から起動・停止・再起動が始まったら、この案内は役目を終える
  if (last && last.busy && ['start', 'stop', 'restart', 'update'].includes(last.busy.op)) nextWhat = null;
  $('nextStep').hidden = !nextWhat;
  if (!nextWhat || !last) return;
  const free = !last.busy;
  const stopped = free && last.state === 'stopped';
  const running = free && last.state === 'running';
  const starting = free && last.state === 'starting';
  $('nextTitle').textContent = `${nextWhat}を保存しました`;
  $('nextText').textContent = stopped
    ? 'サーバーは止まっています。次に起動したときからゲームに反映されます。'
    : running ? 'ゲームに反映するには再起動が必要です。いつ再起動しますか。'
      : starting ? 'サーバーの起動中です。ゲームに反映するには、このあと再起動が必要です。'
        : '別の操作を実行中です。終わると、ここで次の操作を選べます。';
  $('nxStart').hidden = !stopped;
  $('nxNow').hidden = !running;
  $('nx5').hidden = !(running || starting);
  $('nxWhen').hidden = !(running || starting);
  $('nxLater').textContent = stopped ? '閉じる' : 'あとで';
  const replace = (running || starting) && last.schedule;
  $('nxNote').hidden = !replace;
  if (replace) $('nxNote').textContent = 'すでに予約があります。ここで再起動を選ぶと、その予約は置き換わります。';
}

// 各画面の「1 変える → 2 保存 → 3 反映」の現在位置
function updateFlow() {
  const step = { settings: edits.size ? 2 : 1, launch: launchDirty() ? 2 : 1, mods: modsDirty() ? 2 : 1 };
  const waiting = !!nextWhat || !!(last && last.pendingCount);
  for (const list of document.querySelectorAll('.steps')) {
    const area = list.dataset.area;
    const current = step[area] === 1 && waiting ? 3 : step[area];
    [...list.children].forEach((li, n) => {
      if (n + 1 === current) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
  }
  $('launchSaveBar').hidden = !launchDirty();

  const open = document.querySelector('main:not([hidden])').id;
  const elsewhere = dirtyAreas().filter((a) => a.tab !== open);
  $('unsaved').hidden = !elsewhere.length;
  $('unsaved').replaceChildren(...elsewhere.flatMap((a) => {
    const row = el('div', undefined, 'actions');
    row.append(el('strong', `まだ保存していません: ${a.name}`), smallButton('この画面へ戻る', () => showTab(a.tab)), smallButton('破棄', () => {
      if (confirm(`${a.name}の未保存の変更を破棄します。よろしいですか？`)) discardDraft(a.tab);
    }));
    return [row];
  }));

  updateNext();
  // 案内を出している間は、同じ内容の黄色い欄を重ねて出さない
  if (nextWhat) $('pendingBanner').hidden = true;
}

function nextRestart(id, question, body, done) {
  $(id).addEventListener('click', () => {
    if (!confirm(question())) return;
    run(async () => {
      await api('/api/server/restart', { ...body(), fromSettings: true });
      nextWhat = null;
    }, done);
  });
}
nextRestart('nxNow', () => `${players()}事前通知なしで今すぐ再起動します。よろしいですか？`, () => ({ mode: 'now' }), '再起動を開始しました。');
nextRestart('nx5', () => '5分後に再起動します。よろしいですか？', () => ({ mode: 'delay5' }), '5分後の再起動を予約しました。');
nextRestart('nxAt', () => `${$('nxTime').value || '(未入力)'} に再起動します。よろしいですか？`, () => ({ mode: 'at', at: $('nxTime').value }), '再起動を予約しました。');
$('nxStart').addEventListener('click', () => {
  if (!confirm('サーバーを起動します。よろしいですか？')) return;
  run(async () => {
    await api('/api/server/start', {});
    nextWhat = null;
    showTab('dashboard');
  }, '起動を開始しました。接続可能になるまで数分かかります。');
});
$('nxLater').addEventListener('click', () => {
  nextWhat = null;
  refresh();
});

for (const type of ['input', 'change']) $('launchForm').addEventListener(type, updateFlow);
$('launchDiscard').addEventListener('click', () => discardDraft('launch'));
window.addEventListener('beforeunload', (e) => {
  if (dirtyAreas().length) e.preventDefault();
});
document.querySelector('nav').addEventListener('click', updateFlow);

refresh();
setInterval(refresh, 15000);
