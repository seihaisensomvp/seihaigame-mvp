// =============================================================
// skillFx.js — スキルの効果を「系統」で判定する／宝具の使い分け
//   鯖鱒wikiの英霊は「魔力放出（星光）」「一番星のカリスマ」「出演続行」のように
//   独自の名前を持つので、名前の一部（系統）で効果を決める。
//   ・魔力放出系：本気を出すと、魔力が攻撃に大きく乗る（ふだんは使わない）
//   ・カリスマ系：攻撃・防御が少し上がる
//   ・直感／心眼系：受けるダメージが少し減る
//   ・続行系（戦闘続行・出演続行・不屈…）：倒れても一度（Aランク以上は二度）踏みとどまる
//   ・宝具が複数あれば、ふだんは1つ目、追い詰められた時・決戦・主の命令では最もランクの高い「奥の手」
// =============================================================
const FAMILY = {
  release: /魔力放出|鬼種の魔/, // 鬼種の魔：天性の魔・怪力・カリスマ・魔力放出の複合（150節）
  charisma: /カリスマ|蔵知の司書|鬼種の魔/, // 蔵知の司書（カッサンドロス）：軍略・カリスマ系の複合
  intuition: /直感|心眼/,
  endure: /続行|不屈|不死身/,
  reset: /仕切り直し|パニックカット/, // 戦いから離脱する力：撤退しやすい（ランク×4%）
  empire: /帝国継承/,   // 国家規模の戦闘続行（ペルディッカス）：自分は聖杯戦争で一度、同盟・共闘の相手も一度だけ踏みとどまる
  sowa: /^宗和の心得/,  // 相手の心眼・直感・見切りをランク分打ち消す（150節）
};
import { sealSkillMul } from './sealBoost.js';
import { tacBreath } from './command.js'; // 息を合わせる：スキル×1.1
import { pactOf } from './bond.js';
export const SKILL_FX = {
  releasePerRank: 0.12,   // 魔力放出：攻撃に「魔力×ランク×これ」を上乗せ（A・魔力EXで+4.2）
  releaseMana: 0.5,       // 魔力放出中は、通常攻撃の魔力消費が1.5倍
  seriousHp: 0.7,         // 霊基がこれを下回ったら本気
  seriousPower: 0.95,     // 相手の強さが自分のこれ倍以上なら、最初から本気
  charismaPerRank: 0.01,  // カリスマ：攻撃・防御×(1+ランク×これ)
  intuitionPerRank: 0.03, // 直感・心眼：受けるダメージ×(1−ランク×これ)
  endureHp: 0.15,         // 続行：踏みとどまった時の霊基（最大の割合）
  trumpHp: 0.4,           // 奥の手：霊基がこれを下回ったら
  trumpCost: 1.3,         // 奥の手の魔力消費（ふだんの宝具の何倍か）
  trumpPower: 1.15,       // 相手の強さがこれ倍以上なら、奥の手を切る
  fortGuard: 0.9,         // 不撓不屈で踏みとどまった後、次の時間帯まで受けるダメージ×これ
};
// 拘束具の宝具（ペルディッカスの装甲）：装甲を着ている間だけ、スキルのランクが上がる（宝具効果.拘束.スキル: 不撓不屈=A, 帝国継承=A）
const RV = { EX: 6, A: 5, B: 4, C: 3, D: 2, E: 1 };
export function boundSkills(s) {
  if (!s || s._released) return null;
  const src = [].concat(s.npEffect?.拘束?.スキル || []).join(',');
  if (!src) return null;
  const out = [];
  for (const x of src.split(/[,、，]/)) { const m = x.trim().match(/^(.+?)[=＝](EX|[A-E])$/); if (m) out.push([m[1].trim(), RV[m[2]]]); }
  return out.length ? out : null;
}
/** スキルの実効ランク（装甲で上がる分を含む） */
export const skillValue = (s, k) => { const b = boundSkills(s)?.find(([n]) => k.name.startsWith(n)); return b ? Math.max(k.value || 0, b[1]) : (k.value || 0); };
// 複合スキル（鬼種の魔など）：内包するスキルの効きは、設定のランクではなく「スキル内訳」で個別に決める（DESIGN 150節・作者の方針 2026-12-09）
//   例）スキル内訳.鬼種の魔: 天性の魔=A, 怪力=C, カリスマ=D, 魔力放出=C ／ 書いていない内包スキルは、複合スキルのランクのまま
export const COMPOSITE = { 鬼種の魔: ['天性の魔', '怪力', 'カリスマ', '魔力放出'], 酒豪: ['精神汚染', '血濡れの蛮勇', '傍若無人'] }; // 酒豪：張飛（作者 2026-12-10。DESIGN 153節）
const PART_OF_FAMILY = { release: '魔力放出', charisma: 'カリスマ' };
const rv = (t) => { const m = String(t || '').toUpperCase().match(/(EX|[A-E])(\+*)/); return m ? RV[m[1]] + m[2].length * 0.5 : null; };
/** 複合スキル k の内包スキル part の効き（ランクの値） */
export function partValue(s, k, part) {
  const comp = Object.keys(COMPOSITE).find((c) => k.name.startsWith(c));
  if (!comp) return null;
  const src = [].concat(s?.skillParts?.[comp] || []).join(',');
  const hit = src.split(/[,、，]/).map((x) => x.trim()).find((x) => x.startsWith(part));
  const v = hit ? rv(hit.slice(part.length).replace(/^[=＝:：\s]+/, '')) : null;
  return v ?? skillValue(s, k);
}
/** 内包スキルも含めた、あるスキル名のいちばん高い効き（怪力・天性の魔など。signature.js から） */
export function partRank(f, re, part) {
  const s = f?.servant; if (!s) return 0;
  return Math.max(0, ...(s.skills || []).map((k) => (re.test(k.name) && !Object.keys(COMPOSITE).some((c) => k.name.startsWith(c)) ? (k.value || 0) : COMPOSITE[Object.keys(COMPOSITE).find((c) => k.name.startsWith(c))]?.includes(part) ? partValue(s, k, part) : 0)));
}
const rankOf = (s, re, fam) => Math.max(0, ...(s.skills || []).filter((k) => re.test(k.name)).map((k) => (PART_OF_FAMILY[fam] && Object.keys(COMPOSITE).some((c) => k.name.startsWith(c)) ? partValue(s, k, PART_OF_FAMILY[fam]) : skillValue(s, k))));
export const skillRank = (f, fam) => rankOf(f.servant, FAMILY[fam], fam);

