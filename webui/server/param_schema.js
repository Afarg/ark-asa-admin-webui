'use strict';

// 編集できるパラメータの定義（設計書 5章）。ここに無いキーは書き込まない。
// min/max は本アプリの安全柵でありゲーム仕様の上限ではない。rec は推奨上限（超えると警告のみ）。
// def が null のキーは「未設定」が既定。

const SS = 'ServerSettings';
const SESSION = 'SessionSettings';
const GAME_MODE = '/Script/ShooterGame.ShooterGameMode';

const list = [];
let file = 'gus';
let section = SS;
let category = '';

const add = (key, type, def, label, desc, opt = {}) => list.push({ key, type, def, label, desc, file, section, category, tier: 1, ...opt });
const num = (key, def, min, max, label, desc, opt) => add(key, 'float', def, label, desc, { min, max, ...opt });
const int = (key, def, min, max, label, desc, opt) => add(key, 'int', def, label, desc, { min, max, ...opt });
const bool = (key, def, label, desc, opt) => add(key, 'bool', def, label, desc, opt);
const T2 = { tier: 2 };

category = '成長・経験値・テイム';
num('XPMultiplier', 1, 0.1, 100, '経験値倍率', '2.0 で経験値の獲得が2倍になる', { rec: 10 });
num('TamingSpeedMultiplier', 1, 0.1, 100, 'テイム速度倍率', '5.0 でテイム時間がおよそ1/5になる', { rec: 20 });

category = '採取・資源・アイテム';
num('HarvestAmountMultiplier', 1, 0.1, 50, '採取量倍率', '3.0 で1回の採取で得る素材が約3倍になる', { rec: 10 });
num('HarvestHealthMultiplier', 1, 0.1, 20, '採取対象の耐久倍率', '上げると木や岩が壊れにくくなり、1本から取れる総量が増える', { rec: 5, ...T2 });
num('ResourcesRespawnPeriodMultiplier', 1, 0.1, 10, '資源の再出現間隔倍率', '値が小さいほど資源の再生が早い');
num('ItemStackSizeMultiplier', 1, 1, 100, 'アイテムスタック数倍率', '10 で1スタックあたりの数が10倍になる');

category = '難易度・昼夜';
num('DifficultyOffset', 1, 0.01, 1, '難易度オフセット', '野生生物のレベル帯と落下物の品質に影響する');
num('OverrideOfficialDifficulty', 0, 0, 10, '公式難易度の上書き', '0 は無効。5.0 で公式鯖相当（野生の最大Lv150とされる）', { zeroOrAtLeast: 1 });
num('DayCycleSpeedScale', 1, 0.05, 10, '昼夜サイクル速度', '0.5 で1日の長さが約2倍になる');
num('DayTimeSpeedScale', 1, 0.05, 10, '昼の進行速度', '下げると昼が長くなる', T2);
num('NightTimeSpeedScale', 1, 0.05, 10, '夜の進行速度', '下げると夜が長くなる', T2);

category = 'プレイヤー';
num('PlayerCharacterFoodDrainMultiplier', 1, 0, 10, '空腹の減少倍率', '0.5 で食料の消費が半分になる');
num('PlayerCharacterWaterDrainMultiplier', 1, 0, 10, '水分の減少倍率', '0.5 で水分の消費が半分になる');
num('PlayerCharacterStaminaDrainMultiplier', 1, 0, 10, 'スタミナ消費倍率', '下げると走れる距離が伸びる', T2);
num('PlayerDamageMultiplier', 1, 0.1, 10, 'プレイヤー与ダメージ倍率', '上げると攻撃が強くなる', T2);
num('PlayerResistanceMultiplier', 1, 0.1, 10, 'プレイヤー被ダメージ倍率', '値が大きいほど受けるダメージが増える（0.5 で半減）', T2);

