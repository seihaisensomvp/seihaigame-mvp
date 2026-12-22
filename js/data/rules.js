// =============================================================
// rules.js — ゲームバランスの「数値表」
// ロジック（calc.js / engine.js）はこの表を参照するだけ。
// バランス調整はまずこのファイルの数字をいじればよい。
// =============================================================

/** ランク → 数値 */
export const RANK_VALUE = { E: 1, D: 2, C: 3, B: 4, A: 5, EX: 7 };
export const RANK_PLUS = 0.5;   // A+ なら +0.5、A++ なら +1.0
export const RANK_MINUS = -0.3; // A- なら -0.3

/** 存在の階層（格差の土台） */
export const EXISTENCE_TIER = {
  human: { tier: 1, label: '生身の人間' },
  servant: { tier: 3, label: '英霊（霊基）' },
  divineBonus: 0.5, // 神性持ちはさらに上
};

/** 強さ重み（Power Weight）の係数 */
export const POWER = {
  stat: { str: 1.0, end: 1.0, agi: 1.0, mag: 0.7, luk: 0.5, np: 1.5 },
  skillPerRank: 0.3,
  skillCap: 6,
  // 宝具の種別・説明文キーワード → 加点
  npKeywords: [
    { k: '対界', v: 5 }, { k: '対城', v: 3 }, { k: '対軍', v: 2 }, { k: '対陣', v: 2 }, { k: '対人', v: 0.5 },
    { k: '固有結界', v: 2 }, { k: '不死', v: 1.5 }, { k: '蘇生', v: 1.5 }, { k: '必中', v: 1.2 },
    { k: '神殺し', v: 1.5 }, { k: '竜', v: 1.0 }, { k: '鬼', v: 0.6 }, { k: '軍勢', v: 1.0 },
  ],
  // 特性タグ → 加点
  traitBonus: { 神性: 1.5, 魔性: 0.8, 竜種: 2.0, 騎乗: 0.4, 対魔力: 0.6, 気配遮断: 0.4, 狂化: 1.0 },
  classBonus: { セイバー: 1.5, ランサー: 1.0, アーチャー: 0.8, ライダー: 0.8, キャスター: 0.3, アサシン: 0.0, バーサーカー: 1.2, ルーラー: 1.2, アヴェンジャー: 1.0, シールダー: 0.8, フェイカー: 0.5, グラップラー: 1.0, フォーリナー: 1.2, アルターエゴ: 1.0, プリテンダー: 0.6 }, // ルーラー：裁定者（β-1）
  // バランス補正
  balanceTarget: 30, // 'soft' 'normalize' で基準になる値
};

/** 魔力消費重み（Mana Cost Weight）の係数 */
export const MANA = {
  base: 1.0,
  perNpRank: 0.08,
  npKeywords: [
    { k: '対界', v: 0.6 }, { k: '対城', v: 0.4 }, { k: '対軍', v: 0.25 }, { k: '対陣', v: 0.25 }, { k: '固有結界', v: 0.5 },
    { k: '召喚', v: 0.2 }, { k: '常時', v: 0.3 }, { k: '軍勢', v: 0.3 }, { k: '蘇生', v: 0.2 },
  ],
  classMod: { バーサーカー: 0.4, キャスター: -0.1, アーチャー: -0.05, アサシン: -0.1, セイバー: 0.05 },
  traitMod: { 狂化: 0.2, 燃費悪: 0.3, 燃費良: -0.2, 神性: 0.1, '狂化（偽装）': -0.6 }, // 偽装した狂化：主の魔力を吸い上げない（クラスと「狂化」スキルの分を打ち消す）
  soloActionPerRank: -0.05, // スキル「単独行動」
  magStatMod: -0.03, // 魔力ステータスが高いほど燃費が良い（3基準）
  min: 0.5,
  max: 2.5,
  // 行動ごとの魔力消費（×消費重み）
  upkeepPerPhase: 2,
  attack: 2,
  npBase: 8,
  npPerRank: 2,
};

/** 戦闘・人間関連 */
export const COMBAT = {
  roundsPerBattle: 3,
  hpBase: 50, hpPerEnd: 10,
  dmgVariance: [0.8, 1.2],
  pwRatioExp: 0.5,          // 強さ重みの比をどれくらいダメージに反映するか
  npDmgPerRank: 7,
  npUseChanceBase: 0.25,
  retreatHpRatio: 0.3,
  manaShortAtkMul: 0.7,      // 魔力不足時の攻撃倍率
  manaShortSelfDrain: 3,     // 魔力不足時、霊基が削れる量
  dryHpDrainPerPhase: 6,     // マスター喪失・枯渇時の消滅進行
  masterInterveneBase: 0.2,
  servantTargetsMasterBase: 0.05,
  // 人間 → 英霊 の格差補正
  gap: {
    base: 0.08,             // 生身の人間の攻撃は、英霊に対してほぼ通らない
    perMagic: 0.025,        // 魔術練度（相手の対魔力で減衰）
    perAmbush: 0.04,        // 奇襲が成立したとき
    perTerrain: 0.03,       // 環境利用（地の利が噛み合ったとき）
    perScheme: 0.015,       // 策謀（罠・下準備）
    fatigue: 0.45,          // 英霊の消耗（HP減少率に掛かる）
    manaShort: 0.15,        // 英霊が魔力不足のとき
    perSupport: 0.06,       // 後衛の英霊による強化（支援ランク1あたり）
    min: 0.05, max: 1.0,
  },
  // 英霊 → 人間（マスター）への攻撃。生き延びる確率
  humanSurvive: { base: 0.25, perBody: 0.04, perScheme: 0.03, perTerrain: 0.02, perMagic: 0.02 },
  // 令呪の強化（128節・2026-12-05 作者の決定。以前は攻撃×1.5）：3ラウンド・全パラメーター1段階（2段階まで重ねがけ）・宝具とスキル×1.2・霊基+25
  seal: { boostHeal: 25, rounds: 3, maxLv: 2, npMul: 1.2, skillMul: 1.2, perLv: { atk: 2.2, def: 1.3, spd: 1, luck: 1 } },
};

/** 昼夜の基礎値 */
export const PHASE = {
  day: { label: '昼', encounter: 0.2, combatMul: 0.85, regenMul: 1.2 },
  night: { label: '夜', encounter: 0.65, combatMul: 1.0, regenMul: 1.0 },
};

/** 霊地の格 */
export const LEYLINE = {
  通常: { grade: 0, regen: 0, encounter: 0, casterMul: 1.0 },
  小霊地: { grade: 1, regen: 2, encounter: 0.04, casterMul: 1.03 },
  中霊地: { grade: 2, regen: 4, encounter: 0.08, casterMul: 1.06 },
  大霊地: { grade: 3, regen: 7, encounter: 0.14, casterMul: 1.1 },
};
export const LEYLINE_ORDER = ['通常', '小霊地', '中霊地', '大霊地'];

/**
 * ロケーションタグのルール補正
 * encounter: 遭遇率の加減 / ambush: 奇襲成立の加減 / classMul: クラス別の戦闘倍率
 * regen: 魔力回復の加減 / dayHide: 昼の神秘秘匿（昼の戦闘をさらに抑える）
 * terrainOf: マスターの「得意地形」と一致すると環境利用が効く
 */
export const LOCATION_TAG_RULES = {
  市街地: { encounter: { day: -0.1, night: 0.05 }, ambush: 0, classMul: {}, regen: 0, dayHide: 0.5 },
  廃墟: { encounter: { day: 0.05, night: 0.05 }, ambush: 0.15, classMul: { アサシン: 1.1, アーチャー: 0.95 }, regen: 0 },
  地下: { encounter: { day: 0.05, night: 0.0 }, ambush: 0.2, classMul: { アーチャー: 0.85, ライダー: 0.85, キャスター: 1.05 }, regen: 1 },
  森: { encounter: { day: 0, night: 0 }, ambush: 0.1, classMul: { キャスター: 1.05, アーチャー: 1.05 }, regen: 2 },
  神社: { encounter: { day: -0.05, night: 0 }, ambush: 0, classMul: { キャスター: 1.1 }, regen: 2 },
  港湾: { encounter: { day: 0, night: 0.05 }, ambush: 0.05, classMul: { ライダー: 1.15 }, regen: 0 },
  水辺: { encounter: { day: 0, night: 0 }, ambush: 0, classMul: { ライダー: 1.1, キャスター: 1.03 }, regen: 1 },
  開けた場所: { encounter: { day: 0.05, night: 0.1 }, ambush: -0.2, classMul: { アーチャー: 1.15, ライダー: 1.1, アサシン: 0.85 }, regen: 0 },
  路地: { encounter: { day: 0, night: 0.05 }, ambush: 0.25, classMul: { アサシン: 1.2, ライダー: 0.8, バーサーカー: 0.95 }, regen: 0 },
  高所: { encounter: { day: 0, night: 0 }, ambush: 0.05, classMul: { アーチャー: 1.2 }, regen: 0 },
  霊園: { encounter: { day: -0.05, night: 0.05 }, ambush: 0.05, classMul: { キャスター: 1.05, バーサーカー: 1.05 }, regen: 1 },
  学園: { encounter: { day: -0.1, night: 0.05 }, ambush: 0.1, classMul: {}, regen: 0, dayHide: 0.6 },
};

/** 行動方針 */
export const POLICIES = {
  攻勢: { label: '攻勢（敵を探して叩く）', encounter: 0.2, move: 'hunt', regenMul: 0.9 },
  偵察: { label: '偵察（痕跡を調べ、敵の気配を探る・深入りしない）', encounter: -0.05, move: 'scout', regenMul: 1.0, retreatBonus: 0.15, intel: 'scout' },
  防衛: { label: '防衛（拠点で迎え撃つ）', encounter: -0.1, move: 'home', regenMul: 1.3, defMul: 1.15 },
  霊地確保: { label: '霊地確保（霊脈を押さえる）', encounter: 0.05, move: 'leyline', regenMul: 1.0 },
  温存: { label: '温存（魔力を蓄え身を潜める）', encounter: -0.2, move: 'stay', regenMul: 1.6, noNP: true },
  暗躍: { label: '暗躍（マスター自ら策を巡らす）', encounter: 0.0, move: 'explore', regenMul: 1.0, masterAct: 0.25, ambush: 0.15 },
  // ---- 真名推理のための方針（戦闘を避けつつ情報を集める） ----
  使い魔偵察: { label: '使い魔偵察（使い魔・人手で噂と居場所を集める）', encounter: -0.15, move: 'stay', regenMul: 0.9, intel: 'rumor', manaCost: 3, noNP: true },
  交渉: { label: '交渉（他陣営と接触し、話し合いを試みる）', encounter: -0.1, move: 'meet', regenMul: 1.0, talk: 0.35, retreatBonus: 0.1 },
};
/** 情報収集系の方針（昼に選ばれやすい） */
export const INTEL_POLICIES = ['偵察', '使い魔偵察']; // 痕跡調査・気配探りは偵察に統合