/** 本気かどうか（魔力放出を使う） */
export function isSerious(state, atk, def) {
  if (atk.sHp / atk.sMaxHp < SKILL_FX.seriousHp) return true;
  if (def.sc.power.value >= atk.sc.power.value * SKILL_FX.seriousPower) return true;
  if (state.factions.filter((f) => f.alive && !f.hidden).length <= 3) return true;
  return atk.id === state.playerId && def.id === state.duelTarget;
}

/** 建国の相（劉備）：王を見つけられず、自らが王となる星。相手のカリスマ系の上乗せを打ち消す */
export const hasFounding = (f) => (f?.servant?.skills || []).some((k) => /^建国の相/.test(k.name));
/** 通常攻撃の攻撃値（魔力放出・カリスマ）。最初に本気を出した時だけ演出を返す */
export function attackValue(state, atk, def, used) {
  let v = atk.sc.combat.atk;
  const notes = [];
  const rel = skillRank(atk, 'release');
  let first = false;
  if (rel && isSerious(state, atk, def)) {
    const add = (atk.servant.stats.mag || 0) * rel * SKILL_FX.releasePerRank * sealSkillMul(state, atk) * tacBreath(state, atk); // 令呪の強化：スキル×1.2
    v += add; notes.push(`魔力放出+${Math.round(add * 10) / 10}`);
    if (!used[atk.id].release) { used[atk.id].release = true; first = true; }
  }
  const ch = hasFounding(def) ? 0 : skillRank(atk, 'charisma'); // 建国の相：相手のカリスマを打ち消す
  if (ch) { const cm = 1 + ch * SKILL_FX.charismaPerRank * sealSkillMul(state, atk) * tacBreath(state, atk); v *= cm; notes.push(`カリスマ×${Math.round(cm * 100) / 100}`); } // 令呪の強化：スキル×1.2
  return { value: Math.round(v * 100) / 100, notes, first, releasing: !!used[atk.id].release && rel > 0 };
}
/** 受ける側の軽減（カリスマ・直感／心眼） */
export function defenseMul(def, atk = null) {
  const ch = hasFounding(atk) ? 0 : skillRank(def, 'charisma'); const it = Math.max(0, skillRank(def, 'intuition') - (atk ? skillRank(atk, 'sowa') : 0)); // 建国の相：相手のカリスマを打ち消す／宗和の心得：心眼・直感を打ち消す
  return (1 - it * SKILL_FX.intuitionPerRank) / (1 + ch * SKILL_FX.charismaPerRank);
}

