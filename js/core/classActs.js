// =============================================================
// classActs.js — クラス・英霊ごとの得意な動き（常に効くものと、決断）
//   アーチャー（千里眼）：敵を先に見つける ／ 高所から見張る
//   ライダー（騎乗）：移動が速い（2区画進める）／ 騎乗で駆け抜ける
//   アサシン（気配遮断）：偵察が強い ／ 気配を消して偵察
//   キャスター：使い魔が多く見つかりにくい（＋陣地・道具作成は既存）
//   バーサーカー：狂化を解き放つ
//   英霊は一日目の夜に、自分の得意を主に語る（ゲームの中で自然に分かるように）
// =============================================================
import { registerDecision, playerOf, hasSkill, visibleEnemies, labelOf } from './decisions.js';
import { PPD } from '../data/rules.js';
import { pactOf } from './bond.js';
import { navRank } from './skillFx.js';
import { shortestPath } from './mapgen.js';
import { inferToneTags, pickTemplate, render } from './dialogue.js';

const S = (f) => `{{S:${f.id}}}`;
const nextSlot = (s) => (s.turn - 1) * PPD + (s.slotIdx || 0);
const dist = (s, a, b) => { const p = shortestPath(s.map, a, b); return p ? p.length - 1 : 99; };
export const isArcher = (f) => f.servant.class === 'アーチャー' || hasSkill(f.servant, '千里眼');
export const isRider = (f) => f.servant.class === 'ライダー' || (f.servant.skills.find((k) => k.name.includes('騎乗'))?.value || 0) >= 5 || navRank(f) >= 5; // 航海術：船の宝具なら騎乗のように（150節）
export const isAssassin = (f) => f.servant.class === 'アサシン' || hasSkill(f.servant, '気配遮断');
export const isCaster = (f) => f.servant.class === 'キャスター';

// ---------- 英霊が自分の得意を語る ----------
const INTRO = {
  アーチャー: [{ t: '「{call}{1st}の目は遠くまで届く。敵が近づけば、誰より先に気づこう。高い場所に陣取れば、もっと遠くまで見張れる。――射程に入った敵は、遠くから射抜いてみせる」' }],
  ライダー: [{ t: '「{call}{1st}の足ならば、街の端から端まで一息だ。追うにも逃げるにも困らん。急ぐ時は、騎乗で駆けると命じてくれ」' }],
  アサシン: [{ t: '「{call}{1st}は影に紛れる。偵察なら任せろ。誰にも気づかれずに、敵の懐まで覗いてきてやる。……主の首を狙う者がいれば、先にこちらが狩る」' }],
  キャスター: [{ t: '「{call}{1st}は術者だ。陣地を築き、道具を作り、使い魔を放つ。正面からの殴り合いより、備えで勝つ戦をしよう」' }],
  バーサーカー: [{ t: '{A}は低く唸った。言葉はない。だがその目は、主の号令ひとつで狂気の枷を外せると告げていた。' }],
  セイバー: [{ t: '「{call}{1st}は剣。正面から斬り結ぶことにかけては、誰にも引けを取らん。迷ったら、{1st}を前に立たせろ」' }],
  ランサー: [{ t: '「{call}{1st}の槍は速い。突いて、退いて、また突く。不利と見れば退くのも、ランサーの戦い方だ」' }],
};
const CALL = { 武骨: '主よ、', 尊大: '聞け、', 軽薄: 'なあ、', 丁寧: 'マスター、' };
export function classIntro(state, api) {
  const f = playerOf(state);
  if (!f?.alive || !f.masterAlive || f.classIntroduced === f.servant.id) return;
  const list = INTRO[f.servant.class]; if (!list) return;
  f.classIntroduced = f.servant.id;
  const tones = inferToneTags(f.servant);
  const tp = pickTemplate(state.rng, list, {});
  const text = render(tp.t, { A: S(f), '1st': f.servant.tone.firstPerson, call: CALL[tones.find((t) => CALL[t])] || '' });
  api.log(state, text.startsWith('「') ? 'speech' : 'narr', text.startsWith('「') ? `${S(f)}：${text}` : text, `英霊の得意（${f.servant.class}）：関係する決断が解禁されると、決断タブに出る`, { factions: [f.id], chat: true });
  // 単独行動を持つ英霊は、別行動しやすいことも伝える
  if (hasSkill(f.servant, '単独行動') && !/狂/.test(f.servant.class)) api.log(state, 'speech', `${S(f)}：「それと、${f.servant.tone.firstPerson}には単独行動の心得がある。主から離れても、しばらくは魔力が持つ。別行動を命じるなら、遠慮はいらん」`, '単独行動：別行動しても弱りにくい（決断「別行動する」）', { factions: [f.id], chat: true });
}

