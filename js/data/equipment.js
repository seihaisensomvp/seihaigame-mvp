// =============================================================
// equipment.js — 装備品（ID・レアリティ・タグで管理）と、作成のレシピ
//   枠：武器1・防具1・礼装2・道具袋（消耗品など、最大6）
//   効果（すべて任意）：
//     atk        マスターの攻撃力（介入・前衛・マスター戦）
//     spirit     英霊への「通り具合」＋（霊体に効く武器）
//     human      人間（マスター戦）への攻撃＋
//     guard      マスターが受けるダメージ×（小さいほど硬い）
//     survive    英霊に狙われた時の生存率＋
//     prof       練度への上乗せ { ambush, observe, scheme, magic, terrain, body }
//     manaMax / regen  マスターの最大魔力／時間帯ごとの魔力回復
//     familiar   放てる使い魔の数＋
//     retreat    撤退のしやすさ＋
//     use        消耗品として使った時の効果 { mana, heal, svHeal, smoke, flash }
// =============================================================
export const RARITY = {
  N: { label: '並', color: '#a9b3c8', weight: 50 },
  R: { label: '良品', color: '#6fc3ff', weight: 30 },
  SR: { label: '逸品', color: '#c58bff', weight: 14 },
  SSR: { label: '秘宝', color: '#ffcf5a', weight: 5 },
  EX: { label: '伝説', color: '#ff7a6b', weight: 1 },
};
export const SLOTS_EQ = { 武器: 1, 防具: 1, 礼装: 2 };
/**
 * 同行者に持たせた装備の効き方（core/compGear.js）。同行者は武器・防具・礼装を1つずつ持てる
 *   武器：見張り＋（攻撃1につき0.02、最大0.04）／防具：狙われた時の被弾率×守り・負傷の離脱−2フェイズ
 *   礼装：観察→見張り・推理、隠密→目立ちやすさ−、使い魔→推理、加護（生存）・撤退→被弾率−
 */
export const COMP_GEAR = {
  watchPerAtk: 0.02, watchCap: 0.04, watchPerObserve: 0.06,
  riskPerSurvive: 2, surviveCap: 0.3, riskPerRetreat: 1.5, riskMin: 0.03,
  visPerAmbush: 0.05, intelPerObserve: 0.2, intelPerFamiliar: 0.1, intelPerScheme: 0.1,
  injuryArmor: 2, injuryMin: 2,
};
export const BAG_MAX = 6;