/** マスターの性格 → NPCの方針の選びやすさ */
export const PERSONALITY_POLICY_WEIGHTS = {
  好戦: { 攻勢: 5, 偵察: 1.75, 防衛: 1, 霊地確保: 2, 温存: 0.5, 暗躍: 1, 使い魔偵察: 0.5, 交渉: 0.3 },
  慎重: { 攻勢: 1, 偵察: 4.5, 防衛: 3, 霊地確保: 2, 温存: 2, 暗躍: 1, 使い魔偵察: 2, 交渉: 1 },
  狡猾: { 攻勢: 1.5, 偵察: 4.0, 防衛: 1, 霊地確保: 2, 温存: 1, 暗躍: 4, 使い魔偵察: 2, 交渉: 2 },
  研究者: { 攻勢: 1, 偵察: 4.0, 防衛: 2, 霊地確保: 4, 温存: 2, 暗躍: 1, 使い魔偵察: 3, 交渉: 1.5 },
  標準: { 攻勢: 2, 偵察: 3.0, 防衛: 2, 霊地確保: 2, 温存: 1, 暗躍: 1, 使い魔偵察: 1, 交渉: 1 },
};

/**
 * NPC陣営の方針の重み付け（P3-4・core/policyBias.js）
 * 性格の表（上の PERSONALITY_POLICY_WEIGHTS）に、マスターの役職・思考回路・練度、英霊のクラス・強さ、魔力の残りの
 * 掛け算を重ねる。主人公の陣営には使わない。1つの方針への掛け算の合計は [min, max] に抑える。
 */
export const POLICY_BIAS = {
  min: 0.35, max: 3,
  byRole: {
    名門の当主: { 霊地確保: 1.4, 防衛: 1.2, 暗躍: 1.15 },
    土地の管理者: { 霊地確保: 1.5, 防衛: 1.3, 攻勢: 0.9 },
    魔術協会の研究者: { 偵察: 1.15, 使い魔偵察: 1.3, 攻勢: 0.85 },
    傭兵: { 暗躍: 1.6, 攻勢: 1.2, 交渉: 0.7, 温存: 0.8 },
    情報屋: { 使い魔偵察: 1.5, 交渉: 1.3, 偵察: 1.15, 攻勢: 0.8 },
    修験者: { 霊地確保: 1.3, 温存: 1.2 },
    学生: { 防衛: 1.2, 温存: 1.2, 攻勢: 0.8, 暗躍: 0.7 },
    呪術師: { 暗躍: 1.5, 使い魔偵察: 1.2, 交渉: 0.8 },
  },
  // 思考回路（性格から決まる既定のものと違う時だけ。同じなら性格の表で足りている）
  byThinking: {
    好戦的: { 攻勢: 1.3, 交渉: 0.6 }, 打算的: { 暗躍: 1.2, 交渉: 1.2 }, 慎重: { 偵察: 1.15, 攻勢: 0.85 },
    孤高: { 交渉: 0.3, 暗躍: 1.1 }, 博愛: { 交渉: 1.4, 攻勢: 0.8 }, 義理堅い: {},
  },
  byClass: {
    セイバー: { 攻勢: 1.2, 暗躍: 0.85 },
    アーチャー: { 偵察: 1.2, 霊地確保: 1.1 },
    ランサー: { 攻勢: 1.15, 偵察: 1.15 },
    ライダー: { 攻勢: 1.15, 偵察: 1.2, 防衛: 0.85 },
    キャスター: { 防衛: 1.3, 霊地確保: 1.3, 攻勢: 0.75 },
    アサシン: { 暗躍: 1.3, 偵察: 1.2, 攻勢: 0.8 },
    バーサーカー: { 攻勢: 1.4, 交渉: 0.3, 偵察: 0.8, 使い魔偵察: 0.7 },
    ルーラー: { 防衛: 1.2, 偵察: 1.15, 交渉: 1.1, 暗躍: 0.7 }, // 裁定者：様子見・防衛を選びやすい
  },
  // マスターの練度（この値以上の項目のうち、いちばん高いもの1つだけ）
  profHigh: 4,
  byProf: {
    scheme: { 暗躍: 1.3, 交渉: 1.15 },
    magic: { 霊地確保: 1.2, 使い魔偵察: 1.15 },
    observe: { 偵察: 1.2 },
    body: { 攻勢: 1.1 },
    ambush: { 暗躍: 1.2 },
  },
  profLow: 2,  // 練度の平均がこれ以下：経験の浅いマスターは慎重になる
  lowProf: { 温存: 1.3, 防衛: 1.2, 攻勢: 0.8 },
  // 英霊の強さ（生き残っている英霊の強さ重みの平均との比）
  strongAt: 1.15, strong: { 攻勢: 1.3, 温存: 0.8 },
  weakAt: 0.85, weak: { 攻勢: 0.75, 暗躍: 1.2, 交渉: 1.25, 偵察: 1.1 },
  // 魔力の残り（3割未満は engine の decidePolicy がすでに温存×4）
  manaLowAt: 0.55, manaLow: { 温存: 1.5, 霊地確保: 1.3, 攻勢: 0.8 },
};

/** 出典タグの「宿敵」になりやすい組み合わせ（因縁未設定時のフォールバック） */
export const ANTAGONIST_TAG_PAIRS = [
  ['鬼退治', '鬼'], ['征服者', '反逆者'], ['神殺し', '神性'], ['武人', '盗賊'],
  ['朝廷', '反逆者'], ['海賊', '海軍'], ['怪物殺し', '怪物'],
];

/**
 * 真名看破（推理）
 * 判明度(%) = (手がかり点 + 因縁の補正 + マスターの洞察) ÷ 推理難度 × 100
 * 100%（＝推理難度を上回る）で真名看破。
 */
export const INTEL = {
  // 1回あたりの基礎点（サーヴァントごとの「推理重み」が掛かる）
  base: { contact: 3, battle: 5, np: 12, trace: 5, rumor: 3.5, sense: 3, declare: 35, exchange: 6 },
  typeLabel: { contact: '接触', battle: '交戦', np: '宝具の片鱗', trace: '痕跡', rumor: '噂', sense: '気配', declare: '名乗り', exchange: '情報交換' },
  // 手がかりログの見出し（どうやって得た手がかりか）
  sourceLabel: { contact: 'すれ違いざまに見えたもの', battle: '刃を交えて分かったこと', np: '宝具の輝きの中に見えたもの', trace: '痕跡が語ること', rumor: '噂の断片', sense: '気配の質', declare: '名乗りの響き', exchange: '他陣営から得た情報' },
  clueChance: 0.55,          // 点が入ったとき手がかりの文章が見つかる確率
  // 決め手：終盤の手がかり・宝具の目撃・名乗りのどれかが無いと、点が足りても看破できない（95%で止まる）
  needDecisive: true, stuckPct: 95,
  // 誤った仮説：判明度 中 に入った時、誤認候補があれば確率で迷走（その間の上昇率が下がる）
  hypothesisChance: 0.55, hypothesisMul: 0.65, hypothesisClearBonus: 3,
  stageThresholds: { mid: 40, high: 80 },
  // 因縁による上昇率（掛け算）と、接触後に足される固定点
  bondMul: { 因縁設定: 1.35, 義兄弟: 1.3, 宿敵: 1.3, 師弟: 1.35, 同郷: 1.2, 敬意: 1.15, 因縁: 1.2, 初対面: 1.0 },
  bondFlat: { 因縁設定: 15, 義兄弟: 12, 宿敵: 10, 師弟: 12, 同郷: 8, 敬意: 6, 因縁: 10, 初対面: 0 },
  // マスターの洞察（観察・策謀・魔術） → 上昇率と固定点
  insightMul: { observe: 0.05, scheme: 0.03, magic: 0.02 },
  insightFlat: { observe: 1.5, magic: 0.5 },
  variance: [0.8, 1.2],
  defaultDifficulty: 70,
  defaultWeights: { contact: 1, battle: 1, np: 1, trace: 1, rumor: 1, sense: 1, declare: 1, exchange: 1 },
  defaultRevealBonus: { npGuard: 25, counter: 10, weakTag: 15 }, // ％
  // 戦場の痕跡：何フェイズ残るか、霊地の格・地形でどれだけ読み取りやすいか
  trace: { life: 7, leylineMul: 0.15, tagMul: { 廃墟: 1.2, 地下: 1.25, 森: 1.1, 神社: 1.15, 霊園: 1.15, 市街地: 0.85, 学園: 0.9, 港湾: 1.0, 水辺: 0.9, 開けた場所: 0.9, 路地: 1.0, 高所: 1.0 }, passMul: 0.5 },
  // 名乗りをあげる確率 [相手に正体が割れていない時, 割れていると知っている時]
  declareChance: { 積極: [0.45, 0.8], 通常: [0.03, 0.35], 秘匿: [0, 0.15] },
  declareMorale: 1.05,
};

/** 同行者（NPC）の既定値 */
export const COMPANION_DEFAULT = {
  intelMul: 1.3,     // メリット：推理の進みが速い
  watch: 0.1,        // メリット：奇襲を受けにくい（敵の奇襲スコアを下げる）
  visibility: 0.05,  // デメリット：人の気配で目立つ（遭遇率アップ）
  risk: 0.12,        // デメリット：戦闘中、敵の攻撃が同行者に向く確率
  coverChance: 0.6,  // 英霊が同行者を庇える確率（庇うと被ダメージ増）
  coverDmgMul: 1.25,
  injuryPhases: 6,   // 負傷すると何フェイズ離脱するか
};

/** 自動再生の速さ。read 系は「文字数に応じた待ち時間」＝ 基本 + 1文字あたり */
export const PLAYBACK_SPEEDS = {
  ゆっくり読む: { base: 1400, perChar: 140 },
  読書ペース: { base: 900, perChar: 95 },
  '固定3秒': { fixed: 3000 },
  '固定1.5秒': { fixed: 1500 },
  速め: { fixed: 600 },
};

/**
 * 関係値（好感度）
 *  - 主従の絆：マスター ↔ 自分のサーヴァント（-100〜100）
 *  - 陣営の友好度：陣営 ↔ 陣営（-100〜100）
 */
