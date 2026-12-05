// =============================================================
// signature.js — データに書くだけで効く「英霊固有の仕組み」
//   特攻: ローマ=1.2           … そのタグ（出典・タグ・特性・名前のどこか）を持つ相手への攻撃×1.2
//   覚醒: 可能性の光            … 霊基が尽きた時に一度だけ踏みとどまり、能力が大幅に上がる。戦いの後に消滅する
//     覚醒.倍率: 1.6 ／ 覚醒.霊基: 0.6 ／ 覚醒.台詞: 「…」 ／ 覚醒.消滅: 「…」（消える時の台詞） ／ 覚醒.消滅しない: はい
//     覚醒.条件: 転機 … 転機で「覚醒:使える」の効果を得るまでは覚醒しない（関羽の「関聖帝君」）
//   召喚進言.森: 「…」          … 召喚した場所（拠点）がその地形なら、ここに陣地を構えるよう進言する
//                                   （隣のエリアがその地形なら、拠点を移して陣地を構えるよう進言する）
// =============================================================
import { registerChoice, queueDecision } from './choices.js';

const S = (f) => `{{S:${f.id}}}`;
const one = (v) => (Array.isArray(v) ? v[0] : v) || '';
const num = (v, d) => { const n = Number(String(one(v)).replace(/[^\d.]/g, '')); return n > 0 ? n : d; };
const pick = (state, v) => { const a = (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean); return a.length ? state.rng.pick(a) : ''; };
export const SIG = { slayerMul: 1.2, awakenMul: 1.6, awakenHp: 0.6, awakenGuard: 0.75 };

// ---------- 特攻 ----------
const targetText = (sv) => [sv.name, sv.class, sv.origin, ...(sv.originTags || []), ...(sv.traits || []), ...(sv.dexTags || []), ...(sv.affilTags || [])].join(' ');
/** 攻撃側の特攻が、相手に当てはまるか（{ mul, tag }） */
export function slayerOf(atk, def) {
  const list = atk?.servant?.slayer || []; if (!list.length || !def?.servant) return { mul: 1, tag: '' };
  const txt = targetText(def.servant);
  let best = { mul: 1, tag: '' };
  for (const e of list) {
    const [tag, m] = String(e).split(/[=＝:：]/).map((x) => x.trim());
    if (!tag || !txt.includes(tag)) continue;
    const mul = num(m, SIG.slayerMul);
    if (mul > best.mul) best = { mul, tag };
  }
  return best;
}
/** 戦闘での特攻の倍率。その戦いで初めて効いた時だけログを出す */
export function slayerMul(state, atk, def, used, api) {
  const sl = slayerOf(atk, def); if (sl.mul === 1) return 1;
  const u = used?.[atk.id];
  if (u && !u.slayer) {
    u.slayer = true;
    const own = atk.servant.dialogueParts?.共通?.特攻;
    const line = own?.length ? `${S(atk)}：${state.rng.pick(own)}` : `${S(atk)}の眼に、${sl.tag}への憎しみが燃え上がった。`;
    api.log(state, own?.length ? 'speech' : 'narr', line, `特攻（${sl.tag}）：攻撃×${sl.mul}`, { factions: [atk.id, def.id] });
  }
  return sl.mul;
}