category = '生物';
num('DinoDamageMultiplier', 1, 0.1, 10, '野生生物の与ダメージ倍率', '上げると野生生物が手強くなる', T2);
num('DinoResistanceMultiplier', 1, 0.1, 10, '野生生物の被ダメージ倍率', '値が大きいほど野生生物が受けるダメージが増える', T2);
num('DinoCountMultiplier', 1, 0.1, 3, '野生生物の出現数倍率', '上げると生物が増え、メモリと CPU の負荷も増える', { rec: 1.5, ...T2 });
num('MaxTamedDinos', 5000, 100, 5000, 'テイム数の全体上限', '下げるとサーバー全体のテイム総数が制限される', T2);
int('MaxPersonalTamedDinos', 0, 0, 500, 'トライブごとのテイム上限', '0 は無制限', T2);
bool('AllowFlyerCarryPvE', false, 'PvE で飛行生物の掴み上げを許可', 'True で PvE でも野生生物を運べる', T2);
bool('AllowFlyingStaminaRecovery', false, '飛行生物上でのスタミナ回復', 'True で騎乗中もプレイヤーのスタミナが回復する', T2);
bool('ClampResourceHarvestDamage', false, 'テイム生物の採取ダメージ制限', 'True で資源の残り耐久に応じて制限する', T2);

category = '建築';
bool('DisableStructureDecayPvE', false, '建造物の自然崩壊を無効化', 'True で放置しても拠点が消えない');
num('PvEStructureDecayPeriodMultiplier', 1, 0.1, 100, '建造物の崩壊期間倍率', '上げると崩壊までの期間が延びる', T2);
num('StructureResistanceMultiplier', 1, 0.1, 10, '建造物の被ダメージ倍率', '値が大きいほど建造物が壊れやすい', T2);
bool('AllowCaveBuildingPvE', false, 'PvE で洞窟内建築を許可', 'True で洞窟内に拠点を作れる', T2);

category = 'ルール・表示';
bool('serverPVE', false, 'PvE モード', 'True で PvP が無効になる');
bool('AllowThirdPersonPlayer', true, '三人称視点を許可', 'False で一人称に固定する');
bool('ServerCrosshair', true, '照準を表示', 'False で照準を表示しない');
bool('ShowMapPlayerLocation', true, '地図に自分の位置を表示', 'False で地図上に現在地が出ない');
bool('ShowFloatingDamageText', false, 'ダメージ数値の表示', 'True でダメージの数値が出る', T2);
bool('ServerHardcore', false, 'ハードコア', 'True で死亡時にキャラクターが Lv1 に戻る', { confirm: true, ...T2 });
bool('DontAlwaysNotifyPlayerJoined', false, '参加通知を出さない', 'True で参加時の通知が出ない', T2);

category = 'サーバー';
num('AutoSavePeriodMinutes', 15, 5, 60, '自動セーブ間隔（分）', '短くすると巻き戻り幅が減るが、セーブ時の停止が増える');
num('KickIdlePlayersPeriod', 3600, 300, 86400, '放置キックまでの秒数', '「起動設定」の放置キックを有効にした場合のみ使われる', T2);
add('ServerPassword', 'password', '', '参加パスワード', '変更すると参加者全員に新しいパスワードを伝える必要がある。英数字と _ - の1〜32文字', T2);
section = SESSION;
add('SessionName', 'string', '', 'サーバー名', 'サーバー一覧に表示する名前。半角英数字と記号の1〜63文字（日本語は未確認のため入力不可）');

file = 'game';
section = GAME_MODE;
category = '繁殖（Game.ini）';
num('MatingIntervalMultiplier', 1, 0.001, 10, '交配の待ち時間倍率', '小さいほど次の交配まで早い');
num('MatingSpeedMultiplier', 1, 0.1, 100, '交配完了速度倍率', '上げると交配が早く終わる', T2);
num('EggHatchSpeedMultiplier', 1, 0.1, 100, '卵の孵化速度倍率', '10 で孵化時間が約1/10になる');
num('LayEggIntervalMultiplier', 1, 0.1, 10, '産卵間隔倍率', '大きいほど産卵の間隔が長い', T2);
num('BabyMatureSpeedMultiplier', 1, 0.1, 100, '幼体の成長速度倍率', '10 で成体までの時間が約1/10になる');
num('BabyCuddleIntervalMultiplier', 1, 0.01, 10, '刷り込み世話の間隔倍率', 'wiki では大きいほど世話の頻度が上がるとされる。実際の挙動は未確認', T2);
num('BabyImprintAmountMultiplier', 1, 0.1, 100, '1回の刷り込み量倍率', '上げると少ない世話回数で刷り込みが100%になる', T2);
num('BabyImprintingStatScaleMultiplier', 1, 0, 10, '刷り込みの能力補正倍率', '0 で刷り込みの能力ボーナスが無効', T2);
num('BabyFoodConsumptionSpeedMultiplier', 1, 0, 10, '幼体の食料消費倍率', '下げると餌やりの手間が減る', T2);

