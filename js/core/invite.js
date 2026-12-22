// =============================================================
// invite.js — 気づきにくい決断への誘い（作者 OK 12-22。文は js/data/invite.js）
//   出かける：何も起きない時間帯が2回続いた時 ／ 縁者を疎開させる：狙われた縁者が無事だった翌日
//   正体を隠す：一度戦った後で、敵に正体の手がかりをつかまれてきた時（判明度・中）
//   それぞれ1回の聖杯戦争で1度・1日に1つまで。乱数は使わない（戦いの道筋を変えない）。
// =============================================================
import { INVITE, INVITE_NOTE } from '../data/invite.js';
import { INTEL } from '../data/rules.js';
import { inferToneTags, isBerserkServant } from './dialogue.js';
import { memberStatus, groupOf } from './decisions.js';
import { quietTwice } from './chapter.js';
import { oncePerRun, oncePerDay } from './persona.js';

const S = (f) => `{{S:${f.id}}}`;
const toneOf = (sv) => { if (isBerserkServant(sv)) return '無言'; const t = inferToneTags(sv); return ['武骨', '尊大', '軽薄', '丁寧'].find((k) => t.includes(k)) || 'その他'; };

const WHEN = {
  縁者を疎開させる: (state, f) => (state.kin || []).some((k) => k.fid === f.id && k.status === '平穏' && !k.threat && k.foiledDay != null && state.turn === k.foiledDay + 1),
  正体を隠す: (state, f) => (f.record?.battles || 0) >= 1 && state.factions.some((o) => { const r = o !== f && o.alive && !o.hidden && state.intel?.[o.id]?.[f.id]; return r && !r.revealed && r.pct >= INTEL.stageThresholds.mid; }),
  出かける: (state, f) => quietTwice(state) && f.activity !== '日常',
};

/** 時間帯の終わり：条件に合えば、英霊が一言だけ誘う */
export function inviteSlot(state, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f?.alive || !f.masterAlive || f.retired || f.hidden || f.split || f.infil || state.over || state.pendingDecision) return;
  if (f.activity === '睡眠' || f.lastBattleAt === state.phaseIndex || (f.svBusySlot ?? -1) >= state.phaseIndex) return;
  const once = state._persona?.once;
  if (once?.day?.invite === state.turn) return;
  const key = Object.keys(WHEN).find((k) => !once?.run?.[`invite_${k}`] && WHEN[k](state, f) && memberStatus(state, f, k).ok);
  if (!key) return;
  oncePerRun(state, `invite_${key}`); oncePerDay(state, 'invite');
  const tone = toneOf(f.servant); const t = INVITE[key][tone]; const fx = { factions: [f.id], keep: true };
  if (tone === '無言') api.log(state, 'narr', t.replace('{servant}', S(f)).replace('{who}', f.master.name), `誘い：${key}`, fx);
  else api.log(state, 'talk', `${S(f)}：${t}`, `誘い：${key}`, { ...fx, speaker: 'servant' });
  api.log(state, 'system', INVITE_NOTE.replace('{key}', groupOf(key) ? `${groupOf(key)}」の「${key}` : key), '', fx);
}