// ---------- 覚醒 ----------
const hasAwaken = (f) => !!f?.servant?.awaken?.name;
/** 霊基が尽きた時：一度だけ覚醒して踏みとどまる。覚醒したら true */
// ---------- 交代人格（二心同体：ひとつの霊基に二人分の人格） ----------
//   交代人格: 鮑叔 ／ 交代人格.先: 管仲 ／ 交代人格.霊基: 0.5 ／ 交代人格.台詞: 「…」 ／ 交代人格.名乗り: 「…」（絆が「信頼」で初めて姿を見せる時）
//   霊基が尽きた時、一度だけ、もう一人の人格が表に出て戦い続ける（霊基が半分に戻る）。強くはならない。消えもしない。
const hasPersona = (f) => !!f?.servant?.persona?.name;
export function personaSwitch(state, f, api) {
  if (!hasPersona(f) || !f.alive || f.sHp > 0 || f.personaUsed) return false;
  const P = f.servant.persona; f.personaUsed = true; f.personaNow = P.name;
  f.sHp = Math.max(1, Math.round(f.sMaxHp * num(P.霊基, 0.5)));
  void one(P.先); // 先の人格の名前は、真名の手がかりになるので文には出さない
  const look = one(P.容姿);
  api.log(state, 'climax', `表に立っていた人格の意識が途切れる。――その瞬間、同じ霊基の奥で、もう一人が目を開いた。${look ? `面差しが変わる。${look}が、そこに立っていた。` : ''}${S(f)}は倒れない。`, `交代人格：もう一人の人格に交代（霊基 0→${f.sHp}）。一度だけ`, { factions: [f.id], important: true, ...(api.cutin?.(state, f, 'endure', '交代人格', f.id === state.playerId ? '――もう一人が、目を開く' : '――敵の英霊の奥で、もう一人が目を開く') || {}) });
  const line = pick(state, P.台詞);
  if (line) api.log(state, 'speech', `${S(f)}：${line}`, '交代した人格', { factions: [f.id] });
  return true;
}
export function awaken(state, f, api, used) {
  if (!hasAwaken(f)) return personaSwitch(state, f, api); // 覚醒を持たない英霊は、交代人格を確かめる
  if (!f.alive || f.sHp > 0 || f.awakenUsed) return false;
  if (!awakenOpen(f)) return false;
  const A = f.servant.awaken;
  f.awakenUsed = true; f.awakened = true;
  f.sHp = Math.max(1, Math.round(f.sMaxHp * num(A.霊基, SIG.awakenHp)));
  const mul = num(A.倍率, SIG.awakenMul);
  // 宝具の真価：この戦いでもう一度、魔力を使わずに（最もランクの高い）宝具を放つ
  if (f.servant.noblePhantasms?.length) { f.forceNP = true; if (used?.[f.id]) used[f.id].np = false; }
  const line = pick(state, A.台詞);
  // 倒れた → はずだった → 立ち上がる、の順に見せる（踏みとどまったことが分かるように）
  api.log(state, 'climax', `致命の一撃が、${S(f)}の霊基を砕いた。膝が落ち、輪郭がほどけていく。――英霊は、ここで消える。……はずだった。`, `霊基 0（脱落するはずだった）`, { factions: [f.id], important: true });
  api.log(state, 'climax', line ? `${S(f)}：${line}` : `――光が、${S(f)}の砕けた霊基を繋ぎ止めた。『${A.name}』。英霊は、その真価を現す。`,
    `覚醒『${A.name}』：霊基 0→${f.sHp}で踏みとどまった／攻撃×${mul}・宝具をもう一度（魔力不要）・受けるダメージ×${SIG.awakenGuard}${noFade(f) ? '' : '／この戦いの後に消滅する'}`, { factions: [f.id], important: true, ...(api.cutin?.(state, f, 'endure', A.name, f.id === state.playerId ? '――英霊は、その真価を現す' : '――敵の英霊が、真価を現す') || {}) });
  return true;
}
/** 覚醒.条件: 転機 … 転機の効果「覚醒:使える」（turn.js が f.turn.awakenOpen を立てる）を得るまでは覚醒しない */
export const awakenOpen = (f) => !/転機/.test(one(f?.servant?.awaken?.条件)) || !!f?.turn?.awakenOpen;
const noFade = (f) => /はい|する|true|yes/i.test(one(f.servant.awaken?.消滅しない));
// 変化：獣の特性を肉体に反映する（攻撃×(1＋ランク×2%)・受けるダメージ×(1−ランク×3%)）／怪力：攻撃×(1＋ランク×3%)
const skillR = (f, re) => Math.max(0, ...(f?.servant?.skills || []).filter((k) => re.test(k.name)).map((k) => k.value || 0));
export const bodyAtk = (f) => (1 + skillR(f, /^変化/) * 0.02) * (1 + skillR(f, /^怪力/) * 0.03);
export const bodyGuard = (f) => 1 - skillR(f, /^変化/) * 0.03;
export const awakenAtk = (f) => (f?.awakened ? num(f.servant.awaken.倍率, SIG.awakenMul) : f?.beast ? BEAST.atk : isBeastNP(f) ? BEAST.passive : 1) * bodyAtk(f); // 獣化の宝具の常在効果（獣の如き戦い方）・変化・怪力
export const awakenGuard = (f) => (f?.awakened ? SIG.awakenGuard : f?.beast ? BEAST.guard : 1) * bodyGuard(f);
/** 戦いの後：覚醒した英霊は消える。消えたら true（脱落の後始末は呼び出し側） */
export function awakenFade(state, f, api) {
  if (f?.beast && f.alive) { // 獣化の代償：戦いの結果に関わらず、霊基が崩壊する
    if (!state.factions.some((x) => x !== f && x.alive && !x.hidden)) { // 最後の一騎：崩れかけた霊基のまま、聖杯の前に立つ
      f.beast = false; f.beastLast = true;
      api.log(state, 'climax', `獣の咆哮が止んだ。崩れかけた霊基のまま、${S(f)}は聖杯の前に立っていた。――千の獣の影の奥から、少女の手が、そっと伸ばされる。`, '獣化の代償：霊基は崩れかけている。それでも、最後の一騎として聖杯に手が届いた', { factions: [f.id], important: true });
      return false;
    }
    if (f.id === state.playerId && f.masterAlive && (f.seals || 0) > 0 && !f.beastHoldAsked) { // 主人公：令呪で繋ぎ止められる
      f.beastHoldAsked = true; f.beast = false; f.beastPending = true; f.sHp = Math.max(1, Math.min(f.sHp, Math.round(f.sMaxHp * 0.1)));
      api.log(state, 'climax', `戦いが終わっても、${S(f)}は獣のままだった。限界を超えた霊基が、内側から軋み始める。――このままでは、崩れる。`, '獣化の代償：霊基が崩れかけている（令呪で繋ぎ止められる）', { factions: [f.id], important: true });
      queueDecision(state, { kind: 'beastHold' });
      return false;
    }
    f.beast = false; f.alive = false; f.sHp = 0; f.fadedByAwaken = true;
    api.log(state, 'climax', `戦いが終わっても、${S(f)}は獣のままだった。――やがて、限界を超えた霊基が内側から崩れ始める。千の獣の影がほどけ、その奥に、ほんの一瞬だけ少女の輪郭が見えた。`, `獣化『${f.servant.noblePhantasms?.[0]?.name || '宝具'}』の代償：戦いの後に霊基が崩壊した`, { factions: [f.id], important: true });
    return true;
  }
  if (!f?.awakened || !f.alive) return false;
  f.awakened = false;
  if (noFade(f)) return false;
  const line = pick(state, f.servant.awaken.消滅);
  f.alive = false; f.sHp = 0; f.killedBy = f.killedBy || null; f.fadedByAwaken = true;
  api.log(state, 'climax', line ? `${S(f)}：${line}` : `戦いが終わると、${S(f)}を包んでいた光はほどけていった。踏みとどまった霊基は、もう保たない。――英霊は、静かに座へ還った。`,
    `覚醒『${f.servant.awaken.name}』の代償：戦いの後に消滅`, { factions: [f.id], important: true });
  return true;
}

// ---------- 召喚進言 ----------
const advTags = (f) => Object.keys(f.servant.summonAdvice || {});
/** 召喚直後：召喚した場所（拠点）や隣が、進言の地形かどうか */
export function summonAdviceCheck(state, f, api) {
  const tags = advTags(f); if (!tags.length || !f.alive || !f.masterAlive) return;
  const home = state.map.byId[f.home];
  const here = tags.find((t) => home.tags.includes(t));
  let target = here ? home : null; let tag = here;
  if (!target) {
    for (const id of home.neighbors) { const a = state.map.byId[id]; const t = tags.find((x) => a.tags.includes(x)); if (t && !state.factions.some((o) => o.home === a.id)) { target = a; tag = t; break; } }
  }
  if (!target) return;
  if (f.id === state.playerId) { queueDecision(state, { kind: 'summonAdvice', area: target.id, tag }); return; }
  // NPC：マスターの多くは進言に従う
  if (state.rng.chance(0.7)) applyAdvice(state, f, target, false, api);
}
function applyAdvice(state, f, area, loud, api) {
  if (f.home !== area.id) { f.home = area.id; f.location = area.id; f.visited = [...new Set([...(f.visited || []), area.id])]; }
  f.workshop = true; f.fort = Math.max(1, f.fort || 0);
  if (loud) api.log(state, 'decision-done', `${f.master.name}は${area.name}に陣地を構えた。${S(f)}の得意とする地が、そのまま砦になる。`, `陣地：${area.name}（拠点の防御が上がり、魔力の回復が増える）`, { factions: [f.id], area: area.id });
}
registerChoice('summonAdvice', {
  build: (state, d, me) => {
    if (!me?.alive || !me.masterAlive) return null;
    const area = state.map.byId[d.area]; const line = pick(state, me.servant.summonAdvice[d.tag]);
    const moving = me.home !== area.id;
    return {
      title: '英霊の進言', speaker: me.id,
      text: `${line ? `${S(me)}：${line}` : `${S(me)}：「${area.name}――${d.tag}は、オレの戦場だ。ここに陣を張れ」`}${moving ? `（${area.name}は拠点の隣のエリア）` : ''}`,
      options: [
        { key: 'yes', label: moving ? `${area.name}に拠点を移し、陣地を構える` : 'ここに陣地を構える', desc: `陣地（工房）をすぐに作る。拠点の防御が上がり、魔力の回復が増える。${d.tag}は英霊の得意地形` },
        { key: 'no', label: '今はやめておく', desc: '進言を退ける（英霊は少し不満）' }],
    };
  },
  resolve: (state, d, key, api) => {
    const me = state.factions.find((f) => f.id === state.playerId);
    if (key === 'yes') { applyAdvice(state, me, state.map.byId[d.area], true, api); api.bondChange(state, me, 3, '進言を聞き入れてくれた', api); }
    else api.bondChange(state, me, -2, '進言を退けられた', api);
  },
});

