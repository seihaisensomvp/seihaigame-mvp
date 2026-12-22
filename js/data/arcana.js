// =============================================================
// arcana.js（データ）— 大アルカナ22枚の定義表（実装計画 P3）
//   聖杯戦争の始まりに、シード付きの乱数で22枚から3枚を選ぶ。選ばれたカードは
//   プレイヤーには見えない「この聖杯戦争の運命」として、展開に色を付ける。
//   no：カードの番号 ／ name：名前 ／ key：カードの意味（短く）
//   summary：この聖杯戦争で起きること（デバッグ表示・図鑑に出す）
//   target：効果の向かう先（抽選の後、陣営や場所を決める）
//     'npc'      … NPCの陣営を1つ
//     'npc2'     … NPCの陣営を2つ（別々）
//     'npcClass' … キャスター／アーチャー／アサシンのNPC陣営を1つ（いなければ誰か）
//     'area'     … 霊地のある場所を1つ
//     'player'   … 主人公の陣営
//   group：'addFaction' は陣営を足すカード（一度に1枚まで）
//   excludes：一緒に選ばないカード（両方向に効く）
//   impl：効果の入り具合（'flag'＝今はフラグと記録だけ。無ければ効果が入っている。効果の数値は ARCANA_FX）
//   omen：図鑑・幕引きで読む、短い一文（物語として読める文。数字は出さない）
//   omenMiss：効果が形にならなかった周回の幕引きの文（core/arcana.js の MISSED で判定）
// =============================================================

export const ARCANA_RULES = {
  hand: 3,            // 最初に選ぶ枚数
  wheelExtra: 2,      // 10 運命の輪が出た時に足す枚数（運命の輪は連鎖しない）
  addFactionMax: 1,   // 陣営を足すカードの上限
  distinctTargets: ['star', 'moon', 'sun'], // この3枚は、同じ陣営を対象にしない（18 月と19 太陽は必ず別）
  forceSlots: 3,      // ≡ メニューの「検証」で強制指定できる枚数
};