// ---------- 常に効く得意 ----------
/** アーチャー：近くの敵を先に見つける（2区画以内。高所から見張っていれば3区画） ／ キャスターの使い魔 */
export function classPassives(state, api, track) {
  for (const f of state.factions) {
    if (!f.alive || f.hidden) continue;
    if (isArcher(f)) {
      const range = (f.watchUntil ?? -1) >= state.phaseIndex ? 3 : 2;
      for (const e of visibleEnemies(state, f)) {
        if (dist(state, f.location, e.location) > range) continue;
        const first = !(state.track?.[f.id]?.[e.id] >= state.phaseIndex);
        track(state, f, e, 1);
        if (first && f.id === state.playerId && e.location !== f.location) api.log(state, 'narr', `${S(f)}の目が、${state.map.byId[e.location].name}の${S(e)}を捉えた。`, `アーチャーの目（${range}区画以内の敵の居場所が分かる）`, { factions: [f.id] });
      }
    }
  }
}
/**
 * マスターが眠る時：見張りのできる英霊（アーチャー・千里眼）は、自動で見張りに立つ。
 * その時間帯は「高所から見張る」と同じ（3区画先まで見える）で、寝込みを襲われない。
 */
export function sleepWatch(state, api) {
  for (const f of state.factions) {
    const sleeping = f.masterAlive && f.activity === '睡眠';
    if (!sleeping) { f._sleepWatchSaid = false; continue; }
    if (!f.alive || f.split || f.hidden || !isArcher(f)) continue;
    f.watchUntil = Math.max(f.watchUntil ?? -1, state.phaseIndex);
    if (f.id === state.playerId && !f._sleepWatchSaid) {
      f._sleepWatchSaid = true;
      api.log(state, 'narr', `${f.master.name}が眠る間、${S(f)}は近くの高みに上がり、見張りに立った。`, '自動の見張り：眠っている間、3区画以内の敵の居場所が分かり、寝込みを襲われない', { factions: [f.id] });
    }
  }
}
/**
 * 自陣営の拠点・確保した霊地に、別の陣営が入り込んでいる時のお知らせ（主人公だけ・同じ相手と場所は1日1回）。
 * 主が離れている時に分かるのは：拠点に陣地（工房）がある／確保した霊地（霊脈が乱れる）。その場にいれば遭遇で分かるので出さない
 */
export function baseAlert(state, api) {
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me?.masterAlive || state.over) return;
  const mine = state.map.areas.filter((a) => (a.id === me.home) || a.owner === me.id);
  for (const a of mine) {
    if (me.location === a.id) continue; // その場にいれば、遭遇で分かる（お知らせは、離れている時だけ）
    const sense = a.id === me.home && (me.workshop || me.fort) ? '陣地の結界が震え' : a.owner === me.id ? '霊脈の乱れで' : null;
    if (!sense) continue;
    for (const e of state.factions) {
      if (e === me || !e.alive || e.hidden || e.location !== a.id) continue;
      state.baseAlertSeen ||= {}; const key = `${e.id}:${a.id}`;
      if (state.baseAlertSeen[key] === state.turn) continue;
      state.baseAlertSeen[key] = state.turn;
      const what = a.id === me.home ? '拠点' : '確保した霊地';
      const pact = pactOf(state, me, e);
      if (pact) { // 協定中の相手は【警告】にしない（2026-12-03 不具合報告：同盟相手なのに敵だと思わせていた）
        api.log(state, 'narr', `${pact.type}中の${e.master.name}の陣営が、${me.master.name}の${what}（${a.name}）に立ち寄っている。`, `${sense}、気づいた（協定中なので警告にしない）`, { factions: [me.id, e.id] });
        continue;
      }
      api.log(state, 'climax', `【警告】${S(e)}の陣営が、${me.master.name}の${what}（${a.name}）に入り込んでいる。`, `${sense}、気づいた（同じ相手と場所のお知らせは1日1回）`, { factions: [me.id, e.id], important: true });
    }
  }
}
/** ライダー：もう1区画進めるか（追う・移動先の指定・駆け抜ける時） */
export function riderExtraStep(state, f) {
  if ((!isRider(f) && !f.servant.npEffect?.乗り物) || !f.alive) return false; // 乗り物を持つ英霊もライダーのように駆ける
  if ((f.rideUntil ?? -1) >= state.phaseIndex) return true;
  return f.id === state.playerId ? !!state.playerDest : ['攻勢'].includes(f.policy);
}
/** アサシン：偵察（気配・痕跡・噂）の推理が進みやすい */
export const scoutMul = (f) => (isAssassin(f) ? 1.4 : 1);
/** キャスター：使い魔が見つかりにくい */
export const familiarStealth = (f) => (isCaster(f) ? 0.5 : 1);