// =============================================================
// ガイウス・マリウスで追加した仕組み
//   特攻: 生身の人間=1.5   … 「人間・生身・マスター」の特攻は、マスターを狙う時に効く（狙う確率・殺傷力×）
//   スキル「復讐者」       … 傷つくほど強くなる（攻撃×最大1.3）。乱戦で狙われやすい
//   固有: 在りし日の栄光   … 本気の時、攻撃×1.15。ただし攻撃のたびに自分の霊基が削れる（最大の3%）
//   宝具効果.継続ダメージ: 5% … 宝具が当たると、相手の霊基が毎ラウンド／その後しばらく毎時間帯削れる
//                               （陣地のある拠点や場の宝具の中なら半分。戦闘の外では霊基1で止まる）
// =============================================================
const HUMAN = /人間|生身|マスター|人類/;
/** マスターを狙う時の特攻倍率 */
export function humanSlayer(atk) {
  let m = 1;
  for (const e of atk?.servant?.slayer || []) { const [tag, v] = String(e).split(/[=＝:：]/).map((x) => x.trim()); if (tag && HUMAN.test(tag)) m = Math.max(m, num(v, 1.5)); }
  return m;
}
const AVENGER = /復讐者|アヴェンジャー/;
const skillRankOf = (f, re) => Math.max(0, ...(f?.servant?.skills || []).filter((k) => re.test(k.name)).map((k) => k.value || 0));
export const isAvenger = (f) => skillRankOf(f, AVENGER) > 0;
/** 復讐者：傷つくほど強くなる */
export function avengerMul(state, f, used, api) {
  const r = skillRankOf(f, AVENGER); if (!r) return 1;
  const mul = Math.round((1 + Math.min(0.3, (1 - f.sHp / f.sMaxHp) * 0.45)) * 100) / 100;
  const u = used?.[f.id];
  if (u && mul >= 1.1 && !u.avenger) {
    u.avenger = true;
    const own = f.servant.dialogueParts?.共通?.復讐者;
    api.log(state, own?.length ? 'speech' : 'narr', own?.length ? `${S(f)}：${state.rng.pick(own)}` : `傷を負うほどに、${S(f)}の殺気は膨れ上がっていく。向けられた敵意が、そのまま力に変わっている。`, `復讐者：傷つくほど強くなる（いま攻撃×${mul}）`, { factions: [f.id] });
  }
  return mul;
}
const hasUq = (f, name) => (f?.servant?.uniques || []).some((u) => u.includes(name)) || (f?.servant?.skills || []).some((k) => k.name.startsWith(name)); // 固有（マリウス）・スキル（ペルディッカス）
/** 在りし日の栄光：本気の時だけ攻撃×1.15、そのたびに自分の霊基が削れる */
export function gloryMul(state, atk, serious, used, api) {
  if (!serious || !hasUq(atk, '在りし日の栄光')) return 1;
  const cost = Math.max(1, Math.round(atk.sMaxHp * 0.03));
  atk.sHp = Math.max(1, atk.sHp - cost);
  const u = used?.[atk.id];
  if (u && !u.glory) {
    u.glory = true;
    const own = one(atk.servant.stage?.在りし日の栄光);
    api.log(state, 'narr', own ? own.replace(/\{S\}/g, S(atk)) : `${S(atk)}の腕が、ありえない膨らみ方をした。かつての栄光を呼び起こすたび、軋む霊核から血が噴く。`, `在りし日の栄光：攻撃×1.15／攻撃のたびに自分の霊基−${cost}`, { factions: [atk.id] });
  }
  return 1.15;
}
/** 宝具が当たった時：継続ダメージを残す */
export function applyBleed(state, atk, def, api) {
  const fx = atk.servant.npEffect || {}; const v = one(fx.継続ダメージ); if (!v || !def.alive) return;
  const per = num(v, 5) / 100;
  def.bleed = { per, until: state.phaseIndex + 4, by: atk.id };
  api.log(state, 'narr', `${S(def)}の霊核に、黒い傷が刻まれた。――それは癒えることなく、じわじわと霊基を蝕んでいく。`, `継続ダメージ：毎ラウンド・その後4時間帯、最大霊基の${Math.round(per * 100)}%（陣地・場の宝具の中なら半分）`, { factions: [def.id, atk.id] });
}
/** 継続ダメージ：inBattle なら毎ラウンド、そうでなければ毎時間帯（霊基1で止まる） */
export function tickBleed(state, f, api, inBattle) {
  tickPoison(state, f, api, inBattle); // 毒（蛇姫の契り）
  const b = f.bleed; if (!b || !f.alive) return;
  if (b.until < state.phaseIndex) { f.bleed = null; return; }
  const area = state.map.byId[f.location];
  const guarded = (f.workshop && f.location === f.home) || (area?.field && area.field.owner === f.id);
  const dmg = Math.max(1, Math.round(f.sMaxHp * b.per * (guarded ? 0.5 : 1) * (inBattle ? 1 : 0.6)));
  f.sHp = inBattle ? Math.max(0, f.sHp - dmg) : Math.max(1, f.sHp - dmg);
  if (inBattle || f.id === state.playerId) api.log(state, 'narr', `刻まれた黒い傷が疼く。${S(f)}の霊基が削れていく。`, `継続ダメージ −${dmg}${guarded ? '（守りの中なので半分）' : ''}／霊基${Math.round(f.sHp)}/${f.sMaxHp}`, { factions: [f.id], quiet: !inBattle });
}

