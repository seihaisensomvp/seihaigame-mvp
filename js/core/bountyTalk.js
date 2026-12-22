// =============================================================
// bountyTalk.js — 討伐令の交渉（監督役の拡張 段階⑥・docs/OVERSEER_DRAFT.md 第7節。2026-12-14 作者OK）
//   主人公が討伐令の標的の時だけ、教会の面会に「討伐令について話す」が出る（1つの討伐令につき1回）。
//   手：弁明する／取引する（令呪・霊地・ほかの陣営の居場所）／脅す（英霊の力・不正の証拠）／買収する
//   見込みは監督役の人柄・向き合い方（o.tie）・因縁（o.feud）・関係（o.rel）・マスターの話術・魅力・策謀で変わる
//   engine.js から import する（motive.js・crossing.js の後）
// =============================================================
import { registerChoice, queueDecision } from './choices.js';
import { HOOKS } from './decisions.js';
import { render } from './dialogue.js';
import { fillO, registerOf } from './motive.js';
import { frelAdd } from './bond.js';
import { perkLv } from './masterSheet.js';
import { BOUNTY_TALK as T, BOUNTY_TALK_RULES as R } from '../data/bountyTalk.js';
import { PPD } from '../data/rules.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const relAdd = (o, f, d) => { o.rel ||= {}; o.rel[f.id] = (o.rel[f.id] || 0) + d; return o.rel[f.id]; };
const say = (o, t) => fillO(render(t[registerOf(o)] ?? t, {}), o);
const yen = (n) => Math.round(n).toLocaleString('ja-JP');

/** 交渉できるか（主人公が標的・まだ話していない） */
export function canTalk(state) {
  const o = state.overseer; const me = meOf(state);
  return !!(o && !o.dead && !o.revealed && !o.churchClosed && o.bounty && !o.bounty.byRuler && o.bounty.target === me?.id && !o.bounty.talked && me.masterAlive);
}
const ownedLey = (state, me) => state.map.areas.filter((a) => a.owner === me.id && a.id !== me.home);
const hasProof = (o) => !!o.bounty?.unfair || (o.signs || []).length >= R.proofSigns;
const visible = (state, me) => state.factions.filter((f) => f !== me && f.alive && f.masterAlive && !f.hidden);

/** 成功の見込み（%） */
export function odds(state, kind) {
  const o = state.overseer; const me = meOf(state); const m = me.master;
  const st = R.stance[o.stance] || {};
  let p = R.base[kind] + (st[kind] || 0) + (st.all || 0);
  if (kind === 'plea') p += o.bounty.unfair ? R.unfair.plea : R.fair.plea;
  if (kind === 'proof' && o.bounty.unfair) p += R.unfair.proof;
  p += R.tie[o.tie] || 0; p += R.feud[o.feud] || 0;
  p += Math.max(-R.relCap, Math.min(R.relCap, Math.round((o.rel?.[me.id] || 0) / R.relDiv)));
  const charm = (m.sheet?.params?.魅 ?? 3) - 3;
  if (kind === 'plea' || kind === 'bribe') p += perkLv(m, '話術') * R.talk + charm * R.charm;
  if (['seal', 'ley', 'intel', 'proof'].includes(kind)) p += Math.round((m.prof?.scheme || 0) * R.scheme);
  if (kind === 'force' && me.alive) { const vs = visible(state, me); const avg = vs.reduce((s, f) => s + (f.sc?.power?.value || 0), 0) / Math.max(1, vs.length); if ((me.sc?.power?.value || 0) >= avg) p += R.strong; }
  return Math.max(R.min, Math.min(R.max, Math.round(p)));
}

/** 選べる手 */
export function talkOptions(state) {
  const o = state.overseer; const me = meOf(state);
  const ley = ownedLey(state, me)[0];
  const ks = ['plea', ...(me.seals > 0 ? ['seal'] : []), ...(ley ? ['ley'] : []), ...(visible(state, me).length ? ['intel'] : []), ...(me.alive ? ['force'] : []), ...(hasProof(o) ? ['proof'] : []), ...((me.money || 0) >= R.bribe ? ['bribe'] : [])];
  return ks.map((k) => ({ key: k, label: `${T.opts[k].label.replace('{yen}', yen(R.bribe))}（見込み${odds(state, k)}%）`, desc: T.opts[k].desc.replace('{ley}', ley?.name || '') }));
}