category = '作物・腐敗・消滅（Game.ini）';
num('CropGrowthSpeedMultiplier', 1, 0.1, 100, '作物の成長速度倍率', '上げると菜園の収穫が早い');
num('GlobalSpoilingTimeMultiplier', 1, 0.1, 100, '腐敗時間倍率', '上げると食料が腐りにくい');
num('GlobalItemDecompositionTimeMultiplier', 1, 0.1, 100, '落としたアイテムの消滅時間倍率', '上げるとアイテムが長く残る（負荷の要因になる）', T2);
num('GlobalCorpseDecompositionTimeMultiplier', 1, 0.1, 100, '死体の消滅時間倍率', '上げると死体が長く残る', T2);

category = '成長・品質（Game.ini）';
bool('bUseSingleplayerSettings', false, 'シングルプレイ向け調整', 'True で少人数向けのバランスに自動調整する');
bool('bAllowUnlimitedRespecs', false, '能力の再振り分けを無制限', 'True でマインドワイプの24時間制限がなくなる');
bool('bAllowSpeedLeveling', false, '移動速度のレベル振りを許可', 'True でプレイヤーと地上生物が移動速度に振れる', T2);
bool('bAllowFlyerSpeedLeveling', false, '飛行生物の移動速度振りを許可', 'ASA では bAllowSpeedLeveling も True にする必要がある', T2);
bool('bDisableStructurePlacementCollision', false, '建造物の地形めり込みを許可', 'True で地形にめり込ませて建築できる', T2);
num('PlayerHarvestingDamageMultiplier', 1, 0.1, 20, 'プレイヤー採取ダメージ倍率', '上げると素手や道具で早く採取できる', T2);
num('DinoHarvestingDamageMultiplier', 3.2, 0.1, 50, 'テイム生物の採取ダメージ倍率', '上げると生物での採取が速い', T2);
const XP_NOTE = '行動別の経験値倍率。XPMultiplier との掛け合わせ方は未確認';
num('CraftXPMultiplier', 1, 0, 100, '製作の経験値倍率', XP_NOTE, T2);
num('KillXPMultiplier', 1, 0, 100, '討伐の経験値倍率', XP_NOTE, T2);
num('HarvestXPMultiplier', 1, 0, 100, '採取の経験値倍率', XP_NOTE, T2);
num('GenericXPMultiplier', 1, 0, 100, '時間経過の経験値倍率', XP_NOTE, T2);
num('SpecialXPMultiplier', 1, 0, 100, '特殊イベントの経験値倍率', XP_NOTE, T2);
num('CraftingSkillBonusMultiplier', 1, 0.1, 10, '製作スキル効果倍率', '製作スキル振りの効果が増減する', T2);
num('SupplyCrateLootQualityMultiplier', 1, 1, 5, '補給物資の品質倍率', '上げると良い品質が出やすい', T2);
num('FishingLootQualityMultiplier', 1, 1, 5, '釣りの品質倍率', '上げると良い品質が出やすい', T2);
num('ResourceNoReplenishRadiusPlayers', 1, 0, 10, '資源が再生しない範囲（プレイヤー周辺）', '下げると拠点の近くでも資源が再生しやすい', T2);
int('OverrideMaxExperiencePointsPlayer', null, 1, 2000000000, 'プレイヤー最大経験値の上書き', '誤った値を設定すると最大レベルが変わる', { confirm: true, ...T2 });
int('OverrideMaxExperiencePointsDino', null, 1, 2000000000, '生物の最大経験値の上書き', '誤った値を設定すると最大レベルが変わる', { confirm: true, ...T2 });

module.exports = { list, byKey: new Map(list.map((s) => [s.key, s])) };