// =============================================================
// 獣化の宝具（宝具効果.獣化）・狂化の偽装（偽装.*）・情報遮断（宝具効果.情報遮断）
//   獣化：真名解放で異形の獣に。攻撃×1.6・受けるダメージ×0.7・毎ラウンド霊基を回復・マスターの魔力を吸い上げる。
//         戦いの後、結果に関わらず霊基が崩壊する。だからAIは追い詰められた時か、最後の二騎の時しか使わない（主の命令なら使う）
//   偽装：狂化しているように見えて、本当は理性がある。主人公の陣営で絆が深まると、言葉を取り戻す
// =============================================================
export const BEAST = { atk: 1.8, guard: 0.6, regen: 0.2, manaDrain: 6, hpAt: 0.25, selfAt: 0.12, passive: 1.0 };
/** 窮地の智啓：危機を事前に察知して避ける（退きやすさ＋ランク×4%） */
// 窮地の智啓：自身やマスターの危機で、幸運を呼び込む。相手が己の破滅をも厭わない時（覚醒・獣化・誓いの決戦など）は効きが半分
const desperate = (foe) => !!foe && (foe.awakened || foe.beast || foe.personaUsed);
export const dangerSense = (f, foe) => (f?.servant?.skills || []).filter((k) => /窮地の智啓|危機察知/.test(k.name)).reduce((a, k) => Math.max(a, (k.value || 0) * 0.04), 0) * (desperate(foe) ? 0.5 : 1);
const yes = (v) => /はい|する|true|yes/i.test(one(v));
export const isBeastNP = (f) => yes(f?.servant?.npEffect?.獣化);
export function beastNpOk(state, f) {
  if (!isBeastNP(f)) return true;
  if (f.beastSpent) return false; // 令呪で繋ぎ止めた後は、二度と獣化できない
  if (f.forceNP) return true;
  const lastTwo = state.factions.filter((x) => x.alive && !x.hidden).length <= 2; // 最後の二騎：もう失うものはない
  if (f.id === state.playerId) return lastTwo || ((f.npOrder ?? -1) >= state.phaseIndex && (f.voiceFound || !f.servant.mask)) || f.sHp / f.sMaxHp < BEAST.selfAt; // 主人公の陣営：筆談で通じ合ってから主が命じた時・令呪・最後の二騎・本人がもう後がないと判断した時（自発的な解放）
  return lastTwo || f.sHp / f.sMaxHp < BEAST.hpAt; // NPC：追い詰められた時か、最後の二騎
}
export function beastTransform(state, f, api) {
  if (!isBeastNP(f) || f.beast || !f.alive) return;
  f.beast = true;
  api.log(state, 'climax', `${S(f)}の外套が、裂けるように膨れ上がった。千の獣の毛皮が肉を覆い、骨が軋む。――そこにいたのは、もはや人の形をしたものではなかった。`, `獣化：攻撃×${BEAST.atk}・受けるダメージ×${BEAST.guard}・毎ラウンド霊基${Math.round(BEAST.regen * 100)}%回復・マスターの魔力を吸い上げる／戦いの後に霊基が崩壊する`, { factions: [f.id], important: true });
}
/** 獣化中のラウンドの終わり：霊基の回復と、魔力の吸い上げ */
export function beastRound(state, f, api) {
  if (!f?.beast || !f.alive || f.sHp <= 0) return;
  const h = Math.round(f.sMaxHp * BEAST.regen); f.sHp = Math.min(f.sMaxHp, f.sHp + h);
  if (f.masterAlive) f.mana = Math.max(0, f.mana - BEAST.manaDrain);
  void api;
}
/** 言葉を失っているか（狂化。獣化中は偽装の英霊も） */
const masked = (f) => !!(f?.servant?.mask && Object.keys(f.servant.mask).length);
const battling = (state) => !!(state?._battling || state?._inMelee);
export const isMuteNow = (f, isBerserk, state) => !!f && (f.beast || (!f.voiceFound && isBerserk(f.servant)) || (masked(f) && yes(f.servant.mask.筆談) && battling(state))); // 戦いの最中は、手帳を使えない（外套を失って声を取り戻した後は別。転機 P5-2）
/** 筆談：偽装が解けても、外套を纏う限り声は出ない（偽装.筆談: はい） */
export const isWriterNow = (f, state) => !!f && !!f.voiceFound && !f.beast && !battling(state) && yes(f.servant?.mask?.筆談);
/** 狂化の偽装が剥がれる（主人公の陣営だけ）：絆が深まった時。善のマスターなら早い */
export function maskReveal(state, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  const M = f?.servant?.mask;
  if (!f?.alive || !f.masterAlive || f.voiceFound || !M || !Object.keys(M).length) return;
  const good = /善/.test(f.master.alignment || '');
  if (!((state.turn >= 2 && (f.bond || 0) >= 40) || (good && (f.bond || 0) >= 25))) return;
  f.voiceFound = true;
  const t = f.servant.tone;
  if (one(M.一人称)) t.firstPerson = one(M.一人称);
  if (one(M.二人称)) { t.secondPerson = one(M.二人称); t.secondPersons = [one(M.二人称)]; }
  if (one(M.語尾)) t.endings = one(M.語尾).split(/[|｜]/).map((x) => x.trim()).filter(Boolean);
  t.styleTags = one(M.口調) ? one(M.口調).split(/[,、]/).map((x) => x.trim()) : ['丁寧'];
  f.servant.traits = (f.servant.traits || []).filter((x) => !/狂化/.test(x)); // もう狂化して見えない（魔力の燃費は召喚時のまま）
  const writes = yes(M.筆談);
  api.log(state, 'narr', `${f.master.name}は、ふと思った。――この英霊は、本当に何も考えていないのだろうか。問いかけた声に、唸り声が止まる。フードの奥の瞳に、獣のものではない、確かな理性の色が灯った。${writes ? 'やがて外套の袖から、歪に長い指がそっと伸びて――小さな手帳とペンを差し出した。' : ''}`, `狂化（偽装）：このバーサーカーには、正常な理性があった（以後、${writes ? '筆談で' : ''}言葉を交わせる）`, { factions: [f.id], important: true });
  const line = pick(state, one(M.台詞).split(/[|｜]/).map((x) => x.trim()));
  if (line) api.log(state, 'speech', `${S(f)}：${line}`, '偽っていた狂化', { factions: [f.id], important: true });
}

/** 情報遮断の宝具：出会うたびに数える（観る側→観られる側）。intel.js が推理の進みを抑える */
export function concealMeet(state, a, b) {
  for (const [obs, tgt] of [[a, b], [b, a]]) {
    if (!yes(tgt?.servant?.npEffect?.情報遮断)) continue;
    const c = ((state.conceal ||= {})[obs.id] ||= {}); c[tgt.id] = (c[tgt.id] || 0) + 1;
  }
}

/** 情報遮断の宝具：姿をはっきりと認識させない――出会って間もない相手の攻撃は当たりにくい（1〜3度目の遭遇まで） */
export const CONCEAL_GUARD = [0.7, 0.7, 0.8, 0.9];
export function concealGuard(state, atk, def) {
  if (!yes(def?.servant?.npEffect?.情報遮断)) return 1;
  const n = state.conceal?.[atk.id]?.[def.id] || 0;
  return n < CONCEAL_GUARD.length ? CONCEAL_GUARD[n] : 1;
}