export const BOND = {
  tiers: [
    { key: '破綻', min: -101 }, { key: '反目', min: -50 }, { key: '冷淡', min: -20 },
    { key: '協調', min: 10 }, { key: '信頼', min: 40 }, { key: '絆', min: 70 },
  ],
  // 段階ごとの効果
  effect: {
    破綻: { atkMul: 0.9, disobey: 0.4 }, 反目: { atkMul: 0.95, disobey: 0.2 }, 冷淡: { atkMul: 1, disobey: 0.05 },
    協調: { atkMul: 1, disobey: 0 }, 信頼: { atkMul: 1.04, disobey: 0, sealHeal: 5 }, 絆: { atkMul: 1.08, disobey: 0, sealHeal: 12 },
  },
  base: 8,
  // 方針の好き嫌いによる変化（1フェイズごと）
  policyLike: 0.5, policyDislike: -3, // 2026-12-12 S1：時間で上がる分を小さく（1→0.5。S1_DRAFT 第7節）
  // 出来事による変化
  event: {
    battleTogether: 2, enemyDefeated: 5, guardedMaster: 4, sealBoost: 2, sealBoostProud: -1, // 2026-12-12 S1：出来事の分を大きく（共に戦う1→2・討つ4→5・守る3→4）
    sealRetreatProud: -4, sealRetreat: 1, manaShort: -2, companionCovered: 1,
  },
  dailyChance: { day: 0.55, night: 0.3 },
  // 日常会話での変化：段階ごとの傾き＋相性÷compatDiv
  dailyDelta: { low: -1.5, mid: 0.5, high: 0.75 }, compatDiv: 5, wishDelta: { conflict: -8, synergy: 5, neutral: 1 }, // 2026-12-12 S1：日常会話の上がり方を半分に（mid 1→0.5・high 1.5→0.75）
  dailyNpcChance: 0.35, // NPC陣営の日常会話（ネタバレ表示で見える）
};

/** 属性（アライメント）の相性：軸の差が大きいほど減点 */
export const ALIGN = {
  law: { 秩序: 1, 中立: 0, 混沌: -1 },
  good: { 善: 1, 中庸: 0, 中立: 0, 悪: -1, 狂: -1, 夏: 0 },
  best: 8, perLawGap: 6, perGoodGap: 8,
};

/** 願いタグの相性 */
export const WISH = {
  same: 10,
  synergy: { bonus: 6, pairs: [['再戦', '名誉'], ['探究', '根源'], ['救済', '平和'], ['贖罪', '救済'], ['家名', '名誉'], ['自由', '生存'], ['富', '家名'], ['受肉', '自由'], ['再戦', '復讐']] },
  // 「聖杯破壊」は、聖杯を使いたい願いのほとんどと衝突する（両立するのは下の願いだけ）
  grailBreakOk: ['聖杯破壊', '平和', '救済', '贖罪', '自由', '願いなし'],
  conflict: { penalty: -12, pairs: [['受肉', '聖杯破壊'], ['復讐', '平和'], ['富', '救済'], ['根源', '救済'], ['支配', '自由'], ['支配', '平和'], ['聖杯破壊', '根源'], ['聖杯破壊', '家名']] },
};

/** マスターの性格 × サーヴァントの口調タグ の相性 */
export const TEMPER = {
  好戦: { 武骨: 5, 狂気: 3, 尊大: 2, 丁寧: 0, 軽薄: -2 },
  慎重: { 武骨: 2, 狂気: -5, 尊大: -3, 丁寧: 4, 軽薄: -4 },
  狡猾: { 武骨: -5, 狂気: 0, 尊大: -2, 丁寧: 1, 軽薄: 4 },
  研究者: { 武骨: 0, 狂気: -2, 尊大: -3, 丁寧: 3, 軽薄: 0 },
  標準: { 武骨: 1, 狂気: -1, 尊大: -1, 丁寧: 1, 軽薄: 0 },
};

/** サーヴァントの方針の好き嫌い（クラス・口調・属性から） */
export const POLICY_TASTE = {
  class: {
    セイバー: { like: ['攻勢'], dislike: ['暗躍'] }, ランサー: { like: ['攻勢'], dislike: ['温存'] },
    アーチャー: { like: ['偵察', '気配探り'], dislike: [] }, ライダー: { like: ['攻勢', '偵察'], dislike: ['防衛'] },
    キャスター: { like: ['防衛', '霊地確保', '使い魔偵察'], dislike: ['攻勢'] }, アサシン: { like: ['暗躍', '気配探り'], dislike: ['交渉'] },
    バーサーカー: { like: ['攻勢'], dislike: ['温存', '交渉', '使い魔偵察'] },
    ルーラー: { like: ['防衛', '交渉'], dislike: ['暗躍'] },
  },
  tone: { 武骨: { dislike: ['暗躍'] }, 尊大: { dislike: ['温存', '防衛'] }, 軽薄: { like: ['交渉', '暗躍'] }, 丁寧: { like: ['交渉'] } },
  align: { 秩序: { dislike: ['暗躍'] }, 混沌: { like: ['暗躍'] }, 善: { like: ['交渉'] }, 悪: { dislike: ['交渉'] } },
};

/** 陣営どうしの友好度と交流 */
export const FACTION_REL = {
  tiers: [
    { key: '敵視', min: -101 }, { key: '警戒', min: -20 }, { key: '友好', min: 8 }, { key: '親交', min: 22 }, { key: '盟約', min: 40 },
  ],
  relationInit: { 義兄弟: 30, 宿敵: -25, 敵対: -15, 因縁: -5, 敬意: 12, 同郷: 6, 師弟: 10, 初対面: 0 },
  personality: { 好戦: -6, 慎重: 0, 狡猾: 2, 研究者: 3, 標準: 0 },
  talkBase: 0.05, talkPerRel: 1 / 200, talkDay: 0.1,
  talkPersonality: { 好戦: -0.1, 慎重: 0, 狡猾: 0.05, 研究者: 0.05, 標準: 0 },
  delta: { battle: -10, tension: 2, parley: 5, exchange: 8, disclose: 5, truce: 3, truceTalk: 2, betrayal: -40, avoid: 2 },
  truceTurns: 3,
  betrayChance: 0.3,
};

/**
 * 思考回路（マスターの外交の考え方）
 * ally: 同盟の好み / peace: 休戦の好み / coop: 強敵への一時共闘の好み / betray: 裏切りやすさ（0〜1）/ keep: 約束を守る強さ
 * 未設定なら性格から決まる（personalityDefault）
 */
export const THINKING = {
  types: {
    義理堅い: { ally: 1, peace: 0.5, coop: 0.5, betray: 0, label: '一度結んだ約束は守る' },
    打算的: { ally: 0.5, peace: 0, coop: 1, betray: 0.8, label: '得になるなら手を組み、得でなくなれば切る' },
    好戦的: { ally: -1, peace: -1, coop: 0.6, betray: 0.4, label: '馴れ合いは嫌うが、強敵を倒すためなら一時的に組む' },
    慎重: { ally: 0.5, peace: 1, coop: 0.3, betray: 0.15, label: '無用な戦いは避けたい' },
    孤高: { ally: -2, peace: 0, coop: -1, betray: 0, label: '誰とも組まない' },
    博愛: { ally: 1, peace: 1.5, coop: 0.2, betray: 0, label: 'できるなら誰も死なせたくない' },
  },
  personalityDefault: { 好戦: '好戦的', 慎重: '慎重', 狡猾: '打算的', 研究者: '慎重', 標準: '義理堅い' },
};

/** 協定（休戦・同盟・一時共闘） */
export const PACT = {
  proposeChance: 0.18,       // 条件を満たした時、1フェイズに申し出る確率
  proposeTalkMul: 1.8,       // 方針「交渉」中は申し出やすい
  threshold: { 同盟: 30, 休戦: 28, 共闘: 30 }, // 申し出に必要な評価値
  maxPacts: 1,               // 1陣営が同時に結べる協定の数
  cooldownPhases: 12,         // 協定が切れた（拒否された）相手とは、しばらく交渉しない
  lateGamePeacePenalty: 25,  // 残り3騎以下では休戦しにくい
  acceptMargin: 10,          // 受ける側は（閾値−この値）以上なら受諾
  turns: { 同盟: 6, 休戦: 3, 共闘: 3 },
  thinkingWeight: 10,        // 思考回路の値 ×これ が評価値に乗る
  lowHpPeace: 15,            // 霊基が減っていると休戦したくなる
  lateGameAllyPenalty: 30,   // 残り3騎以下では同盟しにくい
  threatRatio: 1.25,         // 共闘：第三陣営の脅威度が自分たちの何倍以上か
  coopTargetMul: 1.1,        // 共闘の標的への攻撃補正
  assistChance: { same: 0.9, adjacent: 0.35 }, // 援軍に来る確率（同じエリア／隣）
  assistDmgMul: 0.6,
  allyDailyFrel: 2,          // 同盟中、毎フェイズ友好度が上がる
  betrayBase: 0.12,          // 裏切り判定（思考回路の betray を掛ける）
  betrayLateMul: 2,          // 残り3騎以下ではさらに裏切りやすい
  betrayAmbush: true,        // 裏切った側は次の戦闘で必ず奇襲
  needContact: true,         // 互いに接触したことのある陣営としか交渉できない
  rivalServantPenalty: 20,   // 自分の英霊の宿敵と組むのは嫌がられる（英霊の絆も下がる）
};

/** 陣営の友好度による戦闘補正 */
export const FREL_COMBAT = {
  dmgMul: { 敵視: 1.05, 警戒: 1.0, 友好: 0.95, 親交: 0.9, 盟約: 0.85 },   // 手加減／敵意
  retreatBonus: { 敵視: -0.05, 警戒: 0, 友好: 0.1, 親交: 0.15, 盟約: 0.2 },
};

/** 所属（マスター・同行者・英霊の生前）タグの相性 */
export const AFFILIATION = {
  same: 8,
  rivalPenalty: -10,
  rivals: [['魔術協会', '聖堂教会'], ['魔術協会', '傭兵'], ['名門魔術家', '傭兵'], ['朝廷', '鬼'], ['朝廷', '盗賊'], ['明朝', '倭寇']],
  allies: [['魔術協会', '名門魔術家'], ['修験道', '神道'], ['修験道', '名門魔術家']],
  allyBonus: 5,
};

/** 好き嫌い・趣味の判明による好感度の変化 */
export const PREF = {
  discoverChance: { low: 0.15, mid: 0.4, high: 0.6 }, // 会話で好みが判明する確率（絆の段階）
  likeHit: 4,          // 好物を用意できた（判明済み）
  likeFound: 2,        // 好物が判明した
  dislikeHit: -4,      // 知らずに嫌いなものを出してしまった
  dislikeKnownAvoid: 1,// 嫌いなものを避けてくれた
  hobbyShare: 3,       // 判明済みの趣味に付き合う
  affilMatch: 5,       // 所属が噛み合った
  affilRival: -5,
  knownDislikePolicy: -1, // 嫌いと知っていながら嫌う方針を選んだ
};

/**
 * 乱戦（混戦）
 * 戦闘が起きると、そのエリアに「騒乱度」が溜まり、近くの陣営が引き寄せられる。
 * 同じエリアの第三陣営は乱入するかを判断し、隣のエリアからは途中参戦することもある。
 */
