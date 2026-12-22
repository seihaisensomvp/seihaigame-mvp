// =============================================================
// stance.js — 日常の構えと転機（Ver.0.50.0・docs/AUTO_LIFE_DRAFT.md）
//   日常生活のある主人公のマスターだけ。人物像から「日常を守る／目隠しにする／打ち込む」が決まり、
//   転機（英霊との衝突・自分が狙われた・縁者が狙われた・正体が知られた・誓いの試練）で「打ち込む」に切り替わる（1度だけ）。
//   打ち込む＝今までの決断「仕事を休む」と同じ（f.dailyOff）。設定「生活」で専念／日常優先を選べば、そちらが勝つ（life.js）。
//   engine.js は import しない。ログは api で受け取る。
// =============================================================
import { STANCE as C, STANCE_NAME, STANCE_LABEL, STANCE_OPEN, STANCE_TURN, STANCE_VIA, STANCE_LINE } from '../data/stance.js';
import { hasDailyLife } from './life.js';
import { wayOf } from './way.js';
import { inferToneTags } from './dialogue.js';
import { actIdx } from './act.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const S = (f) => `{{S:${f.id}}}`;
const fill = (t, f) => String(t).replace(/\{Am\}/g, f.master.name).replace(/\{A\}/g, S(f)).replace(/\{job\}/g, f.master.dailyLife || '日常');
const toneKey = (sv) => { const t = inferToneTags(sv); return ['武骨', '尊大', '軽薄', '丁寧'].find((k) => t.includes(k)) || 'その他'; };

/** 人物像から、最初の構え（日常生活が無ければ null） */
export function stanceOf(master) {
  if (!hasDailyLife(master)) return null;
  if (master.origin === '巻き込まれ' || master.keepDaily || master.role === '非魔術師') return 'keep';
  const way = wayOf(master);
  if (C.focusWays.includes(way)) return 'focus';
  if (C.coverWays.includes(way) || C.coverRoles.includes(master.role)) return 'cover';
  return 'keep';
}
const init = (me) => (me.lifeStance ||= { type: me.dailyOff ? 'focus' : stanceOf(me.master), shown: !!me.dailyOff, turned: me.dailyOff ? 'old' : null, clash: 0 }); // 古いセーブで休んでいた人は、そのまま「打ち込む」

/** 情報タブの「陣営」の1行（日常生活が無ければ null） */
export function stanceLabel(state, f) {
  if (!f || f.id !== state.playerId || !hasDailyLife(f.master)) return null;
  const st = init(f); const type = f.dailyOff ? 'focus' : st.type; if (!type) return null;
  return { head: fill(STANCE_LABEL[type], f), sub: st.turned && STANCE_VIA[st.turned] ? `転機：${STANCE_VIA[st.turned]}` : `構え：${STANCE_NAME[st.type]}` };
}
/** 目隠しにする：日常の時間帯は、敵に手がかりを与えにくい（intel.js gainIntel の tgt に） */
export const coverMul = (f) => (f?.activity === '日常' && f.lifeStance?.type === 'cover' && !f.dailyOff ? C.coverIntelMul : 1);
/** 日常のことで英霊が不満を言った（life.js から） */
export function noteClash(f) { if (f.lifeStance) f.lifeStance.clash = (f.lifeStance.clash || 0) + 1; }

function goFocus(state, me, why, api, text) {
  me.dailyOff = true; me.lifeStance.turned = why;
  const fx = { factions: [me.id], important: true };
  api.log(state, 'narr', fill(text, me), `日常の構え：${STANCE_NAME[me.lifeStance.type]} → 打ち込む（${STANCE_VIA[why]}）`, fx);
  if (why === 'open' || why === 'vow' || !me.alive) return;
  const own = me.servant.dialogueParts?.共通?.日常の転機;
  api.log(state, 'speech', `${S(me)}：${own?.length ? state.rng.pick(own) : `「${STANCE_LINE[toneKey(me.servant)]}」`}`, '日常の転機の一言', { factions: [me.id] });
}
/** 転機のきっかけ（打ち込むに切り替わる理由か null） */
function turnWhy(state, me) {
  const st = me.lifeStance; const keep = st.type === 'keep'; const cover = st.type === 'cover';
  if (st.clash >= C.clashAt) return 'clash';
  if (me.mHp < (st.mHp ?? me.mHp) || (me.lastBattleAt === state.phaseIndex && me.location === me.home)) return 'hurt';
  if (keep && (state.kin || []).some((k) => k.fid === me.id && k.threat)) return 'kin';
  if (cover && (actIdx(state) >= 2 || state.factions.some((o) => o !== me && state.intel?.[o.id]?.[me.id]?.revealed))) return 'exposed';
  if (me.vow && me.vow.type !== 'none' && !me.vow.broken && (me.vow.stage || 0) >= 2) return 'trial';
  return null;
}

/** 時間帯の終わり（engine.js endOfSlot から） */
export function stanceSlot(state, SL, api) {
  const me = meOf(state); if (!me?.masterAlive || me.retired || state.over || !hasDailyLife(me.master)) return;
  const st = init(me); if (!st.type) return;
  if (!st.shown && (st.type !== 'focus' || SL.key === '夜' || state.turn >= 2)) { // 最初の構え：守る・目隠しは最初の時間帯の終わりに／打ち込むは1日目の夜の終わりに（2日目の朝から休む）
    st.shown = true;
    if (st.type === 'focus') { goFocus(state, me, 'open', api, STANCE_OPEN.focus); return; }
    api.log(state, 'narr', fill(STANCE_OPEN[st.type], me), `日常の構え：${STANCE_NAME[st.type]}（人物像から）`, { factions: [me.id] });
  }
  if (me.dailyOff) { st.mHp = me.mHp; return; }
  if (SL.key === '夜' && me.vow?.type === 'rival' && !me.vow.broken && st.type !== 'focus') { st.mHp = me.mHp; return void goFocus(state, me, 'vow', api, STANCE_OPEN.focus); } // 宿敵の誓いを立てた
  const why = st.shown ? turnWhy(state, me) : null;
  st.mHp = me.mHp;
  if (why) goFocus(state, me, why, api, STANCE_TURN[why]);
}
export function stanceDebug(state) { const me = meOf(state); return me ? { stance: me.lifeStance || null, of: stanceOf(me.master), dailyOff: !!me.dailyOff } : null; }