/** 令呪で、獣化して崩れかけた霊基を繋ぎ止める（主人公だけ。一度だけ） */
registerChoice('beastHold', {
  build: (state, d, me) => {
    if (!me?.alive || !me.beastPending) return null;
    return { title: '崩れかけた霊基', speaker: me.id,
      text: `獣の影が、ほどけかけている。${S(me)}の霊基は限界を超えた。――令呪の力で、この霊基を繋ぎ止めるか。`,
      options: [
        { key: 'hold', label: `令呪を一画使って、繋ぎ止める（残り${me.seals}画）`, desc: '英霊は人の姿に戻り、霊基わずかで踏みとどまる。この先、獣化の宝具はもう使えない（二度は保たない）' },
        { key: 'let', label: '見送る', desc: '英霊の霊基は崩壊し、脱落する' }] };
  },
  resolve: (state, d, key, api) => {
    const f = state.factions.find((x) => x.id === state.playerId); if (!f?.beastPending) return;
    f.beastPending = false;
    if (key === 'hold' && (f.seals || 0) > 0) {
      f.seals -= 1; f.sHp = Math.max(1, Math.round(f.sMaxHp * 0.2)); f.beastSpent = true;
      api.log(state, 'climax', `${f.master.name}の手の甲で、令呪が一画、燃え尽きた。「――戻ってこい！」崩れかけた獣の影が、命令に縫い留められる。毛皮の奥から、か細い少女の手が、${f.master.name}の手を掴み返した。`, `令呪で霊基を繋ぎ止めた（残り${f.seals}画）。霊基${f.sHp}/${f.sMaxHp}。獣化の宝具はもう使えない`, { factions: [f.id], important: true });
      api.bondChange(state, f, 8, '崩れかけた霊基を、令呪で繋ぎ止めてくれた', api);
    } else {
      f.alive = false; f.sHp = 0; f.fadedByAwaken = true;
      for (const a of state.map.areas) if (a.owner === f.id) a.owner = null;
      api.log(state, 'climax', `限界を超えた霊基が、内側から崩れていく。千の獣の影がほどけ、その奥に、ほんの一瞬だけ少女の輪郭が見えた。`, `獣化『${f.servant.noblePhantasms?.[0]?.name || '宝具'}』の代償：霊基が崩壊した`, { factions: [f.id], important: true });
      api.becomeLone(state, f);
    }
  },
});

/** 結末：偽装の英霊と結ばれて勝ち抜いた時だけの「幸せな結末」（偽装.結末） */
export function maskEnding(state, me, api) {
  const M = me?.servant?.mask; const t = one(M?.結末);
  if (!t || !me.voiceFound || !me.alive || state.winner !== me.id || state.lover !== `S:${me.id}`) return;
  api.log(state, 'ending', `【幸せな結末】 ${t.replace(/\{Am\}/g, me.master.name)}`, '後日談（すべての恋の兆しを拾って勝ち抜いた）', { factions: [me.id] });
}

// =============================================================
// 森の隠形（宝具効果.森の隠形）・ドルイドの知覚・破壊工作（ロビンフッドで追加）
//   森（地形に「森」がある場所。森を再誕させる宝具の場も）にいる間：攻撃が当たりにくい（対軍以上の範囲の宝具は別）・
//   退きやすい・推理されにくい（intel.js）。ドルイド魔術：植物の多い場所で、近くの敵の気配を知る。破壊工作：罠が強い
// =============================================================
export const FOREST = { guard: 0.5, retreat: 0.25, senseTags: ['森', '神社', '霊園'], senseRange: 2 };
const areaOf = (state, f) => state?.map?.byId?.[f?.location];
export const inForest = (state, f) => !!areaOf(state, f)?.tags?.includes('森');
export const hasForestHide = (f) => yes(f?.servant?.npEffect?.森の隠形);
export const forestGuard = (state, atk, def) => (hasForestHide(def) && inForest(state, def) && !atk?._npWide ? FOREST.guard : 1);
export const forestRetreat = (state, f) => (hasForestHide(f) && inForest(state, f) ? FOREST.retreat : 0);
export function forestOpen(state, area, a, b, api) {
  for (const f of [a, b]) if (hasForestHide(f) && area.tags.includes('森')) api.log(state, 'narr', `森の気配に、${S(f)}の姿が溶けた。――どこにいるのか、もう誰にも分からない。`, '森の隠形（顔の無い女王）：受けるダメージ×0.5（対軍以上の範囲の宝具は別）・退きやすい', { factions: [f.id] });
}
const skillVal = (f, re) => Math.max(0, ...(f?.servant?.skills || []).filter((k) => re.test(k.name)).map((k) => k.value || 0));
/** 朝：ドルイド魔術の英霊は、植物の多い場所で、近くの敵の気配を知る */
export function druidSense(state, api) {
  for (const f of state.factions) {
    if (!f.alive || !skillVal(f, /ドルイド/)) continue;
    const here = areaOf(state, f); if (!here || !(FOREST.senseTags.some((t) => here.tags.includes(t)))) continue;
    const near = new Set([here.id, ...here.neighbors, ...here.neighbors.flatMap((id) => state.map.byId[id]?.neighbors || [])]);
    const foes = state.factions.filter((o) => o !== f && o.alive && !o.hidden && near.has(o.location));
    if (!foes.length) continue;
    for (const o of foes) api.intelEvent(state, f, o, 'sense', { amount: 0.5 });
    if (f.id === state.playerId) api.log(state, 'narr', `${S(f)}が、そっと木の幹に手を当てた。……木々のざわめきが告げている。${foes.map((o) => `${S(o)}は${state.map.byId[o.location].name}に`).join('、')}いる。`, 'ドルイド魔術：植物から、近く（2区画）の敵の居場所と気配を知った', { factions: [f.id] });
  }
}
/** 破壊工作：罠の威力（ランク×10%・森なら×1.5） */
export const trapMul = (state, owner) => (1 + skillVal(owner, /破壊工作/) * 0.1) * (skillVal(owner, /破壊工作/) && inForest(state, owner) ? 1.5 : 1);
export const canSabotage = (f) => skillVal(f, /破壊工作/) > 0;
/** 宝具の燃費（宝具効果.燃費: 1.6） */
export const npCostMul = (f) => num(f?.servant?.npEffect?.燃費, 1);
/** 戦いの燃費（宝具効果.戦闘の燃費: 1.6）：森で力を十全に引き出して戦うと、通常攻撃の魔力が増える（展開そのものは安い） */
export const fightCostMul = (state, f) => (inForest(state, f) && hasForestHide(f) ? num(f?.servant?.npEffect?.戦闘の燃費, 1) : 1);
// ---------- 変装（英霊のスキル） ----------
//   平時を知らない相手には、戦うまで正体を見抜かれにくい（推理×(1−ランク×8%)。戦った相手には効かない）。
//   色仕掛けに長ける（英霊に誘惑させる時：心が傾きやすく、見抜かれにくい）。決断「正体を隠す」を最初から使える
export const disguiseRank = (f) => skillVal(f, /^変装/);