export const ITEMS = {
  // ---------- 武器 ----------
  knife: { name: '護身用のナイフ', slot: '武器', rarity: 'N', tags: ['近接'], fx: { atk: 0.8 }, desc: '気休め程度だが、無いよりはいい。' },
  pipe: { name: '鉄パイプ', slot: '武器', rarity: 'N', tags: ['近接', '鈍器'], fx: { atk: 1.0 }, desc: '路地裏で拾った、ただの鉄の棒。' },
  pistol: { name: '自動拳銃', slot: '武器', rarity: 'R', tags: ['銃'], fx: { atk: 1.2, human: 2.0 }, desc: '人間には致命的。英霊には豆鉄砲。' },
  shotgun: { name: '散弾銃', slot: '武器', rarity: 'SR', tags: ['銃'], fx: { atk: 1.8, human: 3.0, guard: 1.05 }, desc: '至近距離なら、人間はまず立っていられない。' },
  kokuken: { name: '黒鍵', slot: '武器', rarity: 'SR', tags: ['投擲', '霊体特効', '概念礼装'], fx: { atk: 1.5, spirit: 0.12 }, desc: '教会の代行者が用いる投擲剣。霊的な存在に対して効果を発揮する。' },
  enchantedBlade: { name: '魔力を通した刀', slot: '武器', rarity: 'SR', tags: ['近接', '魔術', '霊体特効'], fx: { atk: 2.0, spirit: 0.08 }, desc: '刃に魔力を通し、霊体にも届くようにした一振り。' },
  combatKnife: { name: 'コンバットナイフ', slot: '武器', rarity: 'R', tags: ['近接'], fx: { atk: 1.2, human: 1.0 }, desc: '刃の厚い軍用ナイフ。扱い慣れた者の手では、十分に凶器になる。' },
  rifle: { name: '狙撃銃', slot: '武器', rarity: 'SR', tags: ['銃', '遠距離'], fx: { atk: 1.5, human: 3.5 }, desc: '遠くから人間を確実に仕留める。英霊には、やはり豆鉄砲。' },
  blessedBlade: { name: '洗礼を受けた長剣', slot: '武器', rarity: 'SR', tags: ['近接', '霊体特効', '概念礼装'], fx: { atk: 1.8, spirit: 0.1 }, desc: '洗礼を施された長剣。霊的な存在を斬るために鍛えられた。' },
  runeDaggers: { name: 'ルーンを刻んだ短剣', slot: '武器', rarity: 'SR', tags: ['投擲', '魔術', '霊体特効'], fx: { atk: 1.3, spirit: 0.1, prof: { magic: 0.2 } }, desc: '刃にルーンを刻んだ投擲用の短剣。魔術の媒介にもなる。' },
  staff: { name: '魔術師の杖', slot: '武器', rarity: 'R', tags: ['魔術'], fx: { atk: 0.6, prof: { magic: 0.4 } }, desc: '魔術の発動を助ける、樫の杖。' },
  // 武器を増やした（実装計画 P1-4 ②・DESIGN.md 76節）。タグ：近接・射撃（銃・遠距離）・投擲・魔術
  bokken: { name: '木刀', slot: '武器', rarity: 'N', tags: ['近接', '鈍器'], fx: { atk: 1.1 }, desc: '道場で使い込まれた樫の木刀。素人が振っても、それなりに痛い。' },
  baton: { name: '特殊警棒', slot: '武器', rarity: 'N', tags: ['近接', '鈍器'], fx: { atk: 0.9, human: 0.5 }, desc: '伸縮式の金属の警棒。持ち歩いても目立たない。' },
  spear: { name: '手槍', slot: '武器', rarity: 'R', tags: ['近接', '長柄'], fx: { atk: 1.5, guard: 0.97 }, desc: '短めの槍。間合いが長く、相手を寄せつけにくい。' },
  katana: { name: '日本刀', slot: '武器', rarity: 'SR', tags: ['近接', '刀剣'], fx: { atk: 2.1, human: 1.0 }, desc: '本物の真剣。人を斬るには十分すぎるが、英霊の霊体には届かない。' },
  revolver: { name: '回転式拳銃', slot: '武器', rarity: 'R', tags: ['銃'], fx: { atk: 1.3, human: 2.2 }, desc: '弾数は少ないが、故障しにくい。' },
  crossbow: { name: 'クロスボウ', slot: '武器', rarity: 'R', tags: ['射撃', '遠距離'], fx: { atk: 1.4, human: 1.5 }, desc: '音もなく矢を放つ。夜の狩りに向いている。' },
  throwingKnives: { name: '投げナイフの束', slot: '武器', rarity: 'R', tags: ['投擲'], fx: { atk: 1.1, human: 1.2, prof: { ambush: 0.2 } }, desc: '腰のベルトに差した細身のナイフ。物陰からでも投げられる。' },
  talismans: { name: '呪符の束', slot: '武器', rarity: 'R', tags: ['投擲', '魔術', '霊体特効'], fx: { atk: 1.0, spirit: 0.06, prof: { magic: 0.1 } }, desc: '魔力を込めた紙の符。投げつければ、霊体にも小さく傷を残す。' },
  gandRing: { name: '呪いの指輪', slot: '武器', rarity: 'R', tags: ['魔術', '射撃'], fx: { atk: 1.2, human: 0.8, prof: { magic: 0.2 } }, desc: '指先から呪いの弾を撃ち出すための指輪。当たった人間は、しばらく体調を崩す。' },
  grimoire: { name: '古い魔導書', slot: '武器', rarity: 'SR', tags: ['魔術'], fx: { atk: 0.8, spirit: 0.05, prof: { magic: 0.6 } }, desc: '先人の術式が書き込まれた魔導書。読み解けば、魔術の腕が上がる。' },
  heroForged: { name: '英霊謹製の短刀', slot: '武器', rarity: 'SSR', tags: ['近接', '霊体特効', '英霊製'], fx: { atk: 3.0, spirit: 0.18 }, desc: '英霊がマスターのために鍛えた一振り。神秘を宿し、英霊にすら傷をつける。' },
  // ---------- 防具 ----------
  stabVest: { name: '防刃ベスト', slot: '防具', rarity: 'N', tags: ['防御'], fx: { guard: 0.9 }, desc: '服の下に着込める薄手のベスト。' },
  bulletVest: { name: '防弾チョッキ', slot: '防具', rarity: 'R', tags: ['防御'], fx: { guard: 0.82, survive: 0.04 }, desc: '重いが、命には代えられない。' },
  wardCoat: { name: '魔術防護の外套', slot: '防具', rarity: 'SR', tags: ['防御', '魔術'], fx: { guard: 0.72, survive: 0.08 }, desc: '裏地に防護の術式を縫い込んだ外套。' },
  blessedArmor: { name: '加護を受けた胴着', slot: '防具', rarity: 'SSR', tags: ['防御', '英霊製'], fx: { guard: 0.6, survive: 0.12 }, desc: '英霊が加護を与えた胴着。主の身を、一度ならず守るだろう。' },
  // ---------- 礼装 ----------
  scopeCrystal: { name: '遠見の水晶', slot: '礼装', rarity: 'SR', tags: ['魔術', '情報'], fx: { prof: { observe: 0.5 } }, desc: '覗き込めば、遠くのものが見える。' },
  familiarCatalyst: { name: '使い魔の触媒', slot: '礼装', rarity: 'R', tags: ['魔術', '情報'], fx: { familiar: 1 }, desc: '使い魔を一体余分に維持できる。' },
  hidingCharm: { name: '隠蔽の護符', slot: '礼装', rarity: 'R', tags: ['隠密'], fx: { prof: { ambush: 0.4 } }, desc: '持ち主の気配を薄くする護符。' },
  manaRing: { name: '魔力炉の指輪', slot: '礼装', rarity: 'SSR', tags: ['魔術', '魔力'], fx: { regen: 3, manaMax: 20 }, desc: '指輪の中で魔力が静かに巡っている。' },
  luckyCharm: { name: '古いお守り', slot: '礼装', rarity: 'N', tags: ['加護'], fx: { survive: 0.03 }, desc: '誰かにもらった、色あせたお守り。' },
  cameo: { name: 'カエサルのカメオ', slot: '礼装', rarity: 'SR', tags: ['加護', '英霊製', '対魔力'], fx: { guard: 0.9, survive: 0.06, retreat: 0.04 }, desc: '星の英霊の横顔が浮き彫りにされた貴石。身に着けていると低ランクの対魔力が宿り、幸運を呼び込む。' },
  intaglio: { name: 'カエサルのインタリオ', slot: '礼装', rarity: 'SR', tags: ['加護', '英霊製', '対魔力'], fx: { guard: 0.92, survive: 0.05, prof: { scheme: 0.3 } }, desc: '横顔を沈み彫りにした印章。押せば、星の名のもとに交渉の席が整う。わずかな対魔力も宿る。' },
  smokeCloak: { name: '霧の外套留め', slot: '礼装', rarity: 'R', tags: ['隠密', '撤退'], fx: { retreat: 0.08 }, desc: '身に着けると、逃げ足が少しだけ軽くなる。' },
  // ---------- 消耗品（道具袋） ----------
  jewel: { name: '魔力を溜めた宝石', slot: '道具', rarity: 'R', tags: ['魔力', '消耗品'], fx: { use: { mana: 30 } }, desc: '溜めておいた魔力を、一度だけ取り出せる。' },
  bigJewel: { name: '大粒の魔力結晶', slot: '道具', rarity: 'SR', tags: ['魔力', '消耗品'], fx: { use: { mana: 60, svMana: 30 } }, desc: '英霊の蓄えまで満たせるほどの魔力。' },
  medkit: { name: '救急セット', slot: '道具', rarity: 'N', tags: ['回復', '消耗品'], fx: { use: { heal: 12 } }, desc: '包帯と消毒薬。人間の傷にしか効かない。' },
  healCharm: { name: '治癒の符', slot: '道具', rarity: 'R', tags: ['回復', '魔術', '消耗品'], fx: { use: { heal: 25 } }, desc: '貼れば傷がふさがる、陰陽の符。' },
  spiritSalve: { name: '霊基の膏薬', slot: '道具', rarity: 'SR', tags: ['回復', '英霊', '消耗品'], fx: { use: { svHeal: 30 } }, desc: '英霊の霊基を繕う、特製の膏薬。' },
  smokeBomb: { name: '発煙弾', slot: '道具', rarity: 'N', tags: ['撤退', '消耗品'], fx: { use: { smoke: true } }, desc: '次の戦いで、退きやすくなる。' },
};

