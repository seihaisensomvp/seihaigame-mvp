// =============================================================
// reminisce.js — 追憶の台詞（P2-追加・DESIGN.md 83節）
//   今の状況が生前の出来事に似ている時、英霊がそれを思い出して語る。
//   データ：追憶.<きっかけ>: 「台詞」|「台詞」 ／ 交代人格.追憶.<きっかけ>: 「台詞」（もう一人の人格が語る）
//   ・主人公の英霊だけ（他陣営の追憶は真名の手がかりになりすぎるので語らない）
//   ・真名を明かした後だけ（追憶は生前の固有名に触れるため）。言葉を話せない間（狂化・偽装・獣化）は語らない
//   ・1つの聖杯戦争で、同じ台詞は1回だけ。同じきっかけは RECALL.gapDays 日あける
//   ・データに追憶が無い英霊は何も起きない（乱数も引かないので、展開は今まで通り）
//   ・どのきっかけで出たかは、ログの補足（計算根拠の表示）にだけ出す
//   import の循環を避けるため、engine.js / drama.js は import しない（api で受け取る）
// =============================================================
import { isBerserkServant, freshLine } from './dialogue.js';

export const RECALL = {
  chance: 0.75,  // きっかけが起きた時に語る確率
  gapDays: 2,    // 同じきっかけを、次に語れるまでの日数
};

/** きっかけの名前と、ゲームの中での意味（データを書く人向けの一覧。DESIGN.md 83節と同じ） */
export const RECALL_KEYS = {
  包囲された: '敵の陣営が手を組み、主人公の拠点を包囲しようとしている',
  包囲する: '主人公が他の陣営と組んで、籠城する陣営を攻める',
  劣勢: '戦いで追い込まれた（劣勢の台詞の代わりに語る）',
  勝利: '戦いに勝った（勝利の台詞の代わりに語る）',
  脱落の間際: '英霊が倒れる時（脱落の台詞の代わりに語る）',
  奇襲を受けた: '戦いの始まりに、敵に奇襲された',
  決戦の前: '示し合わせた決戦の場で、相手と向き合った',
  元の盟友と戦う: '前に同盟・共闘・休戦していた陣営と戦うことになった',
  同盟した: '他の陣営と同盟・共闘を結んだ',
  かつての敵と手を組む: '前に戦った陣営と、同盟・共闘・休戦を結んだ',
  裏切られた: '同盟していた陣営に裏切られた',
  重大な決断: '主人公が【重大な選択】で選んだ直後',
  修行: '英霊と修行した後',
  橋を渡る: '橋を渡って移動した',
  港: '港湾の場所に着いた',
  水辺: '水辺の場所に着いた',
  森: '森の場所に着いた',
  高所: '高い場所に着いた',
  霊園: '霊園に着いた',
  神社: '神社・寺社に着いた',
};

const list = (v) => [].concat(v ?? []).flatMap((x) => String(x).split('|')).map((x) => x.trim()).filter(Boolean);

/** 交代人格が主人公に知られているか（絆「信頼」で姿を見せた／戦いで表に出た） */
export const personaKnown = (state, f) => !!f?.servant?.persona?.name && (f.personaUsed || (f.id === state.playerId && state.personaShown));

/** いま言葉で語れるか */
function canSpeak(state, f) {
  if (!f?.alive || f.beast) return false;
  if (isBerserkServant(f.servant) && !f.voiceFound) return false;
  if (f.servant.mask && Object.keys(f.servant.mask).length && !f.voiceFound) return false;
  return true;
}

/**
 * きっかけ key で、追憶の台詞を1つ語る。語ったら true。
 * opts.vars：台詞の {name} などの差し込み ／ opts.lead：台詞の前に置く地の文
 */
export function recall(state, f, key, api, opts = {}) {
  if (!f || f.id !== state.playerId || !f.servant || f.selfKnown === false || !canSpeak(state, f)) return false;
  const own = list(f.servant.recall?.[key]).map((t) => ({ t, who: 'main' }));
  const P = f.servant.persona;
  const alt = personaKnown(state, f) ? list(P?.追憶?.[key]).map((t) => ({ t, who: 'persona' })) : [];
  const used = (state.recallUsed ||= {});
  const cands = [...own, ...alt].filter((x) => !used[x.t]);
  if (!cands.length) return false;
  const last = (state.recallLast ||= {});
  if (last[key] != null && state.turn - last[key] < RECALL.gapDays) return false;
  if (!state.rng.chance(RECALL.chance)) return false;
  const c = state.rng.pick(cands);
  used[c.t] = true; last[key] = state.turn;
  const text = String(c.t).replace(/\{(\w+)\}/g, (m, k) => (opts.vars?.[k] ?? m));
  const fx = { factions: [f.id], recall: key };
  if (opts.lead) api.log(state, 'narr', opts.lead, '', fx);
  if (c.who === 'persona') api.log(state, 'speech', `${api.S(f)}の声の調子が、ふと変わった。もう一人の人格――${P.name}が口を開く。${text}`, `追憶：${key}（${P.name}の人格）`, fx);
  else api.log(state, 'speech', `${api.S(f)}：${text}`, `追憶：${key}`, fx);
  return true;
}

/** 移動の後：着いた場所・渡った道で、追憶のきっかけを調べる（主人公だけ） */
export function recallOnMove(state, f, from, api) {
  if (!f || f.id !== state.playerId || from === f.location) return false;
  const area = state.map.byId[f.location];
  if (from != null && state.map.edgeType?.(from, f.location) === '橋' && recall(state, f, '橋を渡る', api)) return true;
  const PLACE = { 港湾: '港', 水辺: '水辺', 森: '森', 高所: '高所', 霊園: '霊園', 神社: '神社' };
  for (const [tag, key] of Object.entries(PLACE)) if (area?.tags?.includes(tag) && recall(state, f, key, api)) return true;
  return false;
}

/** 交代人格の日常会話（交代人格.日常.<話題>）：もう一人が知られている時だけ。使ったら台詞を返す */
export function personaDaily(state, f, topic, tier) {
  if (!personaKnown(state, f)) return null;
  const D = f.servant.persona?.日常 || {};
  const lines = [...list(D[topic]), ...list(D[tier])];
  return lines.length && state.rng.chance(0.4) ? freshLine(state, `${f.id}:persona`, lines, state.rng) : null; // 最近言った台詞は避ける
}
export const personaLead = (S, P) => `${S}の声の調子が、ふと変わった。もう一人の人格――${P.name}が口を開く。`;