export const MELEE = {
  // 乱入する確率（同じエリアに居合わせた第三陣営）
  joinBase: 0.3,
  joinPersonality: { 好戦: 0.3, 狡猾: 0.2, 慎重: -0.25, 研究者: -0.1, 標準: 0 },
  joinPolicy: { 攻勢: 0.25, 暗躍: 0.15, 気配探り: 0.05, 偵察: 0, 霊地確保: 0, 痕跡調査: -0.1, 防衛: -0.1, 交渉: -0.2, 温存: -0.3, 使い魔偵察: -0.3 },
  joinLowHp: -0.3,            // 霊基が4割未満なら乱入を控える
  joinRival: 0.2,             // 交戦中の英霊に宿敵がいる
  // 隣のエリアから途中参戦（2ラウンド目から）
  arriveChance: { 攻勢: 0.3, 気配探り: 0.25, 暗躍: 0.2, 偵察: 0.1 },
  rounds: 3,
  // 狙う相手の選び方（重み）
  target: { base: 1, lowHp: 2.5, threat: 1, rival: 2, hostilityPer: 0.03, stick: 1 },
  switchSpeechChance: 0.35,
  // 即席共闘：自分たちより強い相手がいる時、その場限りで組む
  gangUpChance: 0.5, gangUpMinRel: -20,
  // 主人公が選ぶ一時共闘（作者 OK 12-20）：候補は仲の良い順に2つまで。受ける確率＝基本＋仲の良さ×係数（同盟・休戦の相手は必ず受ける）
  pickMax: 2, pickBase: 0.55, pickPerRel: 0.01, pickMin: 0.1, pickMaxP: 0.95, pickRelAfter: 4,
  frelHit: -6,                // 乱戦で殴り合った陣営どうしの友好度
  frelGangUp: 4,              // 即席共闘した陣営どうし
  // 騒乱度（エリアの値）：戦闘・宝具・乱戦で上がり、フェイズごとに下がる
  disturbance: { battle: 2, np: 1, melee: 1, max: 5, decay: 1, radius: 2 },
  // 騒乱に引き寄せられる確率（方針別）×騒乱度/3 ×性格
  attract: { 攻勢: 0.6, 気配探り: 0.5, 暗躍: 0.4, 痕跡調査: 0.4, 偵察: 0.3, 霊地確保: 0.1 },
  attractPersonality: { 好戦: 1.3, 狡猾: 1.2, 慎重: 0.4, 研究者: 0.8, 標準: 1 },
  // 見物人：戦闘の近くにいる陣営は手がかりを得る
  watchRadius: 1, watchAmount: 0.6,
  familiarRadius: 2, familiarAmount: 0.9, // 使い魔偵察中なら2マス先まで
  recentRumorMul: 1.5,       // 直前に戦った英霊の噂は集めやすい
};

/**
 * 年齢（人間キャラ）
 * 年齢層ごとに練度へ補正（mods）し、英霊の口調との相性（temper）や会話の台詞が変わる。
 */
export const AGE = {
  brackets: [{ key: '少年少女', max: 17 }, { key: '若者', max: 29 }, { key: '壮年', max: 49 }, { key: '老練', max: 999 }],
  mods: {
    少年少女: { body: -0.5, observe: 0.5, magic: -0.5 },   // 体は未熟だが、目はよく見えている
    若者: { body: 0.5 },
    壮年: { scheme: 0.5 },
    老練: { magic: 0.5, observe: 0.5, body: -1 },          // 経験は積んだが、体は衰えた
  },
  // 英霊の口調タグとの相性（主従の絆の初期値に加算）
  temper: {
    少年少女: { 武骨: 3, 丁寧: 3, 尊大: -2, 狂気: -2, 軽薄: 1 },
    若者: {},
    壮年: { 軽薄: -1 },
    老練: { 丁寧: 2, 武骨: 2, 軽薄: -2 },
  },
};
export function ageGroupOf(age) {
  if (!age && age !== 0) return null;
  return AGE.brackets.find((b) => age <= b.max).key;
}

/** 霊格（サーヴァントの存在の格。騒乱の起こしやすさに効く） */
export const SPIRIT = {
  perPower: 1 / 30, perNpRank: 0.04, divine: 0.3, demonic: 0.1, dragon: 0.3,
  presenceMin: 1.3,        // この霊格以上の英霊は、居るだけで騒乱がじわりと溜まる
  presenceGain: 0.5,       // (霊格−1.2)×これ×騒乱感度
  holdPer: 0.15,           // 居座る英霊の霊格の合計×これ だけ騒乱が静まりにくい（最大0.6）
};

/** 騒乱度の計算（戦闘ごとの上昇 = 基礎×騒乱感度×参加英霊の平均霊格 ＋ 宝具×感度 ＋ 乱戦） */
export const DISTURB = { battle: 1.5, np: 0.8, melee: 1, max: 5, decay: 0.6, radius: 2 };

/**
 * 召喚形式
 * knowName: 召喚直後にマスターが真名を知っているか / bond: 絆の初期値の補正（rand は±の揺らぎ）
 * reveal: 真名を明かしてくれる絆のしきい値（英霊の名乗り傾向ごと）/ rumor: 他陣営に漏れる手がかり量
 */
export const SUMMON = {
  types: {
    触媒召喚: { knowName: true, bond: 0, rand: 0, rumor: 0.6, label: '聖遺物を触媒に、狙った英霊を呼んだ' },
    縁召喚: { knowName: false, bond: 8, rand: 0, reveal: { 積極: -100, 通常: 10, 秘匿: 40 }, label: '触媒を使わず、マスター自身との縁で英霊を呼んだ' },
    偶発召喚: { knowName: false, bond: 0, rand: 8, reveal: { 積極: 10, 通常: 25, 秘匿: 55 }, label: '事故のような形で、意図せず英霊を呼んでしまった' },
    聖杯の選定: { knowName: true, bond: 0, rand: 4, label: '聖杯に選ばれたマスターに、聖杯が裁定者を与えた（令呪のない、依代としての契約）' }, // ルーラー（作者の決定 2026-12-02）
    再契約: { knowName: false, bond: -2, rand: 4, reveal: { 積極: -100, 通常: 20, 秘匿: 45 }, label: 'マスターを失った英霊と、英霊を失ったマスターが結んだ契約' },
  },
  // 自動で決める時の重み
  autoWeights: { 名門魔術家: { 触媒召喚: 7, 縁召喚: 3 }, 研究者: { 触媒召喚: 6, 縁召喚: 4 }, default: { 触媒召喚: 4, 縁召喚: 6 } },
  npRevealChance: 0.5,      // 宝具の真名解放を目の当たりにすると、マスターが真名に気づく確率
  unknownNpMul: 0.5,        // 真名を知らないと、宝具を使う判断が遅れる（宝具使用率×）
  revealBond: 3,            // 真名を明かされた時の絆の上昇
};

/** 出自（巻き込まれマスター・脱落マスター・はぐれサーヴァント） */
export const ORIGIN = {
  巻き込まれ: {
    policyMul: { 攻勢: 0.3, 暗躍: 0.3, 防衛: 1.6, 交渉: 1.6, 温存: 1.4, 偵察: 1.2 }, // 戦いに慣れていない
    insightMul: 0.85,      // 聖杯戦争の常識を知らない
    bondTemper: 3,         // 英霊が「守ってやらねば」と思う
  },
  // 再契約：はぐれサーヴァント ⇔ サーヴァントを失ったマスター
  recontract: { same: 0.6, adjacent: 0.25, compatDiv: 60, desperate: 0.15, involvedPenalty: 0.1, needSeals: 1 },
  retirePhases: 16,         // 再契約できないまま、このフェイズ数が過ぎると教会に保護を求める
  strayMoveChance: 0.8,    // はぐれは、近くのマスターを探して動く
  loneMoveChance: 0.6,
};

/**
 * 監督役（聖杯戦争の運営を担うNPC）
 * pattern: 中立（公正）/ 裏マスター（はぐれと密かに契約し、隠れて参戦）/ 聖杯狙い（討伐令を操作し、令呪を回収し、機を見て参戦）
 */
export const OVERSEER = {
  patternWeights: { 中立: 5, 裏マスター: 2.5, 聖杯狙い: 2.5 },
  activeChance: 0.85,       // 裏の顔を持つ監督役が、今回の聖杯戦争で実際に暗躍する確率（裏の顔とは別の判定。2026-12-12 作者）。人柄ごとの activeChance が優先
  warnDisturbance: 4.5,       // この騒乱度を超えた戦いの当事者に警告
  bountyCooldown: 20,        // 討伐令が終わってから、次を出すまでのフェイズ
  bountyAfterWarnings: 3,
  bountyMax: 3,             // 1回の聖杯戦争で出せる討伐令の上限
  depositSeals: 5,          // 預託令呪（監督役が預かる予備の令呪。討伐の報酬や、自陣営に使う）
  spiritBoard: true,        // 霊器盤（全英霊のクラスと生死を把握している）   // 警告がこの回数を超えた陣営に討伐令（中立）
  bountyTurns: 3,           // 討伐令の期限（ターン）
  bountyReward: 1,          // 討伐した陣営に与える令呪
  bountyHuntChance: 0.5,    // AI陣営が討伐令の標的を追う確率
  manipulateEvery: 14,       // 暗躍パターン：このフェイズごとに、都合のいい討伐令や情報の横流し
  leakAmount: 1.2,          // 横流しする情報の量
  secretContractDelay: 3,   // はぐれが現れてから、裏で契約するまでのフェイズ
  revealWhenAlive: 2,       // 表の陣営がこの数以下になったら、隠れていた陣営が正体を現す
  suspicion: { unfairBounty: 2, nearChurchNight: 1, sealHarvest: 2, leakSeen: 1, crossProbe: 1, dealOffer: 2, dealFeign: 3, threshold: 5 },
  sureAfterDays: 2, sureAccuseFrel: 10, wrongAccuseFrel: -6, falseSign: { bounty: 0.5, churchNight: 0.5 }, // 誤った告発・公正な監督役の紛らわしい兆し（OVERSEER_DRAFT 2-1・2-2）
  // 黙って見続けた後の「確信」（試練の幕で2日後・告発の友好度）
  /**
   * スタンス（人柄。data/overseer.js）ごとの補正（P3-3）
   * patternWeights：裏の顔の出やすさ（上の patternWeights の代わり）
   * warnAdd：警告を出す騒乱度に足す値（騒乱度の上限は5・ふだん4.5なので、小さく。負ほど厳しい）／ lookAway：関係の良い陣営に目をつぶる確率 ／ warnSkip：騒ぎがあっても、わざわざ警告しない確率
   * bountyAfter：中立の監督役が討伐令を出すまでの警告の回数 ／ cooldownMul：討伐令の間隔× ／ bountyMaxAdd：討伐令の上限の増減
   * manipMul：暗躍の間隔×（小さいほど頻繁）／ leakMul：横流しする情報の量×
   */
  stances: {
    厳格: { patternWeights: { 中立: 8, 裏マスター: 1, 聖杯狙い: 1 }, warnAdd: -0.25, lookAway: 0, warnSkip: 0, bountyAfter: 3, cooldownMul: 1, bountyMaxAdd: 0, manipMul: 1.2, leakMul: 0.8 },
    策謀家: { patternWeights: { 中立: 3, 裏マスター: 3, 聖杯狙い: 4 }, activeChance: 0.7, // 策謀家は機を待つ（見本の監督役が暗躍するのが半々になるように）
      warnAdd: 0, lookAway: 0.6, warnSkip: 0.15, bountyAfter: 3, cooldownMul: 0.8, bountyMaxAdd: 0, manipMul: 0.7, leakMul: 1.3 },
    苛烈: { patternWeights: { 中立: 5, 裏マスター: 1.5, 聖杯狙い: 2.5 }, warnAdd: -0.5, lookAway: 0.2, warnSkip: 0, bountyAfter: 2, cooldownMul: 0.7, bountyMaxAdd: 1, manipMul: 1, leakMul: 1 },
    傍観: { patternWeights: { 中立: 5, 裏マスター: 3, 聖杯狙い: 1 }, warnAdd: 0.3, lookAway: 0.7, warnSkip: 0.45, bountyAfter: 5, cooldownMul: 1.5, bountyMaxAdd: -1, manipMul: 1.3, leakMul: 0.8 },
  },
  hierophantDelay: 1, // 大アルカナ「5 教皇」：はぐれを拾うまでのフェイズ（ふだんは secretContractDelay）
};