/** 宝具の選択：ふだんは1つ目。追い詰められた・決戦・明らかな格上なら最もランクの高い「奥の手」（主の命令でも、ふだんは1つ目） */
export function pickNP(state, atk, def, ordered) {
  const passive = String([].concat(atk.servant.npEffect?.常在 || [], atk.servant.npEffect?.使わない || []).join(',')).split(/[,、，]/).map((x) => x.trim()).filter(Boolean); // 常に効いている宝具・本人が使わない宝具（劉備の桃園結議）は「放たない」
  let list = (atk.servant.noblePhantasms || []).filter((n) => n && n.name && !passive.some((x) => n.name.includes(x)));
  const cornered = atk.sHp / atk.sMaxHp < SKILL_FX.trumpHp;
  const decisive = (atk.id === state.playerId && def.id === state.duelTarget) || state.factions.filter((f) => f.alive && !f.hidden).length <= 2;
  const outmatched = def.sc.power.value >= atk.sc.power.value * SKILL_FX.trumpPower; // 明らかな格上
  // 一度きりの切り札（宝具効果.切り札）：転機で開くまで使えない。開いた後も、追い詰められた時・決戦・格上・主の命令の時だけ。一度放てば失われる
  const card = one(atk.servant.npEffect?.切り札);
  if (card) {
    const cardNP = list.find((n) => n.name.includes(card));
    const open = !!atk.turn?.trumpOpen && !atk.trumpUsed && !atk.servant._released;
    list = list.filter((n) => !n.name.includes(card));
    if (cardNP && open && (cornered || decisive || outmatched || ordered)) return { np: cardNP, trump: true, card: true };
  }
  // 追い詰められた時だけ使う宝具（宝具効果.追い詰められた時だけ。バーナム：興行師は宝具で殴りたがらない）
  const reluct = one(atk.servant.npEffect?.追い詰められた時だけ);
  if (reluct && !(cornered || decisive || ordered)) list = list.filter((n) => !n.name.includes(reluct));
  if (!list.length) return { np: null, trump: false };
  if (list.length === 1) return { np: list[0], trump: false };
  // ふだん撃つ宝具が決まっている英霊（宝具効果.ふだん。関羽＝青龍偃月刀）：いざという時は、もう一方を奥の手に
  const usualName = one(atk.servant.npEffect?.ふだん);
  const usual = usualName && list.find((n) => n.name.includes(usualName));
  if (usual) {
    const other = list.find((n) => n !== usual);
    return (cornered || decisive || outmatched || atk.awakened) && other ? { np: other, trump: true } : { np: usual, trump: false };
  }
  const best = list.reduce((x, y) => ((y.value || 0) > (x.value || 0) ? y : x), list[0]);
  if (best === list[0]) return { np: list[0], trump: false };
  if (atk.awakened) return { np: best, trump: true }; // 覚醒中は真価を現す
  return cornered || decisive || outmatched ? { np: best, trump: true } : { np: list[0], trump: false };
}

