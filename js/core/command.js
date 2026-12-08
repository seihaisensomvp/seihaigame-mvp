// =============================================================
// command.js — マスターの指揮（戦術・連携）。MASTER_SYSTEM_DRAFT 第3節・DESIGN.md 147節
//   戦術：練度（策謀・観察の高い方）から。E・D＝0／C＝1／B＝2／A＝3／A+＝4。職業が合えば+1。兵法を授かると+1（案C）
//   連携：絆の段階から（冷淡以下0／協調1／信頼2／絆3）。共に戦った回数（修行は0.5回）が4以上で+1
//   効き目：戦術＝攻撃+2%/段・退く成功+5%/段／連携＝被害−2%/段・宝具+3%/段
// =============================================================
import { COMMAND as C } from '../data/rules.js';
import { bondTier } from './bond.js';

const clamp4 = (v) => Math.max(0, Math.min(4, v));
/** 指揮が効くか（マスターが生きていて、英霊と一緒にいる） */
export const commandActive = (f) => !!f && f.masterAlive !== false && !f.split && !!f.master?.prof;

export function tacticsLv(f) {
  const p = f?.master?.prof; if (!p) return 0;
  const v = Math.max(p.scheme || 0, p.observe || 0);
  const base = Math.max(0, Math.floor(v) - 2);
  const role = (f.master.sheet?.extraRoles || []).some((r) => C.tacticsRoles.includes(r)) ? 1 : 0;
  return clamp4(base + role + (f.tacticsGift ? 1 : 0));
}
export const togetherCount = (f) => (f?.record?.battles || 0) + (f?.trainCount || 0) * C.trainTogether;
export function linkLv(f) {
  if (!f?.master) return 0;
  const t = C.linkTier[bondTier(f.bond ?? 0)] ?? 0;
  return clamp4(t + (togetherCount(f) >= C.togetherAt ? 1 : 0));
}
/** 戦いの倍率（combatMul に掛ける） */
export const cmdAtk = (f) => (commandActive(f) ? 1 + C.atkPer * tacticsLv(f) : 1);
/** 守りの割り算（大きいほど被害が減る）：被害×(1−2%×連携) */
export const cmdDef = (f) => (commandActive(f) ? 1 / (1 - C.dmgPer * linkLv(f)) : 1);
export const cmdNp = (f) => (commandActive(f) ? 1 + C.npPer * linkLv(f) : 1);
export const cmdRetreat = (f) => (commandActive(f) ? C.retreatPer * tacticsLv(f) : 0);
/** 戦術3以上：相手の奇襲を見抜くか */
export const seesAmbush = (state, f) => commandActive(f) && tacticsLv(f) >= C.ambushSeeAt && state.rng.chance(C.ambushSee);

export const dots = (n) => '●'.repeat(n) + '○'.repeat(4 - n);
/** 連携が上がったら、主人公にだけ1行（時間帯の始めに確かめる）。初めての時は案内を添える */
export function linkCheck(state, api) {
  for (const f of state.factions) {
    if (!f.alive || !f.master) continue;
    const now = linkLv(f);
    if (f._linkSeen === undefined) { f._linkSeen = now; continue; }
    if (now > f._linkSeen && f.id === state.playerId) {
      const first = !state._linkTipShown; state._linkTipShown = true;
      api.log(state, 'growth', `${f.master.name}と${api.S(f)}の呼吸が、また少し合ってきた。（連携 ${dots(now)}）`, first ? '（連携は、絆と共に戦った回数で育つ。陣営ページで見られる）' : `共に戦った回数 ${togetherCount(f)}`, { factions: [f.id] });
    }
    f._linkSeen = now;
  }
}

// =============================================================
// 戦い方の新しい選択肢（陣形・癖・息・見せかけ）。MASTER_SYSTEM_DRAFT 3-3・MASTER_TEXT_DRAFT E/F
//   一騎打ち（resolveBattle）の間だけ効く。state._cmdTac[陣営id] = { key }。戦いの終わりに tacClear で消す
// =============================================================
export const CMD_TACTICS = ['陣形', '癖読み', '息合わせ', '見せかけ'];
const SV = (f) => `{{S:${f.id}}}`;
/** その戦い方を選べるか（戦術・連携の段階・魔力） */
export function tacOk(f, key) {
  const t = C.tac[key]; if (!t || !commandActive(f)) return false;
  if ((t.need.tactics || 0) > tacticsLv(f) || (t.need.link || 0) > linkLv(f)) return false;
  return !(t.mana && (f.mana || 0) < t.mana);
}
export const tacOptions = (f) => CMD_TACTICS.filter((k) => tacOk(f, k));
const curTac = (state, f) => state?._cmdTac?.[f?.id];
const tacOn = (state, f, key) => curTac(state, f)?.key === key && commandActive(f);
export const tacKey = (state, f) => (commandActive(f) ? curTac(state, f)?.key || null : null);

/** 攻撃の倍率（combatMul の攻め手に掛ける） */
export function tacAtk(state, f) {
  if (tacOn(state, f, '陣形')) return C.tac.陣形.atk;
  if (tacOn(state, f, '癖読み')) return (state._round || 1) <= 1 ? C.tac.癖読み.atk1 : C.tac.癖読み.atkAfter;
  return 1;
}
/** 守りの割り算（combatMul の守り手に掛ける）：陣形＝被害×0.9 */
export const tacDef = (state, f) => (tacOn(state, f, '陣形') ? 1 / C.tac.陣形.dmg : feintOn(state, f) ? 1 / C.tac.見せかけ.dmg : 1);
/** 退くと見せかける：最初の2ラウンド、相手が同じ手でなければ効く */
const feintOn = (state, f) => tacOn(state, f, '見せかけ') && !curTac(state, f).mirror && (state._round || 1) <= C.tac.見せかけ.rounds;
/** 息を合わせる：最初の2ラウンド、宝具とスキル×1.1 */
export const tacBreath = (state, f) => (tacOn(state, f, '息合わせ') && (state._round || 1) <= C.tac.息合わせ.rounds ? C.tac.息合わせ.mul : 1);