/**
 * 召喚・契約時の最初の問いかけ（主人公が選ぶ）と、英霊の反応による絆の増減の既定値。
 * 説明には英霊の反応を書かない（作者 12-22：反応は選んだ後に知りたい）。使う令呪だけは先に見せる。
 * サーヴァントデータの「契約応答.願いは: +6|「…」」で個別に上書きできる。
 */
export const CONTRACT_TALK = {
  questions: {
    願いは: { label: '「お前の願いは？」', desc: '英霊の願いを問う' },
    真名は: { label: '「真名は？」', desc: '名を問う' },
    何者だ: { label: '「……何者だ？」', desc: '警戒を隠さず問う' },
    よろしく: { label: '「よろしく」', desc: 'まずは挨拶' },
    令呪: { label: '令呪を見せて従わせる', desc: '令呪を1画使い、主従の上下をはっきりさせる' },
  },
  base: { 願いは: 3, 真名は: 0, 何者だ: -3, よろしく: 2, 令呪: -12 },
  tone: {
    武骨: { 願いは: 4, 何者だ: 0, 令呪: -4 }, 尊大: { 願いは: 0, 何者だ: -7, よろしく: -2, 令呪: -6 },
    軽薄: { 何者だ: 3, よろしく: 3 }, 丁寧: { よろしく: 4, 何者だ: -2 }, 狂気: { 令呪: 8, 願いは: -2 },
  },
  declare: { 積極: { 真名は: 6 }, 秘匿: { 真名は: -8 } },
  summon: { 偶発召喚: { 何者だ: 3 }, 触媒召喚: { 真名は: 2 } },
  // NPC陣営のマスターが選ぶ問いかけ（性格別）
  npcChoice: { 好戦: '何者だ', 慎重: '真名は', 研究者: '真名は', 狡猾: '願いは', 標準: 'よろしく' },
  sealObeyPhases: 16,       // 令呪で従わせると、しばらく不服従が起きない
};

/** 重大な決断 */
export const DECISION = {
  lonePromptPhases: 8,      // 英霊を失ってこのフェイズ数たつと「教会に保護を求めるか」
  bondCrisisTiers: ['反目', '破綻'],
  talkSuccess: 0.6,         // 主従の危機で「腹を割って話す」の成功率
  duelMorale: 1.08,         // 決戦を挑んだ相手への攻撃補正
  avoidEncounter: -0.25,    // 避けると決めた相手との遭遇率
};

/**
 * 一日の時間帯（ステップ数）。phase は既存ルール（昼/夜の遭遇率・台詞の条件）との対応。
 * encMul: 時間帯ごとの遭遇率の倍率 / dailyChance: 日常会話の起きやすさ
 */
export const SLOTS = [
  { key: '朝', phase: 'day', encMul: 0.5, dailyChance: 0.35, label: '朝' },
  { key: '昼', phase: 'day', encMul: 0.75, dailyChance: 0.3, label: '昼' },
  { key: '夕', phase: 'night', encMul: 0.7, dailyChance: 0.35, label: '夕刻' },
  { key: '夜', phase: 'night', encMul: 1.0, dailyChance: 0.2, label: '夜' },
];
export const PPD = SLOTS.length; // 1日あたりのフェイズ数

/**
 * 英霊の固有の台詞を、何度も繰り返さないための決まり（core/dialogue.js freshLine）
 * repeatAfter：一度言った固有の台詞を、また言えるようになるまでのフェイズ（5日。1回の聖杯戦争はおよそ1週間）
 * 最近ぜんぶ言ってしまった時は、汎用の台詞に回す（場面の台詞は、いちばん前に言ったものを使う）
 */
export const LINES = { repeatAfter: 5 * PPD };

/**
 * 膠着を防ぐ（P3-5・core/stalemate.js）
 * 停滞度 0〜100：英霊どうしの戦いが無い時間帯ごとに perPhase 上がり、戦いがあると battleDrop 下がり、脱落があると 0 に戻る。
 *   fromDay 日目の朝までは上がらない（序盤の様子見は自然なので）。
 * policy：停滞度が policyFrom を超えた分（0〜1）に比例して、NPCの方針の重みを変える（1 + 値×割合）
 * overture：他陣営からの仕掛け（主人公への）。時間帯ごとの確率 = base + perStall×停滞度/100（終盤は＋endgame）。
 *   cooldown フェイズは次を出さない。kinds：仕掛けの種類の重み
 * plotPhases：奇襲の企みが続くフェイズ ／ plotAmbush：企んだ陣営の、主人公への奇襲スコア＋
 * alertPhases：「警戒する」の続くフェイズ ／ alertWatch：警戒中、相手の奇襲スコア−
 * quietAt：停滞度がこれを超えると、街の静けさを語る一文（1回。下がったらまた）
 */
export const STALL = {
  perPhase: 6, battleDrop: 35, max: 100, fromDay: 2,
  policyFrom: 30, policy: { 攻勢: 1.2, 偵察: 0.3, 暗躍: 0.4, 温存: -0.6, 防衛: -0.4, 陣地構築: -0.4 },
  overture: { cooldown: 2 * PPD, base: 0.05, perStall: 0.25, endgame: 0.08, minStall: 0, kinds: { duel: 1, plot: 1.2, truce: 0.6 } },
  plotPhases: PPD, plotAmbush: 0.3, alertPhases: PPD, alertWatch: 0.35,
  duelBond: 3,   // 誇り高い英霊：決闘を受けると絆＋、断ると絆−
  quietAt: 60,
};

/**
 * 活動（睡眠・日常生活・聖杯戦争）と眠気
 * 眠気(0〜100)：起きている時間帯ごとに上がり、眠ると下がる。魔術師は魔術で不眠を軽減できる。
 * 2026-12-04：眠気はなくした（ベータ版の感想「足かせにしかなっていない」。DESIGN.md 127節）。
 *   useFatigue を true に戻すと、眠気・寝不足・強制的な睡眠が戻る。
 */
export const ACTIVITY = {
  useFatigue: false,         // 眠気の仕組みを使うか（false：眠気は常に0・寝不足なし・強制睡眠なし）
  costRegenMul: 0.9,         // 眠気を切った時：異能・起源の代償（もとは眠気が増える）は魔力の回復×これ
  fatigueAwake: 16,          // 一般人が起きていると上がる眠気（1時間帯あたり）
  fatigueAwakeMagus: 9,      // 魔術師（魔術回路の質C以上・魔術系統あり）
  fatigueSleep: -45,         // 眠ると下がる
  fatigueDaily: 10,          // 日常生活（仕事・学校）は戦いよりは疲れにくい
  sleepAt: 70,               // この眠気を超えたら（AIは）眠る
  collapseAt: 95,            // これを超えると倒れるように眠る（強制）
  penalty: [
    { at: 85, label: '限界', insight: 0.75, regen: 0.7, master: 0.5, ambushDef: -0.15 },
    { at: 60, label: '寝不足', insight: 0.88, regen: 0.9, master: 0.8, ambushDef: -0.07 },
  ],
  sleepRegen: 1.3,           // 睡眠中の魔力回復
  sleepAmbush: 0.25,         // 寝込みを襲われた時の奇襲ボーナス
  dailyEncounter: -0.15,     // 日常生活中（人目の多い場所）は戦いになりにくい
  neglectPerDaily: 1,        // 日常生活1回ごとの「聖杯戦争をおろそかにした」度
  neglectLimit: 3,           // 1日にこれ以上おろそかにすると、英霊の不満が出る
  neglectBond: -2,           // そのときの絆の低下（戦い好きな英霊ほど大きい）
  warFocusBond: 1,           // 日常を捨てて戦いに専念した日に、戦い好きな英霊が喜ぶ
};

/** 遭遇時の選択（主人公が都度判断する） */
export const ENCOUNTER_CHOICE = {
  avoidBase: 0.45, avoidPerSpd: 0.06, avoidPerEnemySpd: -0.04, // 回避の成功率
  talkChance: 0.9,          // 交渉を試みた時に話し合いになる確率
  ambushReq: { presence: 2, ambushProf: 4 }, // 奇襲を仕掛けられる条件（気配遮断ランク／奇襲の練度）
};

/**
 * マスターの役職（能力値・情報へのボーナス）
 * prof: 練度の加算 / mana: 最大魔力 / regen: 魔力回復 / research: 文献調査の効率 / rumor: 噂の集めやすさ
 * homeLey: 拠点の霊地の格を上げる / knowLeylines: 霊脈の場所を知っている（開幕で霊地を把握）
 */
export const ROLES = {
  土地の管理者: { prof: { terrain: 1 }, mana: 15, homeLey: 1, knowLeylines: true, note: 'この街の霊脈を預かる家。拠点の霊地が一段強く、霊脈の場所をすべて知っている' },
  名門の当主: { prof: { magic: 0.5 }, mana: 25, regen: 1, note: '代々の魔術刻印を継いだ当主。魔力の蓄えが多い' },
  魔術協会の研究者: { prof: { observe: 0.5, magic: 0.5 }, research: 1.6, note: '文献の扱いに長け、英霊の正体を調べるのが早い' },
  傭兵: { prof: { ambush: 1, body: 0.5 }, note: '魔術師殺しの技術を持つ。奇襲と罠に長ける' },
  情報屋: { prof: { observe: 0.5, scheme: 0.5 }, rumor: 1.6, note: '街の噂に通じている' },
  修験者: { prof: { terrain: 0.5, body: 0.5 }, regen: 1, note: '山の霊脈と共に生きてきた行者。自然の中で魔力が満ちる' },
  学生: { prof: {}, note: '普通の学生。昼は学校がある' },
  呪術師: { prof: { magic: 0.5, scheme: 0.5 }, note: '呪詛を専門とする異端の術者' },
};