export const ARCANA = [
  { no: 0, id: 'fool', name: '愚者', key: '未完成・はじまり', target: null, excludes: ['devil'],
    summary: '聖杯そのものが不完全。満ちきらない器では、叶う願いは一つだけ', // 2026-12-05：開発メモ（フラグ名・P5）が図鑑に出ていたので、遊ぶ人向けの文に
    omen: '器はまだ満ちていなかった。それでも、誰もがその杯に手を伸ばした。' },
  { no: 1, id: 'magician', name: '魔術師', key: '技・意志', target: 'npc',
    summary: '1つの陣営のマスターが、魔術協会から送り込まれた精鋭（魔術の練度+1・最大魔力+20・使い魔+1・協会の資料で2陣営の手がかり）',
    omen: '一人の魔術師が、組織の威信を背負ってこの街に来ていた。' },
  { no: 2, id: 'priestess', name: '女教皇', key: '秘密・知恵', target: null,
    summary: '小聖杯（聖杯の器）を宿したホムンクルスの少女が、どこかの陣営に連れられている。英霊が脱落するたびに弱っていく（救う道もある）', // 2026-12-14 作者OK（ARCANA_DRAFT 第5節）
    omen: '白い少女が、誰にも知られず聖杯の重みを抱えていた。' },
  { no: 3, id: 'empress', name: '女帝', key: '豊穣・母性', target: null,
    summary: '女性のマスターが多く選ばれる',
    omen: 'この戦いでは、令呪を宿した手の多くが女のものだった。' },
  { no: 4, id: 'emperor', name: '皇帝', key: '支配・秩序', target: 'npc',
    summary: '1つの陣営が土地の古い家（御三家）として、街を強く押さえている（霊地2つ・陣地・毎朝の噂・ほかの陣営から友好度−5）',
    omen: '街の古い家が、この儀式を自分のものだと信じて疑わなかった。' },
  { no: 5, id: 'hierophant', name: '教皇', key: '教え・権威', target: null, excludes: ['hermit'], // 隠れた陣営が2つにならないように（2026-12-13 作者）
    summary: '監督役が初めから、英霊を1騎隠し持つマスターとして参加している（裏の顔は「裏マスター」か「聖杯狙い」。必ず裏で動く）', // 2026-12-13 作者OK（前は「主を失った英霊が出れば、すぐに拾う」）
    omen: '中立を誓ったはずの者の手にも、赤い刻印が隠されていた。',
    omenMiss: '中立を誓ったはずの者は、赤い刻印を手にする機を、ついに得られなかった。' }, // 裏で契約できなかった周回
  { no: 6, id: 'lovers', name: '恋人', key: '絆・選択', target: 'player',
    summary: '主人公の陣営に、同行者が付く',
    omen: '主の傍らには、もう一人、並んで歩く者がいた。' },
  { no: 7, id: 'chariot', name: '戦車', key: '前進・勝利', target: 'npc',
    summary: '1つの陣営が初めから強く、ほかの陣営から敵視される',
    omen: 'ひときわ強い陣営があり、誰もがまずそこを恐れた。' },
  { no: 8, id: 'strength', name: '力', key: '力・制御', target: 'area',
    summary: '霊脈が暴走する。前兆の後、1か所に大きな被害',
    omen: '地の底の霊脈が、抑えきれずに唸りを上げていた。' },
  { no: 9, id: 'hermit', name: '隠者', key: '内省・孤独', target: null, group: 'addFaction', excludes: ['hierophant'],
    summary: '身を隠した陣営が、もう1つ加わる（偵察で見つかるか、表の陣営が残り3つになると姿を現す）', // 2026-12-13 作者OK（ARCANA_DRAFT 第1節）
    omen: '誰にも数えられていない英霊が、街の外れで息を潜めていた。' },
  { no: 10, id: 'wheel', name: '運命の輪', key: '転機・巡り', target: null,
    summary: '運命が大きく巡る。ほかのカードが2枚増える',
    omen: '運命の輪は、いつもより多く回った。' },
  { no: 11, id: 'justice', name: '正義', key: '均衡・裁き', target: 'npcClass',
    summary: 'キャスター／アーチャー／アサシンの1陣営が、勝つことに貪欲（策謀・暗殺・単独行動）',
    omen: '影から刃を研ぐ陣営が、勝利だけを正しいと信じていた。' },
  { no: 12, id: 'hanged', name: '吊るされた男', key: '試練・献身', target: 'npc2',
    summary: '2つの陣営が、初めから固い同盟を結んでいる',
    omen: '二つの陣営は、戦いが始まる前から手を結んでいた。' },
  { no: 13, id: 'death', name: '死神', key: '終わり・変化', target: 'npc',
    summary: '1つの陣営が、一般人を狙う凶事を起こす',
    omen: '街のどこかで、人知れず人が消え始めていた。' },
  { no: 14, id: 'temperance', name: '節制', key: '調和・節度', target: null,
    summary: '毎日、どこか1か所の霊地が1段階弱まる',
    omen: '街の霊地は、日を追うごとに少しずつ痩せていった。' },
  { no: 15, id: 'devil', name: '悪魔', key: '誘惑・束縛', target: null, excludes: ['fool'],
    summary: '聖杯が汚染されている。願いはねじれた形で叶い、結末が変わる（聖杯を壊す道もある）', // 2026-12-05：同上
    omen: '杯の底には、黒い泥が溜まっていた。' },
  { no: 16, id: 'tower', name: '塔', key: '崩壊・災い', target: 'player',
    summary: '主人公の縁者が狙われる',
    omen: '主の大切な誰かに、災いの影が伸びていた。' },
  { no: 17, id: 'star', name: '星', key: '希望・縁', target: 'npc',
    summary: '1つの陣営のマスターが、主人公の親族',
    omen: '敵の中に、同じ血を分けた者がいた。' },
  { no: 18, id: 'moon', name: '月', key: '不安・迷い', target: 'npc',
    summary: '1つの陣営が、主人公と激しく敵対している',
    omen: '初めから、こちらを憎む陣営があった。' },
  { no: 19, id: 'sun', name: '太陽', key: '成功・友', target: 'npc',
    summary: '1つの陣営が、初めから主人公と同盟している',
    omen: '初めから、肩を並べてくれる陣営があった。' },
  { no: 20, id: 'judgement', name: '審判', key: '裁き・目覚め', target: null,
    summary: '聖杯みずからが裁定者（ルーラー）を呼ぶ。NPCの1騎がルーラーに入れ替わる（主人公がルーラーなら、その英霊が裁定者）',
    omen: '聖杯みずからが、裁定者を呼んでいた。' }, // 2026-12-02 作者の決定：もとの案（敗れた英霊の再臨・8騎目）から、枠の入れ替えに（ruler.js）
  { no: 21, id: 'world', name: '世界', key: '完成・到達', target: null,
    summary: '聖杯の歪みが、本来は選ばれないはずのエクストラクラスの霊基を、1騎の英霊に与える', // 2026-12-14 作者（ARCANA_DRAFT 第6節。陣営は増えないので addFaction から外した）
    omen: '席のひとつに、本来ありえない霊基が座っていた。' },
];

/**
 * カードの効果の数値（実装計画 P3-2）。式の中に生の数を書かず、ここで調整する。
 */