/** 踏みとどまりのカットイン（主人公の英霊・主人公と戦う相手だけ） */
export const endureCutin = (state, f, name, api) => api.cutin?.(state, f, 'endure', name, f.id === state.playerId ? '――まだ、倒れない' : '――敵は、まだ倒れない') || {};
/** 続行系：霊基が尽きても踏みとどまる。踏みとどまったら true */
export function endure(state, f, api) {
  if (!f.alive || f.sHp > 0) return false;
  const r = skillRank(f, 'endure');
  const max = r >= 5 ? 2 : 1;
  f.endured = f.endured || 0;
  if (!r || f.endured >= max) return empireEndure(state, f, api);
  f.endured++;
  f.sHp = Math.max(1, Math.round(f.sMaxHp * SKILL_FX.endureHp));
  const sk = f.servant.skills.find((k) => FAMILY.endure.test(k.name));
  const own = f.servant.dialogueParts?.共通?.続行;
  const line = own?.length ? `{{S:${f.id}}}：${state.rng.pick(own)}` : `{{S:${f.id}}}は倒れない。霊基が砕けかけてもなお、立ち上がった。`;
  const fort = /不撓不屈/.test(sk?.name || ''); // 不撓不屈：耐久が一時的に上がる（次の時間帯まで受けるダメージ×0.9）
  if (fort) f.fortUntil = state.phaseIndex + 1;
  api.log(state, 'climax', line, `${sk?.name || '戦闘続行'}：霊基${f.sHp}で踏みとどまった（残り${max - f.endured}回）${fort ? `／耐久が上がる：次の時間帯まで受けるダメージ×${SKILL_FX.fortGuard}` : ''}`, { factions: [f.id], important: true, ...endureCutin(state, f, sk?.name || '戦闘続行', api) });
  return true;
}
/** 不撓不屈で踏みとどまった後の守り */
export const fortGuard = (state, def) => ((def?.fortUntil ?? -1) >= state.phaseIndex ? SKILL_FX.fortGuard : 1);
/** 帝国継承：自分は聖杯戦争で一度。同盟・共闘している陣営の英霊も、聖杯戦争で一度だけ踏みとどまる */
export const EMPIRE = { selfHp: [0.15, 0.2], allyHp: [0.1, 0.15] }; // [ランクB以下, ランクA以上]
function empireEndure(state, f, api) {
  const r = skillRank(f, 'empire');
  if (r && !f.empireSelf) {
    f.empireSelf = true;
    f.sHp = Math.max(1, Math.round(f.sMaxHp * EMPIRE.selfHp[r >= 5 ? 1 : 0]));
    api.log(state, 'climax', `{{S:${f.id}}}は倒れない。――背に、共に駆けた者たちの声がある。託された帝国は砕けても、繋いだ志はまだここにある。`, `帝国継承：霊基${f.sHp}で踏みとどまった（聖杯戦争で一度）`, { factions: [f.id], important: true, ...endureCutin(state, f, '帝国継承', api) });
    return true;
  }
  if (f.empireAid) return false;
  const g = state.factions.find((x) => x !== f && x.alive && x.sHp > 0 && skillRank(x, 'empire') && ['同盟', '共闘'].includes(pactOf(state, x, f)?.type));
  if (!g) return false;
  f.empireAid = true;
  f.sHp = Math.max(1, Math.round(f.sMaxHp * EMPIRE.allyHp[skillRank(g, 'empire') >= 5 ? 1 : 0]));
  api.log(state, 'climax', `{{S:${f.id}}}が膝をつきかけた、その時。遠くで、盟を結んだ{{S:${g.id}}}の槍が鳴った。――まだ倒れるな、と。`, `帝国継承（${g.master.name}の英霊から）：霊基${f.sHp}で踏みとどまった（同盟・共闘の相手。聖杯戦争で一度）`, { factions: [f.id, g.id], important: true, ...endureCutin(state, f, '帝国継承', api) });
  return true;
}