/**
 * クラスの得意・不得意。サーヴァントの「クラス例外: 白兵」のように書くと、その不得意を打ち消せる。
 * mods（戦闘などへの補正）は、不得意が例外で消された時は適用しない。
 */
export const CLASS_PROFILE = {
  セイバー: { strengths: ['白兵', '対魔力'], weaknesses: ['遠距離'], mods: { 白兵: { atk: 1.05 }, 遠距離: { snipeDef: 0.85 } } },
  アーチャー: { strengths: ['狙撃', '単独行動'], weaknesses: ['白兵'], mods: { 狙撃: { snipe: 1.2 }, 単独行動: { upkeep: 0.85 }, 白兵: { def: 0.93 } } },
  ランサー: { strengths: ['敏捷', '撤退'], weaknesses: ['宝具火力'], mods: { 撤退: { retreat: 0.15 }, 宝具火力: { np: 0.9 } } },
  ライダー: { strengths: ['機動', '騎乗'], weaknesses: ['燃費'], mods: { 機動: { arrive: 0.15 }, 燃費: { npCost: 1.15 } } },
  キャスター: { strengths: ['陣地', '魔術'], weaknesses: ['白兵'], mods: { 陣地: { homeDef: 1.25 }, 魔術: { insight: 1.15 }, 白兵: { atk: 0.85 } } },
  アサシン: { strengths: ['気配遮断', '暗殺'], weaknesses: ['正面戦闘'], mods: { 気配遮断: { ambush: 0.15 }, 暗殺: { masterTarget: 0.08 }, 正面戦闘: { atk: 0.92 } } },
  ルーラー: { strengths: ['真名看破', '中立', '聖杯の後ろ盾', '裁定者の権威'], weaknesses: ['奇襲'], mods: { 真名看破: { insight: 1.15 }, 聖杯の後ろ盾: { upkeep: 0.7 }, 裁定者の権威: { dmgTaken: 0.93, foeCost: 1.1 }, 奇襲: { ambush: -0.1 } } }, // 裁定者の権威（作者 2026-12-10）：受けるダメージ×0.93・戦う相手の魔力消費（通常攻撃・宝具）×1.1 // 聖杯の後ろ盾：令呪がない代わりに、維持の魔力×0.7 // 中立：同盟を持ちかけられやすい（ruler.js）
  バーサーカー: { strengths: ['狂化'], weaknesses: ['燃費', '撤退', '会話'], mods: { 狂化: { atk: 1.12 }, 燃費: { upkeep: 1.2 }, 撤退: { retreat: -0.2 } } },
  // エクストラクラス（大アルカナ「世界」・ARCANA_DRAFT 第6節。2026-12-14 作者OK）。独自の仕組みは core/extraClass.js
  アヴェンジャー: { strengths: ['復讐者', '自己回復', '忘却補正'], weaknesses: ['協調'], mods: {} }, // 協調：同盟を結びにくい・絆の伸び×0.8（extraClass.js）
  シールダー: { strengths: ['守護', '対魔力'], weaknesses: ['攻め手'], mods: { 守護: { dmgTaken: 0.88 }, 攻め手: { atk: 0.88 } } }, // 守りの誓い（extraClass.js）
  フェイカー: { strengths: ['単独行動', '偽装工作'], weaknesses: ['正面戦闘'], mods: { 単独行動: { upkeep: 0.85 }, 正面戦闘: { atk: 0.92 } } }, // 不和（extraClass.js）
  グラップラー: { strengths: ['白兵', '頑健'], weaknesses: ['間合い'], mods: { 頑健: { dmgTaken: 0.95, upkeep: 0.9 } } }, // 白兵（格闘技のランク）・間合い（狙撃）・組み討ちは extraClass.js（ARCANA_DRAFT 6-6）
  フォーリナー: { strengths: ['狂気', '領域外の生命'], weaknesses: ['異質'], mods: {} }, // 心を乱す効果が効かない・手がかりが出にくい／痕跡が濃い・監督役に疑われやすい・侵食（6-7）
  アルターエゴ: { strengths: ['側面', '障りの無い真名'], weaknesses: ['欠けた霊基'], mods: {} }, // 側面の効き目・本体への想いは extraClass.js（6-8）
  プリテンダー: { strengths: ['羽織った役', '語り'], weaknesses: ['虚飾'], mods: {} }, // 役・仮面の剣劇は extraClass.js（6-9）
};

/** 宝具の燃費段階（宝具1回の魔力消費で決まる。データで「宝具燃費: 重」と上書きも可） */
export const NP_FUEL = [{ key: '軽', max: 20 }, { key: '中', max: 30 }, { key: '重', max: 42 }, { key: '極', max: 9999 }];

/**
 * 魔力（英霊の蓄え＋マスターの供給）
 * 英霊は自前の魔力を持ち、維持費・行動の消費はまずマスターの魔力から、足りない分を英霊の蓄えから払う。
 * 蓄えがマイナスになっても即消滅はしないが、閾値を超えるとマスターから魔力（生命）を吸い上げ、最悪は枯渇死。
 */
export const MANA2 = {
  reserveBase: 30, reservePerMag: 10, reserveSolo: 12, // 英霊の蓄えの上限
  supplyRate: 0.15,        // マスターの魔力に余裕があれば、毎時間帯この割合で英霊へ供給
  upkeepSlotMul: 0.95,     // 時間帯ごとの維持費（旧1フェイズの維持費×これ）
  regenSlotMul: 0.42,      // 時間帯ごとのマスターの魔力回復（旧1フェイズの回復×これ）
  perf: [ { at: 0.7, mul: 1.0, label: '充足' }, { at: 0.4, mul: 0.93, label: 'やや不足' }, { at: 0.15, mul: 0.85, label: '不足' }, { at: 0, mul: 0.75, label: '枯渇寸前' }, { at: -999, mul: 0.65, label: '赤字' } ],
  drainAt: -10,            // 蓄えがこれを下回ると、マスターの生命を吸い上げる
  drainPer: 8,             // 蓄えの赤字この量ごとに、マスターの生命−1
  collapseAt: -1,          // （倍率）蓄え上限の−1倍を下回ると、英霊の霊基も崩れ始める
};
/** 燃費の評価（魔力消費重みから） */
export const FUEL_GRADE = [{ max: 1.2, label: '燃費が良い' }, { max: 1.6, label: '燃費は普通' }, { max: 2.0, label: '燃費が悪い' }, { max: 99, label: '極めて燃費が悪い' }];

/** 令呪の命令（選択・決断で使う。原作並みのバリエーション） */
export const SEAL_ORDERS = {
  強化: { label: '強化（次の戦闘）', desc: '次の戦闘で3ラウンドの間、全パラメーター1段階アップ・宝具とスキル×1.2。霊基+25' },
  回復: { label: '「傷を癒やせ」（霊基の修復）', desc: '霊基を大きく回復' },
  魔力供給: { label: '「魔力を受け取れ」（魔力供給）', desc: '英霊の魔力の蓄えを満タンに' },
  転移: { label: '「来い」（空間転移）', desc: '英霊をマスターの元＝拠点へ即座に呼び戻す' },
  宝具解放: { label: '「宝具を解き放て」（宝具の強制解放）', desc: '次の戦闘で必ず宝具を使う（魔力は令呪で賄う）' },
  服従: { label: '「我に従え」（服従）', desc: 'しばらく不服従が起きない。絆は下がる' },
  真名: { label: '「名を明かせ」（真名の開示）', desc: '英霊に真名を言わせる。絆は下がる' },
  自害: { label: '「自害せよ」', desc: '英霊を自害させる。契約は終わる（デメリットしかない）' },
};

/** 決断（解禁→決断タブから実行） */
export const DECISION_RULES = {
  trainBonusPer: 0.03, trainBonusMax: 0.12, trainMana: 25, trainFatigue: 25, trainCooldown: 8,
  workshopDef: 1.25, workshopRegen: 3,
  trapDamage: 18, trapAmbush: 0.3,
  snipeDmg: 0.9, snipeRange: 2,
  assassinBase: 0.3,
  soulEatMana: 60, soulEatDisturb: 3,
  overseerInfoCost: 20,
  researchLibrary: 0.08, researchNet: 0.04, researchMax: 0.35, // 文献調査で下がる推理難度（割合）
};

/** 聖杯の汚染 */
export const GRAIL = {
  contaminatedChance: 0.45,
  insightNeed: 5,          // これだけ手がかりが溜まると、主人公が聖杯の真実に気づく
  insight: { libraryResearch: 1, overseerAsk: 2, casterPerDay: 0.5, observeRole: 0.5 },
};

// ---------- 特別な方針・文献調査（POLICIES に追加） ----------
Object.assign(POLICIES, {
  文献調査: { label: '文献調査（図書館・ネットで伝承を調べる）', encounter: -0.1, move: 'library', regenMul: 1.0, intel: 'research' },
  狙撃: { label: '狙撃（遠くから狙い撃つ・アーチャー）', encounter: -0.15, move: 'snipe', regenMul: 1.0, retreatBonus: 0.2, special: { classes: ['アーチャー'], skill: '千里眼' } },
  暗殺: { label: '暗殺（敵マスターを狙う・アサシン）', encounter: 0, move: 'assassin', regenMul: 1.0, ambush: 0.2, special: { classes: ['アサシン'], skill: '気配遮断' } },
  陣地構築: { label: '陣地構築（拠点を要塞化・キャスター）', encounter: -0.15, move: 'home', regenMul: 1.2, defMul: 1.1, special: { classes: ['キャスター'], skill: '陣地作成' } },
});