// ---------- 決断 ----------
registerDecision({ key: '高所から見張る', cat: 'クラス', desc: '【アーチャー】高い場所に陣取り、1日のあいだ3区画先の敵まで見張る（今いる場所が高所か、見晴らしの良い場所の時）。近くの戦いも目撃でき、構えによっては一騎打ちに横槍の一矢を放つ',
  cond: (s, f) => {
    if (!f.alive || !isArcher(f)) return { ok: false, hidden: true };
    const a = s.map.byId[f.location];
    if (!(a.tags.includes('高所') || (a.visibility || 0) >= 3)) return { ok: false, reason: '高所か、見晴らしの良い場所にいる時だけ' };
    if ((f.watchUntil ?? -1) >= nextSlot(s)) return { ok: false, reason: 'すでに見張っている' };
    return { ok: true };
  },
  choose: () => [
    { key: 'watch', label: '見張るだけ', desc: '3区画以内の敵の居場所と、近くの戦いが分かる。手は出さない' },
    { key: 'strong', label: '見張り、戦いがあれば強い側を削る', desc: '近くの一騎打ちに横槍の一矢（強い側へ）。撃てば相手は怒り、こちらを追ってくる' },
    { key: 'weak', label: '見張り、戦いがあれば弱った側を仕留める', desc: '近くの一騎打ちに横槍の一矢（弱った側へ。倒しきることも）。撃てば相手は怒り、こちらを追ってくる' }],
  run: (s, f, api, key = 'watch') => { f.watchUntil = nextSlot(s) + PPD; f.watchStance = key; api.log(s, 'decision-done', `${S(f)}は${s.map.byId[f.location].name}の高みに陣取った。この街のすべてが、その目に映る。`, `1日のあいだ、3区画以内の敵の居場所と近くの戦いが分かる／構え：${{ watch: '見張るだけ', strong: '強い側を削る', weak: '弱った側を仕留める' }[key]}`, { factions: [f.id] }); } }, '罠を仕掛ける');
registerDecision({ key: '騎乗で駆け抜ける', cat: 'クラス', desc: '【ライダー】1日のあいだ、移動のたびに2区画まで進める。撤退もしやすい',
  cond: (s, f) => (!f.alive || !isRider(f) ? { ok: false, hidden: true } : (f.rideUntil ?? -1) >= nextSlot(s) ? { ok: false, reason: 'すでに駆けている' } : { ok: true }),
  run: (s, f, api) => { f.rideUntil = nextSlot(s) + PPD; api.log(s, 'decision-done', `${S(f)}が騎獣を呼んだ。主を乗せて、夜の街を風のように駆ける。`, '1日のあいだ、移動は2区画まで・撤退しやすい', { factions: [f.id] }); } }, '罠を仕掛ける');
// 乗り物を調達する（宝具効果.乗り物：関羽 雲長の関羽千里行から）：借りる＝1日／奪う＝2日だが、その場所で騒ぎになる
export const MOUNT = { borrowDays: 1, stealDays: 2, stealDisturb: 1,
  vehicles: ['大型のバイク', '古い軽トラック', '配達用の原付', '誰かの自転車'],
  borrow: '{S}は{v}に目を留め、持ち主に頭を下げて鍵を借り受けた。跨った瞬間、鉄の馬がいななくように唸る。――それはもう、ただの{v}ではない。伝説の名馬の名を与えられた、{S}の愛馬だった。',
  steal: '{S}は路肩の{v}を、持ち主の目の前で奪い取った。背後で上がる叫び声が、みるみる遠ざかっていく。跨った瞬間、鉄の馬がいななくように唸り――伝説の名馬の名を与えられた、{S}の愛馬になった。' };