// =============================================================
// 場を作る宝具（固有結界・結界宝具・対陣宝具）
//   固有結界：その戦いの間だけ世界を塗り替える（使い手の攻撃×1.2）
//   結界・対陣・陣地型：そのエリアにしばらく残り、使い手は有利（攻撃×1.1・被ダメ×0.9）。
//     データの「宝具の場.追加タグ／除くタグ」で地形を変え、「宝具の場.誓約: 殺さない」で、その場では命を奪えない。
// =============================================================
export const FIELD = { marbleMul: 1.2, atkMul: 1.1, defMul: 0.9, slots: 4 };
const one = (v) => (Array.isArray(v) ? v[0] : v) || '';
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => String(x).split(/[,、，]/)).map((x) => x.trim()).filter(Boolean);
export function fieldKind(np) {
  const t = `${np.type} ${np.desc}`;
  if (/固有結界/.test(t)) return 'marble';
  if (/結界|対陣|陣地|劇場|領域|心象風景|観照圏|聖域|興行/.test(t)) return 'field'; // 興行（バーナムのサーカス）
  return null;
}
const active = (state, a) => a.field && a.field.until >= state.phaseIndex && state.factions.find((f) => f.id === a.field.owner)?.alive;
/** 宝具を使った時：場を作る */
export function deployField(state, atk, area, np, used, api) {
  const kind = fieldKind(np); if (!kind) return;
  if (kind === 'marble') {
    used[atk.id].boost *= FIELD.marbleMul;
    api.log(state, 'climax', `――世界が塗り替わる。${area.name}は、${'{{S:' + atk.id + '}}'}の心象風景に呑み込まれた。（固有結界）`, `固有結界：この戦いの間、攻撃×${FIELD.marbleMul}`, { factions: [atk.id], important: true });
    if (!list(atk.servant.npField?.追加タグ).length) return; // 地形を塗り替える固有結界（例：森を再誕させる）は、場としても残る
  }
  const F = atk.servant.npField || {};
  if (F.宝具 && !list(F.宝具).some((x) => np.name.includes(x))) return; // 場を作る宝具を名前で指定している時
  clearField(state, area);
  const slots = Math.round((Number(one(F.日数)) || FIELD.slots / 4) * 4);
  const add = list(F.追加タグ); const del = list(F.除くタグ);
  const oath = list(F.誓約);
  area.field = { owner: atk.id, name: one(F.名前) || np.name, until: state.phaseIndex + slots, oath, orig: [...area.tags] };
  area.tags = [...new Set([...area.tags.filter((t) => !del.includes(t)), ...add])];
  const notes = [add.length ? `地形+${add.join('・')}` : '', del.length ? `地形−${del.join('・')}` : '', oath.length ? `誓約：${oath.join('・')}` : ''].filter(Boolean);
  api.log(state, 'climax', `『${area.field.name}』が${area.name}に展開された。この場所は、しばらく${'{{S:' + atk.id + '}}'}の支配下にある。`, `場の宝具：${slots}時間帯／使い手は攻撃×${FIELD.atkMul}・被ダメ×${FIELD.defMul}${notes.length ? `／${notes.join('／')}` : ''}`, { factions: [atk.id], important: true, area: area.id });
}
export function clearField(state, area) {
  if (!area.field) return;
  area.tags = area.field.orig; area.field = null;
}
/** 毎時間帯：期限切れ・使い手の脱落で場が消える */
export function tickFields(state, api) {
  for (const a of state.map.areas) {
    if (!a.field || active(state, a)) continue;
    const owner = state.factions.find((f) => f.id === a.field.owner);
    if (owner?.id === state.playerId || state.factions.some((f) => f.id === state.playerId && f.location === a.id)) api.log(state, 'narr', `${a.name}を覆っていた『${a.field.name}』が、静かにほどけて消えた。`, '場の宝具の終わり（地形が元に戻った）', { factions: [state.playerId], area: a.id });
    clearField(state, a);
  }
}
/** 戦闘での補正（使い手の攻撃×／受けるダメージ×） */
export function fieldAtk(state, area, f) { return active(state, area) && area.field.owner === f.id ? FIELD.atkMul : 1; }
export function fieldDef(state, area, f, atk) { return active(state, area) && area.field.owner === f.id && !breaksWards(atk) ? FIELD.defMul : 1; }
/** 誓約「殺さない」：その場では霊基も命も尽きない */
export function oathNonlethal(state, area) { return active(state, area) && area.field.oath.some((o) => /殺さない|血を流さない|不殺/.test(o)); }
export function applyOath(state, area, def, api) {
  if (def.sHp > 0 || !oathNonlethal(state, area)) return false;
  def.sHp = 1;
  api.log(state, 'narr', `致命の一撃は、寸前で止まった。――『${area.field.name}』の誓約が、この場での死を許さない。`, '誓約：殺さない（霊基1で踏みとどまる）', { factions: [def.id, area.field.owner] });
  return true;
}