// ---------- 戦略タイプ（英霊に向いている戦い方）----------
//   データの「戦略タイプ: 謀略, 外交」（最大2つ）。無ければクラスとスキルから推し量る。
//   向いている方針をとっている間：攻撃・防御×1.05（得意な戦い方）。AIの方針選び（自動も）でその方針を選びやすい
export const STRATEGY = {
  types: {
    正面決戦: { policies: ['攻勢'], note: '真っ向から敵を探して叩く。白兵戦に強い英霊向き' },
    迎撃: { policies: ['防衛', '陣地構築', '霊地確保'], note: '拠点・陣地で待ち構えて迎え撃つ' },
    遠距離: { policies: ['狙撃', '偵察'], note: '遠くから削り、近づかせない' },
    奇襲: { policies: ['暗殺', '暗躍'], note: '隙を突く。マスター狙い・不意打ち' },
    情報戦: { policies: ['偵察', '使い魔偵察', '文献調査'], note: '正体を探り、弱点を突いてから戦う' },
    外交: { policies: ['交渉'], note: '同盟・休戦で立ち回り、戦う相手を選ぶ' },
    持久: { policies: ['温存', '霊地確保'], note: '消耗を避けて力を蓄え、終盤に備える' },
    謀略: { policies: ['暗躍', '交渉'], note: '策と裏工作。マスターと組んで敵を操る' },
  },
  max: 2, fitMul: 1.05, pickMul: 1.8,
  byClass: { セイバー: ['正面決戦'], ランサー: ['正面決戦'], アーチャー: ['遠距離'], ライダー: ['正面決戦'], キャスター: ['迎撃'], アサシン: ['奇襲'], バーサーカー: ['正面決戦'], ルーラー: ['外交'] },
  bySkill: [[/千里眼/, '遠距離'], [/陣地作成|道具作成/, '迎撃'], [/気配遮断/, '奇襲'], [/軍略|鑑識眼|人間観察/, '情報戦'], [/カリスマ|交渉|話術/, '外交'], [/単独行動/, '遠距離']],
};

/**
 * マスターの流儀と決断の傾向（P4-1・2・6。core/way.js・data/way.js）
 *   傾向：決断・選択のたびに 積極的(+)/慎重(-)・冷徹(+)/良心的(-) の2つの軸に足す（±tendMax で頭打ち）
 *   流儀：流儀に沿った決断・選択で絆が上がる（英霊がその流儀を好むと、さらに上がる）。背くと、その流儀を好む英霊は失望する
 *   土壇場：流儀を貫いてきたマスターは、追い詰められた戦いで踏みとどまる
 */
export const WAY = {
  tendMax: 10,               // 傾向の値の上限・下限
  tendAt: 3,                 // この値以上で「積極的」「冷徹」など（傾向の選択肢も増える）
  bondKeep: 2,               // 流儀に沿った時の絆
  bondLiked: 2,              // 英霊がその流儀を好むと、さらに
  bondBreakLiked: -3,        // 好む流儀に背いた時
  bondGap: 2,                // 流儀の絆は、この時間帯数に1回まで（連打しても増えすぎない）
  clutch: { keep: 3, ratio: 0.7, masterHp: 0.4, servantHp: 0.35, atk: 1.08, def: 1.05 }, // 土壇場の補正（沿った回数・一致率・生命の割合）
  press: { mul: 1.08, phases: 2 },  // 【積極的】正面から押し切る：この戦いの攻撃
  slip: 0.15,                // 【慎重】静かに離れる：回避の成功率
  bow: 0.25,                 // 【良心的】頭を下げる：成功率の上乗せ（腹を割って話す＋これ）
  bowGain: 14,
  reasonGain: 3,             // 【冷徹】利害を説く：絆
  reasonObey: 8,             // 不服従が起きない時間帯数
  bothGain: 8,               // 【良心的】両立の道
  spyAmount: 1.5,            // 【冷徹】受けて探る：情報の量（監督役の横流しの約1.25倍）
  shortCut: 1,               // 【慎重】期限を短く：短くするターン数
};

/** 決断の後の掛け合い（P4-3。core/way.js・data/way.js REACT_LINES） */
export const REACT = {
  minWeight: 2,     // 傾向の重み（|積極|+|冷徹|）がこれ以上、または流儀に沿う・背く行動で重み1以上の時に反応する
  gap: 3,           // 前の反応から、この時間帯数は反応しない（くどくならないように）
  // 英霊が自分で反応を返す決断・選択（台詞が二重にならないように）
  skip: ['dec:魂喰い', 'dec:聖杯戦争を降りる', 'ch:bondCrisis:', 'ch:wishConflict:', 'ch:summonTalk:', 'ch:sealOrder:', 'ch:passiveAsk:', 'ch:vowOath:', 'ch:wishBreak:', 'ch:servantTurn:'],
};

/**
 * 消極的すぎる時の圧力（P4-4。core/pressure.js・data/way.js PRESSURE_TEXT）
 *   消極度 f.way.passive（0〜max）：主人公の方針・行動・戦いでためる。
 *   英霊の気質で効き方が変わる：
 *     血気（誇り高い・攻勢を好む・狂戦士）……問いかけ（選択）＋ 敵が力をつける
 *     ふつう……ぼやき（一言）＋ 敵が力をつける（しきい値は高め）
 *     守勢（守り・温存・偵察・陣地を好む、キャスター・アサシン）……圧力なし（待つことは不利にならない）
 */
export const PRESSURE = {
  max: 20,
  temper: { hot: 3, calm: -1 }, // 気質の点（攻め−守り）：3以上で血気、-1以下で守勢、ほかはふつう
  passivePolicies: ['防衛', '温存', '使い魔偵察'], activePolicies: ['攻勢', '霊地確保', '暗躍'],
  perPassive: 1,     // 消極的な方針（または日常生活）の時間帯ごと
  perActive: -1,     // 積極的な方針の時間帯ごと
  battle: -4,        // 英霊どうしの戦いがあった時間帯
  actPassive: 1,     // 慎重な決断・選択（傾向 b<0）
  actActive: -2,     // 積極的な決断・選択（傾向 b>0）
  askAt: { 血気: 6, ふつう: 10 },  // 血気：問いかけ／ふつう：ぼやき
  growAt: { 血気: 8, ふつう: 12 }, // 敵が力をつけ始める
  growEvery: 4,      // 敵が力をつける間隔（時間帯。4＝1日）
  askGap: 8,         // 問いかけ・ぼやきの後、この時間帯数はくり返さない
  promise: 8,        // 「次は攻める」の期限（時間帯）
  promiseGain: 3, keptGain: 4, brokenLoss: -6,
  persuade: { 破綻: 0.1, 反目: 0.15, 冷淡: 0.3, 協調: 0.5, 信頼: 0.7, 絆: 0.85 }, // 「今は待つ時だ」と説く：成功率
  persuadeGain: 2, persuadeFail: -4, persuadeGrace: 12, // 成功すると、この時間帯数は問いかけない
  silenceLoss: -6,   // 「口を出すな」
  grow: { fortMax: 3, train: 0.03, trainMax: 0.12 }, // 敵の陣地は要塞まで、修行の成果は+3%（最大12%）
};

/**
 * 個人的な誓い（P4-5。core/vow.js・data/vow.js）
 *   2日目に「誓いの場面」。誓う → 試練 → 岐路 → 成就 の4段階。
 *   試練と岐路は条件を満たすと場面が来て、主人公が選ぶ。誓いに沿えば次の段階へ、背くと誓いが揺らぐ（2回で破れる）
 *   結末：負けても誓いを果たしていれば専用の結末。勝って果たせば、さらに一場面
 */
export const VOW = {
  oathDay: 2,            // この日から誓いの場面（その日の最初の時間帯の終わり）
  trialDay: 4,           // 試練のきっかけが無くても、この日になれば試練の場面
  trialServantHp: 0.5,   // 英霊のために：英霊の霊基がこれを切ったら試練
  trialMasterHp: 0.6,    // 生還：マスターの生命がこれを切ったら試練
  trialBondTier: ['信頼', '絆'], // 英霊のために：絆がここまで深まれば、英霊が悔いを語る（試練）
  crossAt: 3,            // 残りの陣営（主人公を含む）がこれ以下で岐路
  shakeMax: 2,           // 揺らいだ回数がこれに達すると、誓いは破れる
  restServant: 0.2,      // 英霊を休ませる：霊基の回復（最大値の割合）
  restMaster: 0.25,      // 退いて傷を癒やす：生命の回復（最大値の割合）
  listenBond: 4, brushBond: -2, giveBond: 5, oathBond: 2, // 絆
  pressPhases: 4,        // 生還の岐路「共に前線に立つ」：攻撃×WAY.press.mul の時間帯数
  fulfillBond: '絆',     // 英霊のために：聖杯を逃しても、絆がこの段階なら誓いは果たされる
  safeKin: ['平穏', '疎開'], // 守護：最後にこの状態なら「無事」
  // 誓いの候補の点数（高い順に並べる。最初の選択肢がおすすめ）
  score: { fit: 2, guardHasTarget: 2, servantCompat: 1, servantBond: 1, servantConflict: -1, rivalHasTarget: 2, truthHint: 1, wishHas: 1 },
  show: 3,               // 誓いの場面に出す候補の数（点数の高い順。ほかに「何も誓わない」）
  fit: { guard: { 良心: 1 }, servant: { 良心: 1, 正々堂々: 1 }, survive: { 生存: 1, 冷徹: 1 }, rival: { 復讐: 1 }, truth: { 探究: 1 }, pride: { 正々堂々: 1 } },
  order: ['guard', 'rival', 'servant', 'wish', 'truth', 'pride', 'survive'], // 同点の時に先に並べる順
  // ---- P4-5 ②：宿敵・真実・誇り ----
  rivalFix: 30,          // 宿敵：この執着（因縁を含む）以上の相手がいれば候補
  truthInsight: 2,       // 真実：試練で「調べる」と、聖杯の真実への手がかり
  prideDay: 3,           // 誇り：この日から「卑怯な好機」の試練
  prideStrike: 0.15,     // 誇り：寝込みを襲うと、相手の霊基を最大値のこの割合だけ削る
  prideBond: 3,          // 誇り：名乗りを上げて挑む（絆）
};

/**
 * 願いの衝突（P5-1。core/wish.js・data/wish.js）
 *   わだかまり f.wish.rift（0〜100・主人公）：願いの相性・戦況でたまり、絆や歩み寄りで下がる。
 *   兆し（英霊のひとこと）→ 衝突（選択の場面）→ 決裂寸前（もう一度、強い選択の場面）→ 決裂
 *   1時間帯ごとの増え方。約束の種類で掛け算
 */