/** 戦いの始め：戦い方を決めて、見得を切る。key＝主人公が選んだもの（null なら自動で選ぶか決める） */
export function tacBegin(state, f, foe, key, auto, api) {
  state._cmdTac ||= {}; delete state._cmdTac[f.id];
  if (!key && auto) { const o = tacOptions(f); if (o.length && state.rng.chance(C.npcUse)) key = state.rng.pick(o); }
  if (!key || !tacOk(f, key)) return;
  state._cmdTac[f.id] = { key };
  const mirror = key === '見せかけ' && curTac(state, foe)?.key === '見せかけ'; // 相手も同じ手：互いに追わず、空振り
  if (mirror) { state._cmdTac[f.id].mirror = true; state._cmdTac[foe.id].mirror = true; }
  const t = C.tac[key];
  if (t.mana) f.mana = Math.round(Math.max(0, f.mana - t.mana) * 100) / 100;
  const me = f.id === state.playerId;
  const note = `指揮（戦術${tacticsLv(f)}・連携${linkLv(f)}）：${TAC_NOTE[key]}`;
  if (me) {
    if (key === '陣形') api.log(state, 'speech', `${f.master.name}：「${SV(f)}、前に出すぎるな。――この形で受ける」`, note, { factions: [f.id] });
    else if (key === '癖読み') api.log(state, 'speech', `${f.master.name}：「まだ仕掛けるな。……あいつの癖を見る」`, note, { factions: [f.id] });
    else if (key === '息合わせ') api.log(state, 'narr', `――${SV(f)}は、振り返らずに頷いた。`, `${note} ／ 魔力−${t.mana}（残${f.mana}）`, { factions: [f.id] });
    else if (key === '見せかけ') api.log(state, 'speech', `${f.master.name}：「下がれ、${SV(f)}！　――と見せて、だ」`, note, { factions: [f.id] });
  } else {
    api.log(state, 'narr', `${f.master.name}の陣営は、〈${TAC_NAME[key]}〉で臨んだ。`, note, { factions: [f.id, foe.id] });
    if (foe.id === state.playerId) { // 見た分だけ、陣営ページに「指揮：戦術 n以上（見た）」
      const s = (f.cmdSeen ||= { tactics: 0, link: 0 });
      s.tactics = Math.max(s.tactics, t.need.tactics || 0); s.link = Math.max(s.link, t.need.link || 0);
    }
  }  if (mirror) api.log(state, 'narr', '互いに退き、互いに追わない。――間合いだけが開き、誘いはどちらにも届かなかった。', '退くと見せかける：相手も同じ手なので空振り', { factions: [f.id, foe.id] });
}
const TAC_NAME = { 陣形: '陣形を組んで迎え撃つ', 癖読み: '敵の癖を読んでから攻める', 息合わせ: '息を合わせる', 見せかけ: '退くと見せかける' };
const TAC_NOTE = {
  陣形: '陣形――被害×0.9・攻撃×0.97',
  癖読み: '敵の癖を読む――1ラウンド目は攻撃×0.95、2ラウンド目から×1.08',
  息合わせ: '息を合わせる――最初の2ラウンド、宝具とスキル×1.1',
  見せかけ: '退くと見せかける――最初の2ラウンド、被害×0.85（相手も同じ手なら空振り）',
};

/** 陣形・退くと見せかける：被害を受けた最初の1度だけ、効いた文（主人公の英霊） */
export function tacGuardHit(state, def, atk, api) {
  const x = curTac(state, def);
  if (!x || x.logged || !commandActive(def) || def.id !== state.playerId) return;
  if (x.key === '見せかけ' && feintOn(state, def)) { x.logged = true; api.log(state, 'narr', `――追ってきた${SV(atk)}を、${SV(def)}は誘い込んだ場所で迎え撃った。踏み込みが鈍い。`, `退くと見せかける：被害×${C.tac.見せかけ.dmg}（${C.tac.見せかけ.rounds}ラウンド目まで）`, { factions: [def.id, atk.id] }); return; }
  if (x.key !== '陣形') return;
  x.logged = true;
  api.log(state, 'narr', `――${SV(atk)}の一撃は、組まれた陣の角に逸らされた。`, `陣形：被害×${C.tac.陣形.dmg}`, { factions: [def.id, atk.id] });
}
/** ラウンドの終わり：敵の癖を読む（1ラウンド目の終わりに癖をつかみ、2ラウンド目から攻める） */
export function tacRoundEnd(state, round, fs, api) {
  if (round !== 1) return;
  for (const f of fs) {
    if (!tacOn(state, f, '癖読み') || f.id !== state.playerId || !f.alive || f.sHp <= 0) continue;
    const foe = fs.find((y) => y !== f);
    api.log(state, 'narr', `${f.master.name}の目が、${SV(foe)}の踏み込みの癖を捉えた。`, '', { factions: [f.id, foe.id] });
    api.log(state, 'speech', `${f.master.name}：「今だ、${SV(f)}。――右が甘い」`, `敵の癖を読む：2ラウンド目から攻撃×${C.tac.癖読み.atkAfter}`, { factions: [f.id] });
  }
}
export const tacClear = (state) => { state._cmdTac = null; };
