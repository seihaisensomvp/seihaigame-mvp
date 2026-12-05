// 令呪の強化（DESIGN.md 128節・2026-12-05 作者の決定）
//   3ラウンド続く：全パラメーター1段階アップ（筋力・耐久・敏捷・魔力・幸運）・宝具の威力×1.2・スキルの効き目×1.2・霊基+25（霊基は呼ぶ側で足す）
//   続いている間にもう1画使うと、残りが3ラウンドに戻り、パラメーターをもう1段階（2段階まで）
//   戦い（一騎打ち・乱戦）が終われば切れる（engine.js の resolveBattle / resolveMelee の finally で sealClear）
import { COMBAT } from '../data/rules.js';

const R = () => COMBAT.seal;
const r2 = (x) => Math.round(x * 100) / 100;

/** 1段階あたりの戦闘値の上がり幅（calc.js computeServantCombat の式から：筋力+1→攻撃+1.2、敏捷+1→攻撃+0.5・速さ+1、魔力+1→攻撃+0.5、耐久+1→防御+1.0、幸運+1→防御+0.3・幸運+1） */
function shift(f, lv) {
  const p = R().perLv; const c = f.sc.combat;
  f.sc = { ...f.sc, combat: { ...c, atk: r2(c.atk + p.atk * lv), def: r2(c.def + p.def * lv), spd: r2(c.spd + p.spd * lv), luck: r2(c.luck + p.luck * lv) } };
  return f.sc.combat;
}
/** 元に戻す。途中で戦闘値が作り直された（装甲の破棄・再契約など）なら、新しい値には強化が乗っていないので触らない */
function undo(f, fx) { if (f && f.sc.combat === fx.obj) shift(f, -fx.lv); }

/** 令呪の強化をかける。戻り値：{ lv, left, again }（again＝重ねがけ） */
export function sealBoost(state, f) {
  state._sealFx ||= {};
  const cur = state._sealFx[f.id];
  const again = !!(cur && cur.left > 0);
  const lv = again ? Math.min(R().maxLv, cur.lv + 1) : 1;
  if (cur && !again) delete state._sealFx[f.id];
  const fresh = !again || f.sc.combat !== cur.obj; // 作り直された後なら、段階を最初から乗せ直す
  const add = fresh ? lv : lv - cur.lv;
  const obj = add ? shift(f, add) : f.sc.combat;
  state._sealFx[f.id] = { lv, left: R().rounds, obj };
  return { lv, left: R().rounds, again };
}

/** いま効いている令呪の強化の段階（0＝なし） */
export const sealLv = (state, f) => (state?._sealFx?.[f?.id]?.left > 0 ? state._sealFx[f.id].lv : 0);
/** 宝具の威力の倍率 */
export const sealNpMul = (state, f) => (sealLv(state, f) ? R().npMul : 1);
/** スキルの効き目の倍率（魔力放出・カリスマなど、数値で効くもの） */
export const sealSkillMul = (state, f) => (sealLv(state, f) ? R().skillMul : 1);

/** ラウンドの終わり：残りを1つ減らし、切れたら元に戻す */
export function sealTick(state, fs) {
  for (const f of fs) {
    const fx = state._sealFx?.[f.id];
    if (!fx || fx.left <= 0) continue;
    fx.left--;
    if (fx.left <= 0) { undo(f, fx); delete state._sealFx[f.id]; }
  }
}

/** 戦いの終わり：残っている強化をすべて戻す */
export function sealClear(state) {
  const fx = state._sealFx; if (!fx) return;
  for (const [id, x] of Object.entries(fx)) {
    const f = state.factions?.find((y) => String(y.id) === id);
    if (x.left > 0) undo(f, x);
  }
  state._sealFx = null;
}

/** ログの内訳に出す文 */
export const sealNote = (b) => `令呪の強化${b.lv >= 2 ? '（重ねがけ・2段階）' : ''}：${R().rounds}ラウンドの間 全パラメーター+${b.lv}段階・宝具×${R().npMul}・スキル×${R().skillMul}`;