// ---------- 万人敵・勇猛・騎乗の利・維持の燃費・乗り物（関羽 雲長から。どの英霊でもデータで効く） ----------
//   スキル「万人敵」          … 乱戦（3陣営以上）で攻撃×(1+ランク×3%)。Aで×1.15
//   スキル「勇猛」            … 懐柔（魅了）が効かない（live.js）・格上の相手にも戦意が下がりにくい（drama.js willVs）
//   宝具効果.騎乗の利: 1.1    … 駆けている間（決断「騎乗で駆け抜ける」「乗り物を調達する」）、開けた場所・市街地の戦いで攻撃×1.1
//   宝具効果.維持の燃費: 0.8  … 時間帯ごとの維持費×0.8
//   宝具効果.乗り物: 〇〇     … 決断「乗り物を調達する」が使える（classActs.js）
export const CROWD = { perRank: 0.03, places: ['開けた場所', '市街地'] };
export const isBrave = (f) => skillVal(f, /勇猛/) > 0;
export function crowdMul(state, atk, used, api) {
  if (!state._inMelee) return 1;
  const r = skillVal(atk, /万人敵/); if (!r) return 1;
  const mul = Math.round((1 + r * CROWD.perRank) * 100) / 100;
  const u = used?.[atk.id];
  if (u && !u.crowd) { u.crowd = true; api.log(state, 'narr', `敵が増えるほどに、${S(atk)}の構えは大きくなっていく。囲まれてなお、その武威は衰えるどころか膨れ上がった。`, `万人敵：乱戦で攻撃×${mul}`, { factions: [atk.id] }); }
  return mul;
}
export function rideMul(state, atk, area, used, api) {
  const m = num(atk?.servant?.npEffect?.騎乗の利, 1); if (m === 1) return 1;
  if ((atk.rideUntil ?? -1) < state.phaseIndex || !CROWD.places.some((t) => area?.tags?.includes(t))) return 1;
  const u = used?.[atk.id];
  if (u && !u.ride) { u.ride = true; api.log(state, 'narr', `${S(atk)}は駆ける勢いのまま斬り込んだ。馬上から振り下ろす一撃は、地に足をつけた時よりも重い。`, `騎乗の利：攻撃×${m}`, { factions: [atk.id] }); }
  return m;
}
export const upkeepMul = (f) => num(f?.servant?.npEffect?.維持の燃費, 1);

// ---------- 散光星雲・双股剣（劉備 玄徳。DESIGN.md 114節。作者の想定：臣下の属性を引き出す／虹色の単純威力・最大で対国） ----------
//   宝具効果.臣下の一軍: 宝具の名前（の一部）… その宝具を放つ時：
//     相手が強大（相手の強さ ≥ 自分×1.15）→ 虹色の煌めき：威力×(1.5＋0.1×国の大きさ)、最大×2.0（国5で対国）
//     そうでなければ臣下の一軍：乱戦＝張飛の軍／霊基半分以下＝趙雲の軍／ほか＝関羽・張飛・趙雲・諸葛亮から乱数
//     国の大きさ＝自分の陣営の霊地の数＋同盟・共闘中の陣営の数＋相棒。義兄弟と同盟・共闘していると、その軍（虹色は誰か一人でも）×1.1
import { pactOf } from './bond.js';
import { resolveRelation } from './dialogue.js';
export const SANGUO = { strong: 1.15, beam: 1.5, beamPer: 0.1, beamMax: 2.0, beamFull: 5, sibling: 1.1, roarMul: 1.1, guardMul: 0.85, heal: 0.1,
  army: { 関羽: { mul: 1.25, name: '青龍' }, 張飛: { mul: 1.1, name: '長坂' }, 趙雲: { mul: 1, name: '白馬' }, 諸葛亮: { mul: 1, name: '八陣' } } };
const SANGUO_TEXT = {
  関羽: '双剣の刃に、青い龍の光が宿った。――美髯の豪傑の一撃が、小さな体から放たれる。',
  張飛: '刃が吼えた。百万の軍をも立ち止まらせた大音声が、戦場を揺らす。',
  趙雲: '白い光が、彼女を包んだ。主の子を抱いて敵陣を駆け抜けた、あの白馬の将の守り。',
  諸葛亮: '刃の周りに、八つの陣が浮かんだ。三顧の末に迎えた軍師の策が、彼女の傷を癒やしていく。',
  beam: '双剣が交差する。刃に宿ったのは、一人の臣下ではない。彼女が築いた国そのもの――幾千の民と将の想いが、虹色の光となって迸った。',
  full: '虹の奔流が、夜を裂いた。――それは、ひとつの国が放つ光だった。',
};
const isSanguoNP = (f, np) => { const k = one(f?.servant?.npEffect?.臣下の一軍); return !!k && !!np?.name?.includes(k.trim()); };
const isPact = (state, a, b) => ['同盟', '共闘'].includes(pactOf(state, a, b)?.type);
/** 国の大きさ：霊地・同盟と共闘・相棒 */
export function realmSize(state, f) {
  const land = state.map.areas.filter((a) => a.owner === f.id).length;
  const allies = state.factions.filter((x) => x !== f && x.alive && isPact(state, f, x)).length;
  return land + allies + (f.companion && f.companion.injured <= 0 && f.masterAlive ? 1 : 0);
}
/** 同盟・共闘している義兄弟（名前に軍の名を含む）。name を省くと、誰か一人 */
const siblingAlly = (state, f, name) => state.factions.find((x) => x !== f && x.alive && isPact(state, f, x)
  && resolveRelation(f.servant, x.servant).type === '義兄弟' && (!name || x.servant.name.includes(name)));
/** 宝具を放つ時の倍率（演出つき）。対象でない宝具は 1 */
export function sanguoNP(state, atk, def, np, used, api) {
  if (!isSanguoNP(atk, np)) return 1;
  const fx = { factions: [atk.id, def.id] }; const u = (used[atk.id] ||= {});
  if (def.sc.power.value >= atk.sc.power.value * SANGUO.strong) { // 強大な敵：虹色の煌めき
    const realm = realmSize(state, atk);
    let mul = Math.min(SANGUO.beamMax, SANGUO.beam + SANGUO.beamPer * realm);
    const sib = siblingAlly(state, atk); if (sib) mul *= SANGUO.sibling;
    mul = Math.round(mul * 100) / 100;
    api.log(state, 'climax', SANGUO_TEXT.beam + (realm >= SANGUO.beamFull ? SANGUO_TEXT.full : ''), `双股剣・虹色の煌めき：強大な敵に、国の大きさ${realm}で威力×${mul}${realm >= SANGUO.beamFull ? '（対国）' : ''}${sib ? `（義兄弟${sib.servant.name}との同盟×${SANGUO.sibling}）` : ''}`, { ...fx, important: true });
    return mul;
  }
  const half = atk.sHp / atk.sMaxHp <= 0.5;
  const key = state._inMelee ? '張飛' : half ? '趙雲' : state.rng.pick(Object.keys(SANGUO.army));
  const A = SANGUO.army[key]; let mul = A.mul; const notes = [];
  const sib = siblingAlly(state, atk, key); if (sib) { mul *= SANGUO.sibling; notes.push(`義兄弟${sib.servant.name}との同盟×${SANGUO.sibling}`); }
  if (key === '張飛') { (used[def.id] ||= {}).sgRoar = true; notes.push(`この戦いの間、相手が受けるダメージ×${SANGUO.roarMul}`); }
  if (key === '趙雲') { u.sgGuard = true; notes.push(`この戦いの間、受けるダメージ×${SANGUO.guardMul}`); }
  if (key === '諸葛亮') { const h = Math.round(atk.sMaxHp * SANGUO.heal); atk.sHp = Math.min(atk.sMaxHp, atk.sHp + h); notes.push(`霊基+${h}`); }
  mul = Math.round(mul * 100) / 100;
  api.log(state, 'narr', SANGUO_TEXT[key], `双股剣・臣下の一軍（${key}の軍「${A.name}」）：威力×${mul}${notes.length ? `・${notes.join('・')}` : ''}`, fx);
  return mul;
}
/** 双股剣の一軍が残した守り・ひるみ（その戦いの間） */
export const sanguoGuard = (used, def) => (used?.[def.id]?.sgGuard ? SANGUO.guardMul : 1) * (used?.[def.id]?.sgRoar ? SANGUO.roarMul : 1);