registerDecision({ key: '乗り物を調達する', cat: 'クラス', desc: '【宝具】街の乗り物を借りるか奪うかして、伝説の名馬に変える。そのあいだ移動は2区画まで・撤退しやすい・開けた場所と市街地の戦いが少し有利',
  cond: (s, f) => (!f.alive || !f.servant.npEffect?.乗り物 ? { ok: false, hidden: true } : (f.rideUntil ?? -1) >= nextSlot(s) ? { ok: false, reason: 'すでに駆けている' } : { ok: true }),
  choose: () => [
    { key: 'borrow', label: '借りる', desc: `${MOUNT.borrowDays}日のあいだ駆けられる` },
    { key: 'steal', label: '奪う', desc: `${MOUNT.stealDays}日のあいだ駆けられる。ただし、この場所で騒ぎになり、監督役に目を付けられやすくなる` }],
  run: (s, f, api, key = 'borrow') => {
    const steal = key === 'steal'; const v = s.rng.pick(MOUNT.vehicles);
    f.rideUntil = nextSlot(s) + PPD * (steal ? MOUNT.stealDays : MOUNT.borrowDays);
    if (steal) { const a = s.map.byId[f.location]; a.disturbance = Math.round(Math.min(5, (a.disturbance || 0) + MOUNT.stealDisturb) * 100) / 100; }
    api.log(s, 'decision-done', MOUNT[key].replace(/\{S\}/g, S(f)).replace(/\{v\}/g, v), `${steal ? MOUNT.stealDays : MOUNT.borrowDays}日のあいだ、移動は2区画まで・撤退しやすい${steal ? `／騒ぎ+${MOUNT.stealDisturb}` : ''}`, { factions: [f.id] });
  } }, '罠を仕掛ける');
registerDecision({ key: '気配を消して偵察', cat: 'クラス', desc: '【アサシン】英霊だけで近くのエリア（2区画以内）に忍び込み、そこにいる敵を調べてくる。見つかりにくい',
  cond: (s, f) => {
    if (!f.alive || !isAssassin(f)) return { ok: false, hidden: true };
    if ((f.sneakDay || 0) === s.turn) return { ok: false, reason: '今日はもう忍び込んだ' };
    return { ok: true };
  },
  choose: (s, f) => s.map.areas.filter((a) => a.id !== f.location && dist(s, f.location, a.id) <= 2).map((a) => {
    const known = visibleEnemies(s, f).some((e) => e.location === a.id && s.track?.[f.id]?.[e.id] >= s.phaseIndex);
    return { key: a.id, label: `${a.name}${known ? '（敵の目撃あり）' : ''}`, desc: `距離${dist(s, f.location, a.id)}` };
  }),
  run: (s, f, api, areaId) => {
    f.sneakDay = s.turn;
    const a = s.map.byId[areaId];
    const here = visibleEnemies(s, f).filter((e) => e.location === areaId);
    if (!here.length) { api.log(s, 'decision-done', `${S(f)}は${a.name}の闇に溶け、戻ってきた。「……誰もいない」`, '偵察：敵はいなかった', { factions: [f.id] }); return; }
    for (const e of here) {
      api.intelEvent(s, f, e, 'sense', { amount: 1.4 });
      s.track ||= {}; (s.track[f.id] ||= {})[e.id] = s.phaseIndex + PPD;
    }
    api.log(s, 'decision-done', `${S(f)}は${a.name}に忍び込んだ。――${here.map((e) => S(e)).join('、')}がいる。気づかれた様子はない。`, `偵察：${here.length}騎の手がかりと居場所（1日）`, { factions: [f.id] });
  } }, '罠を仕掛ける');
registerDecision({ key: '狂化を解き放つ', cat: 'クラス', desc: '【バーサーカー】次の戦い（1日以内）で狂化の枷を外す。攻撃×1.25だが、魔力の消費が増え、主従の絆が少し下がる',
  cond: (s, f) => (!f.alive || f.servant.class !== 'バーサーカー' || !f.masterAlive ? { ok: false, hidden: true } : (f.frenzyUntil ?? -1) >= nextSlot(s) ? { ok: false, reason: 'すでに解き放っている' } : { ok: true }),
  run: (s, f, api) => { f.frenzyUntil = nextSlot(s) + PPD; f.mana = Math.max(0, f.mana - 15); api.bondChange(s, f, -2, '狂気の枷を外された', api); api.log(s, 'decision-done', `${f.master.name}は命じた。「――暴れろ」。${S(f)}の咆哮が、夜を震わせた。`, '次の戦い：攻撃×1.25（魔力−15）', { factions: [f.id] }); } }, '罠を仕掛ける');
/** 戦闘の倍率（狂化） */
export const frenzyMul = (state, f) => ((f.frenzyUntil ?? -1) >= state.phaseIndex ? 1.25 : 1);
void labelOf;