// =============================================================
// 英霊固有（固有: ...）の戦闘効果
//   ガリア連合：同盟・共闘の相手や同行者がいるほど強くなる（1人につき攻撃+6%、最大3人）
//   ネメッソス：敵の陣地・結界による守りを打ち消す
// =============================================================
const hasU = (f, name) => (f?.servant?.uniques || []).some((u) => u.includes(name));
export function unionMul(state, f) {
  if (!hasU(f, '連合')) return { mul: 1, n: 0 };
  let n = state.factions.filter((o) => o !== f && o.alive && o.masterAlive && ['同盟', '共闘'].includes(pactOfLocal(state, f, o)?.type)).length;
  if (f.companion && f.companion.injured <= 0) n++;
  n = Math.min(3, n);
  return { mul: 1 + n * 0.06, n };
}
export const breaksWards = (f) => hasU(f, 'ネメッソス') || hasU(f, '陣地破り');
function pactOfLocal(state, a, b) {
  const k = [a.id, b.id].sort().join('|');
  const p = state.pacts?.[k] || Object.values(state.pacts || {}).find((x) => x.members.includes(a.id) && x.members.includes(b.id));
  if (!p || p.until < state.phaseIndex) return null;
  return p;
}

// ---------- 船の宝具・航海術・皇帝の使節（150節。signature.js から再公開。classActs.js・diplomacy.js から使う） ----------
const SHIP_RE = /船|艦|舟|帆/;
const sv1 = (f, re) => Math.max(0, ...(f?.servant?.skills || []).filter((k) => re.test(k.name)).map((k) => k.value || 0));
export const isShipNP = (np) => SHIP_RE.test(`${np?.name || ''}${np?.type || ''}${np?.desc || ''}`);
export const hasShipNP = (f) => (f?.servant?.noblePhantasms || []).some(isShipNP);
export const navRank = (f) => (hasShipNP(f) ? sv1(f, /^航海術/) : 0);
export const envoyBonus = (f) => { const r = sv1(f, /使節/); return r ? ['皇帝の使節', Math.round(r * 3)] : null; };