// =============================================================
// ペルディッカスで追加した仕組み（どの英霊でもデータで効く）
//   宝具効果.拘束具: 〇〇        … 力を抑え込む装甲（常在）。戦闘時パラメータは装甲中の値。宝具効果.拘束.スキル で装甲中だけスキルが上がる（skillFx.js）
//   宝具効果.切り札: 〇〇        … 転機の「切り札:使える」で開く、一度きりの宝具（skillFx.js pickNP）。壊れた幻想として威力×宝具効果.壊れた幻想
//                                   放つと装甲が砕けて生身になる：宝具効果.解放.戦闘時パラメータ の値に・スキルは表示のランクに戻る
//   宝具効果.絆の強化: 信頼=1.03, 絆=1.06 … マスターとの絆の段階で、攻撃・防御がさらに上がる
//   在りし日の栄光（スキル）      … マリウスの「固有」と同じ（本気で攻撃×1.15・自分の霊基−3%）。懐柔（魅了）に強い（live.js）
//   演出.解放 / 演出.在りし日の栄光 … その場面の地の文（{S} は英霊の呼び名）
// =============================================================
import { computeServantCombat } from './calc.js';
import { bondTier } from './bond.js';
import { RANK_VALUE, RANK_PLUS } from '../data/rules.js';
const STAT_KEY = { 筋力: 'str', 耐久: 'end', 敏捷: 'agi', 魔力: 'mag', 幸運: 'luk' };
function readStats(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/(筋力|耐久|敏捷|魔力|幸運)\s*[:：]?\s*(EX|[A-E])([+＋]*)/g)) out[STAT_KEY[m[1]]] = (RANK_VALUE[m[2]] ?? 0) + m[3].length * RANK_PLUS;
  return out;
}
export const ARMOR = { broken: 1.5 };
export const isCard = (f, np) => { const c = one(f?.servant?.npEffect?.切り札); return !!c && !!np?.name?.includes(c); };
/** 切り札の威力（壊れた幻想） */
export const brokenMul = (f, np) => (isCard(f, np) ? num(f.servant.npEffect?.壊れた幻想, ARMOR.broken) : 1);
/** 切り札を放った後：装甲が砕けて生身になる */
export function releaseArmor(state, f, np, api) {
  if (!isCard(f, np) || f.servant._released) return;
  f.trumpUsed = true;
  const st = readStats(one(f.servant.npEffect?.解放?.戦闘時パラメータ));
  const sv = { ...f.servant, _released: true, combatStats: { ...f.servant.stats, ...st } };
  f.servant = sv; if (state.servantById) state.servantById[sv.id] = sv;
  const c = computeServantCombat(sv); const d = c.maxHp - f.sc.combat.maxHp;
  f.sc = { ...f.sc, combat: c };
  f.sMaxHp += d; f.sHp = Math.max(1, Math.min(f.sMaxHp, f.sHp + Math.max(0, d)));
  const armor = one(sv.npEffect?.拘束具);
  const own = one(sv.stage?.解放);
  api.log(state, 'climax', own ? own.replace(/\{S\}/g, S(f)) : `${S(f)}の装甲が砕け散った。――その下から、生身の英霊が現れる。`,
    `壊れた幻想：『${armor}』を破棄した。生身になる（戦闘時パラメータ ${Object.entries(st).map(([k, v]) => `${Object.keys(STAT_KEY).find((x) => STAT_KEY[x] === k)}${v}`).join(' ')}・最大霊基${d >= 0 ? '+' : ''}${d}・装甲で上がっていたスキルは元のランクに）`, { factions: [f.id], important: true });
}
/** 絆の強化：攻撃・防御の倍率 */
export function loyalMul(f) {
  const src = [].concat(f?.servant?.npEffect?.絆の強化 || []).join(',');
  if (!src || !f.masterAlive) return 1;
  const tier = bondTier(f.bond);
  for (const x of src.split(/[,、，]/)) { const m = x.trim().match(/^(.+?)[=＝]([\d.]+)$/); if (m && m[1].trim() === tier) return +m[2]; }
  return 1;
}