function drop(state, api, me) {
  const o = state.overseer; o.bounty = null; o.bountyEnded = state.phaseIndex;
  api.log(state, 'overseer', T.dropped, '討伐令の取り下げ（交渉）', { factions: [me.id], important: true });
}

registerChoice('bountyTalk', {
  build: (state) => {
    if (!canTalk(state)) return null;
    const o = state.overseer;
    return { title: T.title, text: say(o, T.open), options: [...talkOptions(state), { key: 'leave', label: T.opts.leave.label, desc: '' }] };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (key === 'leave' || !canTalk(state)) return;
    o.bounty.talked = true;
    const p = odds(state, key); const ok = state.rng.chance(p / 100);
    const fx = { factions: [me.id] }; const pct = `見込み${p}%`;
    const kind = ['seal', 'ley', 'intel'].includes(key) ? 'trade' : ['force', 'proof'].includes(key) ? 'threat' : key;
    if (ok) {
      const line = T.ok[kind === 'trade' ? 'trade' : kind === 'threat' ? key : kind];
      const notes = [];
      if (key === 'seal') { me.seals -= 1; notes.push('令呪−1'); }
      if (key === 'ley') { const a = ownedLey(state, me)[0]; if (a) { a.owner = null; notes.push(`${a.name}を手放した`); } }
      if (key === 'intel') {
        const vs = state.rng.shuffle(visible(state, me)).slice(0, 2); notes.push(`${vs.map((f) => f.master.name).join('・')}の居場所を渡した`);
        for (const f of vs) if (state.rng.chance(R.intelLeak)) { frelAdd(state, me, f, R.intelLeakFrel); notes.push(`${f.master.name}に知られた（友好度${R.intelLeakFrel}）`); }
      }
      if (kind === 'threat') { const r = relAdd(o, me, R.threatRel); o.feud = '宿怨'; notes.push(`監督役との関係${R.threatRel}（${r}）・因縁：宿怨`); }
      if (key === 'bribe') { me.money = (me.money || 0) - R.bribe; notes.push(`所持金−${yen(R.bribe)}円`); }
      api.log(state, 'overseer', say(o, line), `交渉の成功（${pct}）${notes.length ? `：${notes.join('・')}` : ''}`, fx);
      drop(state, api, me);
      return;
    }
    const bf = key === 'bribe' ? `：金は返された・監督役との関係${R.bribeFailRel}（${relAdd(o, me, R.bribeFailRel)}）` : '';
    api.log(state, 'overseer', say(o, T.ng[kind]), `交渉の失敗（${pct}）${bf}`, fx);
    if (key === 'plea') { o.bounty.until += R.extend * PPD; api.log(state, 'overseer', T.extended, `討伐令の期限+${R.extend}日`, fx); }
    if (kind === 'threat') { o.bounty.extra = (o.bounty.extra || 0) + 1; o.tie = '対立'; const r = relAdd(o, me, R.threatFailRel); api.log(state, 'overseer', T.raised, `懸賞の令呪+1・監督役と対立（関係${R.threatFailRel}：${r}）`, { ...fx, important: true }); }
  },
});

// ---------- 面会の選択肢に足す ----------
const prevOpt = HOOKS.overseerOptions;
HOOKS.overseerOptions = (state, f) => {
  const base = prevOpt ? prevOpt(state, f) : [];
  return canTalk(state) ? [{ key: 'bountyTalk', label: T.label, desc: T.desc }, ...base] : base;
};
const prevRes = HOOKS.overseerResolve;
HOOKS.overseerResolve = (state, f, key, api) => {
  prevRes?.(state, f, key, api);
  if (key === 'bountyTalk' && canTalk(state)) queueDecision(state, { kind: 'bountyTalk' });
};