/** 作成のレシピ（作り手：magus＝魔術師のマスター／caster＝キャスターや道具作成の英霊／smith＝鍛冶・武具作成の英霊／crafter＝工作のパーク） */
//   alchemy＝作る腕+1の系統（錬金術・カバラ）のマスター。魔術の練度が低くても作れる簡単な品（作者 OK 12-22）
export const RECIPES = [
  { id: 'jewel', by: ['magus'], mana: 25, note: '魔力を宝石に溜めておく' },
  { id: 'healCharm', by: ['magus', 'caster', 'alchemy'], mana: 15, note: '治癒の符を書く' },
  { id: 'hidingCharm', by: ['magus', 'caster', 'alchemy'], mana: 15, note: '隠蔽の護符を作る' },
  { id: 'familiarCatalyst', by: ['magus', 'caster'], mana: 20, note: '使い魔の触媒を整える' },
  { id: 'scopeCrystal', by: ['caster'], mana: 30, note: '遠見の水晶を磨く' },
  { id: 'wardCoat', by: ['caster', 'crafter'], mana: 30, note: '防護の外套を仕立てる' },
  { id: 'bigJewel', by: ['caster'], mana: 45, note: '大粒の魔力結晶を練る' },
  { id: 'spiritSalve', by: ['caster'], mana: 35, note: '霊基の膏薬を調合する' },
  { id: 'enchantedBlade', by: ['smith', 'caster'], mana: 30, note: '刃に魔力を通す' },
  { id: 'heroForged', by: ['smith'], mana: 50, note: '主のための一振りを鍛える' },
  { id: 'blessedArmor', by: ['smith', 'caster'], mana: 50, note: '主に加護の胴着を与える' },
  { id: 'talismans', by: ['magus', 'caster'], mana: 20, note: '呪符を書きためる' },
  { id: 'gandRing', by: ['magus'], mana: 25, note: '呪いを撃つ指輪を仕上げる' },
  { id: 'grimoire', by: ['caster'], mana: 35, note: '術式を魔導書に書き起こす' },
  { id: 'katana', by: ['smith'], mana: 30, note: '真剣を打つ' },
  { id: 'spear', by: ['smith', 'crafter'], mana: 10, note: '手槍をこしらえる' },
  { id: 'smokeBomb', by: ['crafter'], mana: 0, note: '発煙弾をこしらえる' },
  { id: 'stabVest', by: ['crafter'], mana: 0, note: '防刃ベストを補強する' },
];