export const ARCANA_FX = {
  empress: { femaleChance: 0.6 },                       // NPCのマスターが男に決まった時、女に変える確率
  lovers: { romanceChance: 0.6 },                       // 同行者が恋愛関係になる確率（残りは運命「相棒」と同じ抽選）
  chariot: { hpMul: 1.2, powerMul: 1.1, frel: -15 },    // 霊基・強さ重み、ほかの全陣営との友好度
  strength: { dayMin: 2, dayMax: 4, slot: '夕', sHpFrac: 0.25, mHpFrac: 0.2, disturb: 5 }, // 霊脈の暴走：前日の朝に前兆、当日の夕方に暴走
  hermit: { revealAlive: 3, findChance: 0.5, findPolicies: ['偵察', '気配探り', '痕跡調査'], omenDay: 2 }, // 隠者：表の陣営がこの数以下で姿を現す・同じ場所を探った時に見つける確率
  justice: { policyMul: { 暗躍: 2, 暗殺: 2, 狙撃: 1.5, 攻勢: 1.3, 交渉: 0.4, 温存: 0.6 } },
  hanged: { frel: 45, betrayMul: 0.3 },                 // 同盟の友好度（下限）、裏切りにくさ
  death: { chance: 0.45, mana: 30, disturb: 2, fromDay: 1 }, // 夜ごとの凶事の確率・得る魔力・騒乱度
  temperance: { fromDay: 2 },                           // この日の朝から、毎朝1か所の霊地が1段階弱まる
  tower: { threatMul: 2.5, playerWeight: 3 },           // 縁者を狙う確率×・主人公の縁者が選ばれる重み×
  star: { tie: '血縁', knownChance: 0.5 },
  moon: { tie: '宿怨', frel: -50 },
  sun: { frel: 42 },
  magician: { magic: 1, magicMax: 5.5, mana: 20, fam: 1, files: 2, filesAmount: 1.2 }, // 協会の精鋭：練度・最大魔力・使い魔・協会の資料（手がかり）
  emperor: { leylines: 2, fort: 1, rumor: 0.8, frel: -5 },           // 土地の古い家：霊地・陣地・毎朝の噂（1陣営の手がかり）・ほかの陣営からの友好度                                    // 初めから同盟（友好度の下限。40以上なら同盟が更新される）
};

/** 効果の文（物語として読む文。数字は detail（計算根拠）にだけ書く） */
export const ARCANA_FX_TALK = {
  fool: '召喚の手応えが、どこか浅かった。聖杯の器が、まだ満ちきっていないような――。',
  devil: '{Am}の手の甲で、令呪が一瞬だけ黒く疼いた。気のせいだと思うことにした。',
  chariot: '街に、妙な噂が流れている。ひときわ強大な英霊が呼ばれた――{cls}の英霊だ、と。',
  magician: '魔術協会が、この街に精鋭を送り込んだらしい。――組織の威信を背負った魔術師が、どこかの陣営にいる。',
  emperor: 'この街には、古くから土地を押さえてきた家がある。その家は、今回の儀式も自分たちのものだと信じて疑わない。',
  sun: '{B}の主、{Bm}とは、聖杯戦争が始まる前から手を結んでいた。少なくとも今は、背中を預けられる。',
  lovers: '{Am}の傍らには、いつも{P}がいる。この戦いでも、それは変わらなかった。',
  strengthOmen: '地の底から、低い唸りが響いた。{loc}のあたりの霊脈が、抑えきれずに荒れている。',
  strengthBurst: '{loc}で、霊脈が弾けた。噴き上がった魔力の奔流が、辺り一帯を薙ぎ払う。',
  strengthHit: '{A}も、その奔流に呑まれた。',
  temperance: '{loc}の霊地の気配が、また少し痩せた。',
  deathRumor: '{loc}で、人が消えたという噂が流れている。昨夜も、また一人。',
  deathOverseer: '監督役{O}から通達。「街で一般人の失踪が続いている。魂喰いを行う陣営は、聖杯戦争の掟を破っている」',
};

export const ARCANA_BY_ID = Object.fromEntries(ARCANA.map((c) => [c.id, c]));

/** 表示用：「XIII 死神」のようなローマ数字 */
export const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];

/** 幕引きでカードを明かす時の文 */
export const ARCANA_TALK = {
  reveal: 'この聖杯戦争の運命を形づくっていたのは、{n}枚のカードだった。',
  card: '{roman}「{name}」――{omen}',
};

/** 9 隠者の文（ARCANA_DRAFT 1-2。2026-12-13 作者OK。③は作者の指示で「名簿」を外した） */
export const HERMIT_TEXT = {
  omen1: '夜明け前、霊地のひとつで魔力の流れが途切れていた。誰の陣地でもない場所だった。',
  omen2: '数えた英霊の気配が、ひとつ多い。どの陣営にも当てはまらない影が、街の外れに沈んでいる。',
  foundByPlayer: '{loc}の奥に、誰もいないはずの結界があった。中で、見たことのない{cls}がこちらを見ていた。',
  revealed: '{loc}から、今まで誰も数えていなかった{cls}が姿を現した。この戦いには、初めからもう一つ席があった。',
};