export const WISH_RIFT = {
  max: 100,
  gain: { conflict: 2.5, neutral: 0.5, synergy: 0 }, // 願いの相性（bond.js wishCompat）
  hurt: 0.8,        // 戦況：英霊の霊基が hurtAt を切っている
  hurtAt: 0.5,
  late: 1.0,        // 戦況：残りの陣営（主人公を含む）が lateAt 以下＝聖杯が近い
  lateAt: 3,
  distance: 0.6,    // 「距離を置く」を選んだ後、毎時間帯に足す
  calm: { 信頼: -0.3, 絆: -0.6 }, // 絆が深いと、わだかまりは自然にほどける
  promiseMul: { servant: 0.2, persuaded: 0.3, sealed: 0.6, pushed: 1.3, both: 0.5 }, // 約束の後の、たまり方
  signAt: 15,       // 兆し（英霊のひとこと）
  clashAt: 40,      // 衝突（選択の場面。英霊の願いを知っている時）
  breakAt: 80,      // 決裂寸前（衝突の後）
  // 選んだ時の変化
  persuade: { 破綻: 0.05, 反目: 0.1, 冷淡: 0.25, 協調: 0.4, 信頼: 0.55, 絆: 0.7 }, // 説得の成功率（絆の段階）
  persuadeAff: 0.1,     // 英霊がマスターの流儀を好めば＋、嫌えば−
  persuadeScheme: 0.04, // マスターの策謀（話術）の練度 3 から1つ上がるごとに
  persuadeMin: 0.05, persuadeMax: 0.9,
  breakHarder: 0.15,    // 決裂寸前の説得は、これだけ難しい
  persuadeFail: 15, persuadeFailBond: -4, persuadeOkBond: 3,
  push: 20,             // 押し切る：わだかまり＋
  meetMul: 0.5,         // 歩み寄る：わだかまり×
  meetBond: 3,          // 決裂寸前で歩み寄る：絆
  yieldTo: 0,           // 英霊の願いを優先：わだかまりはここまで下がる
  yieldBreakBond: 8,    // 決裂寸前で譲る：絆
  sealTo: 40, sealBond: -8, // 令呪で押し切る：わだかまりはここまで下がる・絆
  leaveBond: -10,       // 決裂寸前で突き放す：絆
  breakBond: -15,       // 決裂した時：絆
  mul: { at: 60, rift: 0.97, broken: 0.94 }, // 連携の乱れ：わだかまりが at 以上で攻撃×rift、決裂した後は×broken
  // ---- ②：NPC陣営・聖杯の性質・令呪の縛り ----
  disobey: { rift: 0.1, broken: 0.25 }, // 不服従の確率に足す（わだかまり mul.at 以上／決裂の後）。令呪で従わせている間は起きない
  defect: 0.05,     // 決裂していて、令呪が尽きていると、毎時間帯この確率で英霊が主を見限って去る（令呪がある限りは去らない）
  grail: {
    fool: 0.2,        // 0 愚者（不完全な聖杯）：毎時間帯（なんとなく器が浅い）
    foolKnown: 0.6,   // 聖杯の真実を知っていて不完全：叶う願いは一つだけ
    devil: 0.2,       // 15 悪魔：毎時間帯（令呪の黒い疼き）
    dirtyKnown: 0.6,  // 聖杯の汚染を知っている
    jump: 10,         // 聖杯の真実を知った瞬間（不完全・汚染のとき）
  },
  // NPC陣営の選び方（マスターの流儀）
  npcClash: { 良心: 'meet', 正々堂々: 'yield', 冷徹: 'keep', 復讐: 'keep', 探究: 'persuade', 生存: 'persuade' },
  npcBreak: { 良心: 'yield', 正々堂々: 'yield', 冷徹: 'seal', 復讐: 'seal', 探究: 'persuade', 生存: 'meet' }, // 令呪が無ければ seal は leave
};

/**
 * 英霊ごとの転機（P5-2。core/turn.js・data/turn.js）
 *   中盤に一度だけ、英霊の問いに主が答える。英霊データの「転機.*」があればそれを、無ければ共通の型を使う
 */
export const TURN = {
  minDay: 3,          // この日から（データの「きっかけ」に日数が無い時）
  maxDay: 7,          // この日を過ぎたら、もう来ない
  chance: 0.35,       // 条件を満たした時間帯ごとに、場面が来る確率
  odds: { 破綻: 0.05, 反目: 0.15, 冷淡: 0.3, 協調: 0.5, 信頼: 0.7, 絆: 0.85 }, // 「成功率: 絆」の時
  mulMin: 0.5, mulMax: 1.5, // 攻撃×・防御× の下限・上限（重ねても）
  afterLine: 0.5,     // 転機の後、日常会話でその台詞を言う確率
  // 共通の型を選ぶ点数（高いものを選ぶ。同点は order の順）
  order: ['wish', 'pride', 'trust', 'lonely', 'regret'],
};

/** ライブ（core/live.js・DESIGN.md 104節）：英霊のデータに「ライブ.*」か「固有: ライブ」があれば使える */
export const LIVE = {
  buzzMax: 100, popMax: 100,
  buzzDecay: 0.8,     // 毎朝、話題度にこれを掛ける（冷める）
  popDecay: 1,        // 毎朝、人気度から引く
  slotMul: { 朝: 0.6, 昼: 1.0, 夕: 1.3, 夜: 1.1 }, // 時間帯ごとの人の集まりやすさ
  areaMul: { 市街地: 1.5, 開けた場所: 1.2 },          // 場所（いちばん高いもの。どれも無ければ other）
  other: 0.7,
  fameMul: { 極: 1.3, 高: 1.15, 中: 1, 低: 0.85 },
  mini: { mana: 8, base: 40, buzz: 12, pop: 2, manaPer: 0.12, manaCap: 12, leakRadius: 1, leakSlots: 1, bond: 2,
    places: ['開けた場所', '市街地'] },  // 野外の演壇：開けた場所・市街地だけ
  theater: { mana: 30, base: 260, buzz: 25, pop: 6, manaPer: 0.08, manaCap: 40, leakRadius: 2, leakSlots: 2, bond: 3,
    notPlaces: ['地下', '路地'] },       // 劇場：地下・路地では開けない。1日1回
  popGain: { few: 0.5, good: 1, great: 1.6 }, // 観客の入りで人気度の伸びが変わる（期待の何倍入ったか）
  crowdAt: { good: 0.9, great: 1.4 },          // 期待の人数（base×場所×時間帯）に対して
  buzzBoost: 100, popBoost: 50,                // 観客×(1+話題度/buzzBoost)×(1+人気度/popBoost)
  perDay: 2,                                   // ショー（ミニライブ・劇場）は1日2回まで（乱戦の劇場は別。2026-12-02 作者の決定）
  repeat: [1, 0.5, 0.25],                      // 同じ日に何度も開くと、客が飽きる：話題度・人気度の伸び×（1回目・2回目・3回目以降）（2026-12-02 作者の決定）
  goods: { moneyBuzz: 50, mana: [8, 14], manaBuzz: 100 }, // ライブの後の物販：売上×(1+話題度/moneyBuzz)／魔力×(1+話題度/manaBuzz)
  // ② 乱戦を劇場にする（ユーザーの決定：1日1回・魔力が重い）。決断で予約しておくと、その日の乱戦で開く
  melee: { mana: 45, ticket: 8, manaCap: 40, buzz: 15, pop: 4, bond: 4, npcSpare: 20, npcChance: 0.6 }, // 敵1騎から魔力 ticket を取る（合計 manaCap まで）。NPCは魔力に npcSpare の余裕がある時に npcChance で開く
  // 懐柔：英霊をスターとして認識した敵（観客になった敵・ライブの近くにいた敵）
  charm: { base: 0.08, perPop: 0.004, melee: 0.15, max: 0.6, rival: 0.3, near: { mini: 0.4, theater: 0.8 },
    frel: 8, allyPop: 60 },  // 友好度+frel。主人公の英霊なら、相手から休戦（人気度 allyPop 以上なら同盟）の申し出。NPCどうしは休戦
};

// 霊基の修復に専念する（2026-12-04 ユーザーの決定。DESIGN.md 123節）
export const REPAIR = {
  heal: 15,          // 1時間帯の回復（ふだんは+2、防衛・温存・睡眠は+6）
  cost: 4,           // 英霊の蓄えの消費（1時間帯。ふだんは1.5）
  workshopMul: 1.5,  // 拠点に陣地がある
  leyMul: 1.3,       // 霊地の上（陣地と重ならない。大きい方）
  maxDays: 2,        // 最長
  encounter: -0.1,   // 身を潜めて治す：ぶつかりにくい
  caughtFlee: 0.5,   // 見つかった時：逃げる成功率×
  caughtDef: 0.85,   // 見つかった時：最初の一合の守り×
  npc: { hpBelow: 0.4, chance: 0.6, manaTimes: 3 }, // 敵の陣営：霊基が4割を切り、近くに敵がいない時に使う
};
// すれ違い（2026-12-04 ユーザーの決定。DESIGN.md 124節）：同じ道を逆向きに通った2陣営は、道の途中で鉢合わせることがある
export const CROSSING = {
  base: 0.5,  // 道の種類の reinforce（大通り1.3・橋1.1・山道0.6・海路0.3）に掛ける。鉢合わせたあと、いつもの遭遇の判定（出会いやすさ）をする＝ふつうの半分
  max: 0.9,
};

// 指揮（戦術・連携。MASTER_SYSTEM_DRAFT 第3節・DESIGN.md 147節・2026-12-06 作者OK）
//   段階0〜4。マスターが生きていて、英霊と一緒にいる時だけ効く（後衛でも効く）。両方4で実際の強さ約+17%（2割の内側）
export const COMMAND = {
  atkPer: 0.02,      // 戦術：攻撃 +2%/段
  retreatPer: 0.05,  // 戦術：退く成功 +5%/段（戦いの中・接触を避ける・乱戦の離脱）
  dmgPer: 0.02,      // 連携：受ける被害 −2%/段
  npPer: 0.03,       // 連携：宝具の威力 +3%/段
  ambushSeeAt: 3,    // 戦術3以上：相手の奇襲を半分の確率で見抜く
  ambushSee: 0.5,
  tacticsRoles: ['軍人', '冒険家', 'アウトロー', '公務員'], // 戦術+1 の職業
  linkTier: { 破綻: 0, 反目: 0, 冷淡: 0, 協調: 1, 信頼: 2, 絆: 3 },
  togetherAt: 4,     // 共に戦った回数（修行は0.5回＝案A）がこれ以上で 連携+1
  trainTogether: 0.5,
  // 戦い方の新しい選択肢（MASTER_SYSTEM_DRAFT 3-3・MASTER_TEXT_DRAFT E）。need＝戦術・連携の段階の条件
  tac: {
    陣形: { need: { tactics: 2 }, atk: 0.97, dmg: 0.9 },              // 被害×0.9・攻撃×0.97
    癖読み: { need: { tactics: 3 }, atk1: 0.95, atkAfter: 1.08 },     // 1ラウンド目×0.95、2ラウンド目から×1.08
    息合わせ: { need: { link: 2 }, rounds: 2, mul: 1.1, mana: 10 },   // 最初の2ラウンド 宝具とスキル×1.1・マスターの魔力10
    見せかけ: { need: { tactics: 2, link: 1 }, rounds: 2, dmg: 0.85 }, // 誘い込んで迎え撃つ：最初の2ラウンド 被害×0.85。相手も同じなら空振り（2026-12-07 作者）
  },
  npcUse: 0.5,       // NPC（と戦闘が「自動」の主人公）が、使える時に新しい戦い方を選ぶ割合
};
