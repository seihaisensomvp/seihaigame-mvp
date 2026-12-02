// =============================================================
// epilogue.js — 同盟のまま勝ち抜くルート／英霊のエピローグ
//   ・生き残りが主人公と同盟相手だけになったら：共に聖杯を手にする／共に聖杯を壊す／最後に決着をつける
//   ・聖杯の選択のあと、英霊が残っていれば：契約を続けて現界させる／座に還す（受肉は聖杯の選択で）
// =============================================================
import { registerChoice, queueDecision, activateDecision } from './choices.js';
import { pactOf, pairKey } from './bond.js';

const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
const S = (f) => `{{S:${f.id}}}`;
export const EPI_HOOK = { finishWar: null }; // engine.js が差し込む（終結の処理）

/** 生き残りが同盟だけになったか（主人公を含む2陣営以上） */
export function checkAllianceFinale(state, api) {
  if (state.allianceAsked || state.over) return false;
  const me = meOf(state); if (!me?.alive || !me.masterAlive) return false;
  const rest = state.factions.filter((f) => f.alive && !f.hidden);
  if (rest.length < 2 || !rest.includes(me)) return false;
  if (!rest.every((f) => f === me || (f.masterAlive && pactOf(state, me, f)?.type === '同盟'))) return false;
  state.allianceAsked = true;
  queueDecision(state, { kind: 'allianceFinale' });
  activateDecision(state, api);
  return true;
}
registerChoice('allianceFinale', {
  build: (state, d, me) => {
    const allies = state.factions.filter((f) => f !== me && f.alive && !f.hidden);
    return { title: '盟約の果てに', text: `残る陣営は、${me.master.name}と同盟を結んだ${allies.map((f) => f.master.name).join('、')}だけになった。聖杯は、ひとつ。――どうする？`, options: [
      { key: 'share', label: '同盟のまま、共に聖杯を手にする', desc: '聖杯は主人公の前に降りる。同盟者と分かち合う結末へ' },
      { key: 'destroy', label: '共に聖杯を壊す', desc: '誰の願いも叶えない。盟約は最後まで守られる' },
      { key: 'duel', label: '盟約を解き、最後に決着をつける', desc: '同盟を解消して、聖杯を懸けて戦う' }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const allies = state.factions.filter((f) => f !== me && f.alive && !f.hidden);
    if (key === 'duel') {
      for (const o of allies) delete state.pacts[pairKey(me.id, o.id)];
      api.log(state, 'climax', `${me.master.name}は盟約を解いた。「――ここからは、敵同士だ」。最後の夜が、始まる。`, '同盟を解消して決着へ', { factions: [me.id], important: true });
      return;
    }
    state.allianceWin = allies.map((f) => f.id);
    if (key === 'destroy') state.grailPreset = 'destroy';
    api.log(state, 'climax', key === 'share' ? `${me.master.name}と${allies.map((f) => f.master.name).join('、')}は、最後まで盟約を守った。聖杯は、共に戦った者たちの前に降りる。` : `${me.master.name}と${allies.map((f) => f.master.name).join('、')}は、聖杯を前にうなずき合った。――この杯は、誰のものにもさせない。`, key === 'share' ? '同盟で勝ち抜いた' : '同盟で聖杯を破壊する', { factions: [me.id], important: true });
    EPI_HOOK.finishWar?.(state, me.id);
  },
});

/** 聖杯の選択のあと：英霊のエピローグを選ぶ（必要なら選択を出して true） */
export function servantEpilogue(state, api) {
  const me = meOf(state);
  if (!state.over || state.svEpilogue || !me?.masterAlive || !me.alive || state.grailResult === 'incarnate') return false;
  state.svEpilogue = 'asked';
  state.pendingDecision = null; state.decQueue = [{ kind: 'servantEpilogue' }];
  activateDecision(state, api);
  return !!state.pendingDecision;
}
registerChoice('servantEpilogue', {
  build: (state, d, me) => {
    if (!me?.alive || !me.masterAlive) return null;
    return { title: '英霊との別れ際', text: `聖杯戦争は終わった。${me.servant.class}は、まだ${me.master.name}の傍らにいる。――この契約を、どうする？`, options: [
      { key: 'keep', label: '契約を続けて、現界させる', desc: `マスターの魔力が続く限り、共に暮らす（${me.master.prof?.magic >= 3 ? '魔術師なら長く保てる' : '魔力が少なく、長くは保てないかもしれない'}）` },
      { key: 'farewell', label: '座に還す', desc: '別れを告げ、英霊を見送る' }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state);
    state.svEpilogue = key;
    api.log(state, 'ending', key === 'keep' ? `${me.master.name}は令呪の痕をそっと撫でた。「――もう少しだけ、ここにいてくれ」。${S(me)}は、困ったように笑ってうなずいた。` : `朝日の中で、${S(me)}の輪郭がほどけていく。「よい戦いだった、マスター」――最後の言葉は、風に紛れて消えた。`, key === 'keep' ? '英霊の現界を続ける' : '英霊を座に還した', { factions: [me.id] });
  },
});