// ---------- 酒豪（張飛。DESIGN 153節）：循環を避けるため、絆と酒の部分はここに置く ----------
export const SK153 = { pollutionMul: { 1: 0.85, 2: 0.8, 3: 0.75, 4: 0.7, 5: 0.6, 6: 0.5 }, valorAtk: 0.0125, valorDef: 0.01, critPer: 0.016, critMul: 1.5, noFlee: 0.1, noFleeNpc: 0.5, sakeDays: 3, sakeBond: 2, grumpyBond: 0.8, grumpyWill: 5, npcSake: 0.5 };
export const flagOn = (f, key) => /^(はい|する|true|yes|○|〇)/i.test(String([].concat(f?.servant?.npEffect?.[key] || '')[0] || '').trim());
export const pollutionRank = (f) => partRank(f, /^精神汚染/, '精神汚染');
/** 精神汚染：絆の上がり幅が下がる。マスターも精神汚染なら下がらない。張飛は善のマスターなら下がらない（宝具効果.善の主には汚染が及ばない） */
export function pollutionBondMul(f) {
  const r = Math.round(pollutionRank(f)); if (!r) return 1;
  if (/精神汚染/.test(JSON.stringify([f.master?.traits, f.master?.tokugi, f.master?.ability, f.master?.memo]))) return 1;
  if (flagOn(f, '善の主には汚染が及ばない') && /善/.test(f.master?.alignment || '')) return 1;
  return SK153.pollutionMul[Math.min(6, r)] || 1;
}
/** 酒：酒が出た（お出かけ・食事） */
export function sakeDrunk(state, f, api) {
  if (!f || !(f.servant?.skills || []).some((k) => /^酒豪/.test(k.name))) return 0;
  const was = f._grumpy; f._sakeDay = state.turn; f._grumpy = false;
  if (was && api) api.log(state, 'narr', `{{S:${f.id}}}が杯を干し、豪快に笑った。――機嫌が直ったらしい。`, '酒豪：酒にありついた（不機嫌が直った）', { factions: [f.id] });
  return SK153.sakeBond;
}
export const grumpyBondMul = (f) => (f?._grumpy ? SK153.grumpyBond : 1);

// ---------- 毘沙門の加護（田村麻呂。DESIGN 154節）：幸運を内部で1ランク上として扱う・幸運が下がらない ----------
export const bishamon = (s) => (s?.skills || []).some((k) => /^毘沙門の加護/.test(k.name));
/** 判定に使う幸運（表示のランクは変えない） */
export const effLuk = (s, st = s?.combatStats || s?.stats) => (st?.luk || 0) + (bishamon(s) ? 1 : 0);

// ---------- 八幡の加護（与一。弓矢作成として働く。DESIGN 155節） ----------
export const SK155 = { arrowPer: 0.03, costPer: 0.05, npSnipeMul: 2.2, npSnipeRange: 3, npIntel: 1.2 };
export const hachimanRank = (f) => Math.max(0, ...(f?.servant?.skills || []).filter((k) => /^八幡の加護/.test(k.name)).map((k) => skillValue(f.servant, k)));
const ARROW_RE = /矢|弓/;
/** 矢を使う攻撃か：snipe＝狙撃／attack＝通常攻撃（アーチャーか出典タグに弓）／np＝宝具（説明に矢・弓） */
export function isArrow(f, kind, np = null) {
  if (kind === 'snipe') return true;
  if (kind === 'attack') return f?.servant?.class === 'アーチャー' || (f?.servant?.originTags || []).some((t) => ARROW_RE.test(t));
  return ARROW_RE.test(`${np?.name || ''}${np?.desc || ''}`);
}
/** 矢の攻撃の威力：×(1＋ランク×3%) */
export const arrowMul = (f, kind, np = null) => { const r = hachimanRank(f); return r && isArrow(f, kind, np) ? Math.round((1 + r * SK155.arrowPer) * 100) / 100 : 1; };
/** 狙撃の魔力：魔力で矢を作る ×(1−ランク×5%) */
export const arrowCostMul = (f) => { const r = hachimanRank(f); return r ? Math.round((1 - r * SK155.costPer) * 100) / 100 : 1; };
/** 宝具で狙撃（宝具効果.宝具で狙撃。与一だけ） */
export const canNpSnipe = (f) => flagOn(f, '宝具で狙撃');