// =============================================================
// カッサンドロスで追加した仕組み（どの英霊でもデータ・スキルの名前で効く）
//   宝具効果.巨影: 〇〇     … 戦いが始まると大王の巨影が出る：相手の攻撃×0.85・相手の守り×0.9（自分の行動3回で霧散）
//                             その宝具を真名解放すると影は消え、その戦いの間 自分の攻撃×1.5・受けるダメージ×0.75
//   宝具効果.影の使い魔: 2  … 使い魔（影）を＋N体。見つかりにくい（×0.5）・手がかりが多い（×1.3）。NPCでも影を放つ
//   蛇姫の契り（スキル）    … 霊基70%未満で発動：その戦いの間 攻撃×1.15・受けるダメージ×0.85・攻撃のたびに水流の追撃（与えたダメージの30%）と毒
//                             発動した日は目立つ：乱戦で狙われやすい（×1.2）・待ち伏せの気配遮断が効かない
//   無辜の怪物（スキル）    … 与えるダメージ×1.05・相手の幸運−1（宝具をかわしにくい）
//   蔵知の司書（スキル）    … カリスマ系（skillFx.js）・推理の進み×1.2（intel.js）・キャスターや魔術師のマスターの陣営に攻撃×1.05
//   パニックカット（スキル）… 仕切り直し系（skillFx.js）・懐柔×0.5（live.js）
//   演出.巨影 / 演出.巨影解放 / 演出.蛇姫 … その場面の地の文（{S} は英霊の呼び名）
// =============================================================
import { isMagus } from './life.js';
export const SHADOW = { foeAtk: 0.85, foeDef: 0.9, acts: 3, selfAtk: 1.8, selfGuard: 0.7 };
export const SNAKE = { at: 0.7, atk: 1.2, guard: 0.8, follow: 0.5, poison: 0.03, poisonSlots: 2, target: 1.2 };
const stageText = (f, key, fb) => { const t = one(f.servant.stage?.[key]); return t ? t.replace(/\{S\}/g, S(f)) : fb; };
const hasSk = (f, name) => (f?.servant?.skills || []).some((k) => k.name.startsWith(name));
export const shadowNP = (f) => one(f?.servant?.npEffect?.巨影);
const shadowUp = (f, used) => !!shadowNP(f) && !used?.[f.id]?.unleashed && (used?.[f.id]?.acts || 0) < SHADOW.acts;
/** 巨影：1回の攻撃の倍率（攻め手・守り手のどちらがカッサンドロスでも） */
export function shadowMul(state, atk, def, used, api) {
  if (!used) return 1;
  let m = 1; const notes = [];
  for (const c of [atk, def]) {
    if (!shadowNP(c) || !used[c.id]) continue;
    const u = used[c.id];
    if (shadowUp(c, used) && !u.shadowSeen) { u.shadowSeen = true; api.log(state, 'narr', stageText(c, '巨影', `${S(c)}の背後に、王の形をした巨大な影が立ち上がった。`), `巨影：相手の攻撃×${SHADOW.foeAtk}・相手の守り×${SHADOW.foeDef}（${S(c)}の行動${SHADOW.acts}回で霧散。真名解放で消える）`, { factions: [c.id] }); }
  }
  if (shadowNP(def) && shadowUp(def, used)) { m *= SHADOW.foeAtk; notes.push('巨影'); }
  if (shadowNP(atk) && shadowUp(atk, used)) m /= SHADOW.foeDef;
  if (used[atk.id]?.unleashed) m *= SHADOW.selfAtk;
  if (used[def.id]?.unleashed) m *= SHADOW.selfGuard;
  if (shadowNP(atk) && used[atk.id]) used[atk.id].acts = (used[atk.id].acts || 0) + 1;
  return m;
}
/** 巨影の宝具を真名解放：影が流れ込み、その戦いの間 大きく強くなる */
export function shadowRelease(state, atk, np, used, api) {
  const n = shadowNP(atk); if (!n || !np?.name?.includes(n) || !used?.[atk.id] || used[atk.id].unleashed) return;
  used[atk.id].unleashed = true;
  api.log(state, 'climax', stageText(atk, '巨影解放', `影が${S(atk)}の身体へと流れ込んだ。`), `巨影の解放：影のデバフは消える／この戦いの間、攻撃×${SHADOW.selfAtk}・受けるダメージ×${SHADOW.selfGuard}`, { factions: [atk.id], important: true });
}
/** 蛇姫の契り：発動の判定と、攻撃・守りの倍率 */
export function snakeMul(state, atk, def, used, api) {
  if (!used) return 1;
  for (const f of [atk, def]) {
    if (!hasSk(f, '蛇姫の契り') || !used[f.id] || used[f.id].snake || f.sHp / f.sMaxHp >= SNAKE.at) continue;
    used[f.id].snake = true; f.snakeDay = state.turn;
    api.log(state, 'climax', stageText(f, '蛇姫', `どこからともなく水が噴き上がり、${S(f)}を守るように渦を巻いた。`), `蛇姫の契り：この戦いの間、攻撃×${SNAKE.atk}・受けるダメージ×${SNAKE.guard}・攻撃のたびに水流の追撃（${Math.round(SNAKE.follow * 100)}%）と毒／今日は目立つ（狙われやすい・気配遮断が効かない）`, { factions: [f.id], important: true });
  }
  return (used[atk.id]?.snake ? SNAKE.atk : 1) * (used[def.id]?.snake ? SNAKE.guard : 1);
}
/** 蛇姫の契り：攻撃の後の水流の追撃と毒 */
export function snakeFollow(state, atk, def, dmg, used, api) {
  if (!used?.[atk.id]?.snake || !def.alive || def.sHp <= 0) return;
  const w = Math.max(1, Math.round(dmg * SNAKE.follow));
  def.sHp = Math.max(0, def.sHp - w);
  const fresh = !def.poison || def.poison.until < state.phaseIndex;
  def.poison = { per: SNAKE.poison, until: state.phaseIndex + SNAKE.poisonSlots, by: atk.id };
  api.log(state, 'narr', fresh ? `蛇の形をした奔流が、${S(def)}に食らいついた。牙から、毒が滲む。` : `水流が、ふたたび${S(def)}を打った。`, `蛇姫の契り：水流の追撃 −${w}${fresh ? `／毒（毎ラウンド・その後${SNAKE.poisonSlots}時間帯、最大霊基の${Math.round(SNAKE.poison * 100)}%）` : ''}／${def.servant.class} 残霊基${def.sHp}`, { factions: [atk.id, def.id] });
}
/** 毒：inBattle なら毎ラウンド、そうでなければ毎時間帯（霊基1で止まる） */
export function tickPoison(state, f, api, inBattle) {
  const p = f.poison; if (!p || !f.alive) return;
  if (p.until < state.phaseIndex) { f.poison = null; return; }
  const dmg = Math.max(1, Math.round(f.sMaxHp * p.per * (inBattle ? 1 : 0.6)));
  f.sHp = inBattle ? Math.max(0, f.sHp - dmg) : Math.max(1, f.sHp - dmg);
  if (inBattle || f.id === state.playerId) api.log(state, 'narr', `しょっぱい水の毒が、${S(f)}の霊基を蝕む。`, `毒 −${dmg}／霊基${Math.round(f.sHp)}/${f.sMaxHp}`, { factions: [f.id], quiet: !inBattle });
}
/** 蛇姫の契りで目立っている（今日） */
export const conspicuous = (state, f) => f?.snakeDay === state.turn;
/** 無辜の怪物：与えるダメージ×1.05 */
export const monsterMul = (atk) => (hasSk(atk, '無辜の怪物') ? 1.05 : 1);
/** 無辜の怪物：戦う相手の幸運が下がる（宝具の回避） */
export const unluck = (atk) => (hasSk(atk, '無辜の怪物') ? 1 : 0);
/** 蔵知の司書：魔術師（キャスター・魔術師のマスター）にやや有利 */
export const scholarMul = (atk, def) => (hasSk(atk, '蔵知の司書') && (def?.servant?.class === 'キャスター' || (def?.masterAlive && def.master && isMagus(def.master))) ? 1.05 : 1);
/** 影の使い魔 */
export const shadowFam = (f) => Math.round(num(f?.servant?.npEffect?.影の使い魔 ?? f?.servant?.npEffect?.使い魔, 0)); // 宝具効果.使い魔: N でも同じ（バーナムの従業員の亡霊）

// =============================================================
// バーナムで追加した仕組み（スキルの名前で効く）
//   エンチャント（スキル）… 自分と、同盟・共闘の相手を強化する。ショーの話題度に応じて攻撃・防御×最大1.4、話題度90以上（観客1万人級）で×1.8
//   （演出術・閉じるは現実の帳は live.js、流儀「興行」は showman.js）
// =============================================================
export const ENCHANT = { per: 0.004, max: 1.4, peak: 90, peakMul: 1.8 };
export function enchantMul(state, f) {
  if (!f) return 1;
  let m = 1;
  for (const g of state.factions) {
    if (!g.alive || !(g.servant.skills || []).some((k) => k.name.startsWith('エンチャント'))) continue;
    if (g !== f && !['同盟', '共闘'].includes(pactOf(state, g, f)?.type)) continue;
    const b = g.live?.buzz || 0;
    m = Math.max(m, b >= ENCHANT.peak ? ENCHANT.peakMul : Math.min(ENCHANT.max, 1 + b * ENCHANT.per));
  }
  return m;
}