/** 調達（買い付け・伝手）で手に入りうるもの */
export const PROCURE = ['knife', 'pipe', 'pistol', 'stabVest', 'bulletVest', 'medkit', 'smokeBomb', 'luckyCharm', 'jewel', 'shotgun', 'kokuken', 'bokken', 'baton', 'revolver', 'crossbow', 'throwingKnives', 'spear', 'katana'];

export const EQ_TALK = {
  start: '{Am}の持ち物：{items}',
  giveComp: [{ t: '{Am}は{item}を{C}に手渡した。「持っていて。……何かあった時のために」' }, { t: '{C}は{item}を受け取ると、確かめるように握りしめた。' }],
  takeComp: [{ t: '{C}から{item}を返してもらった。「大事に使ってね」' }, { t: '{Am}は{C}から{item}を受け取った。まだ、少しだけ温かかった。' }],
  craftMaster: [{ t: '{Am}は机に向かい、夜更けまで作業を続けた。――{item}が出来上がった。{great}' }],
  craftServant: [{ t: '{A}が手を動かすと、見る間に{item}が形を成した。「主よ、持っておけ」{great}' }],
  forge: [{ t: '鎚の音が響く。{A}は黙々と鉄を打ち、やがて一振りを{Am}に差し出した。――{item}。{great}' }],
  procure: [{ t: '{Am}は伝手を頼って、{item}を手に入れた。' }],
  use: [{ t: '{Am}は{item}を使った。' }],
  great: '――会心の出来だ！',
};
