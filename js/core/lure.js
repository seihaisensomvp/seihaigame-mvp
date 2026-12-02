// =============================================================
// lure.js — ハニートラップ（籠絡）
//   ・仕掛けられる側：打算的・狡猾なマスターや、魅惑的な英霊が誘ってくる。応じるかは自由（進んでかかりに行ける）。
//     会うたびに「籠絡度」が上がり、高いほど最悪の結果（待ち伏せ・深手・縁者の連れ去り）に近づく。
//     身内・同行者・絆の深い英霊が止めてくれることがある。相手も会うたびに情が移り、手加減するようになる。
//   ・仕掛ける側（暗躍）：決断「色仕掛けで探る」。自分で、または自分の英霊に仕掛けさせる。
//     ミイラ取りがミイラに：自分の心も相手に傾いていく。
//   恋愛・色仕掛けは成人同士のみ（drama.romanceOk）。乱数は state.rng（再現できる）
// =============================================================
import { LURE } from '../data/lure.js';
import { PPD } from '../data/rules.js';
import { registerDecision, TIME_DECISIONS } from './decisions.js';
import { registerChoice, queueDecision } from './choices.js';
import { frelAdd, frelGet, thinkingOf, parseAlign } from './bond.js';
import { affGain, track, romanceOk } from './drama.js';
import { labelFor } from './intel.js';
import { OUTING_HOOK, outing, harmKin, fresh } from './world.js';

const S = (f) => `{{S:${f.id}}}`;
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
const byId = (s, id) => s.factions.find((f) => f.id === id);
const tierOf = (v) => [...LURE.tiers].reverse().find((t) => v >= t.min).key;
const recOf = (s, key) => ((s.lure ||= {})[key] ||= { on: 0, out: 0, soft: 0, mine: 0, known: false });
const nameOf = (s, key) => { const [k, fid] = key.split(':'); const o = byId(s, fid); return k === 'M' ? o.master.name : S(o); };
export const lureTier = tierOf;

/** この相手は、主人公を籠絡しようとしているか（ゲーム開始から決まっている） */
export function isTrapper(s, key) {
  s.trappers ||= {};
  if (key in s.trappers) return s.trappers[key];
  const [kind, fid] = key.split(':'); const o = byId(s, fid);
  let v = false;
  if (o && fid !== s.playerId) {
    if (kind === 'M') v = LURE.masterPersonality.includes(o.master.personality) || LURE.masterThinking.includes(thinkingOf(o.master).key) || parseAlign(o.master.alignment || '').good < 0;
    else v = (o.servant.tone?.styleTags || []).some((t) => LURE.servantTones.includes(t)) || (o.servant.skills || []).some((k) => LURE.servantSkill.test(k.name));
  }
  s.trappers[key] = v;
  return v;
}
const alive = (s, key) => { const [k, fid] = key.split(':'); const o = byId(s, fid); return !!o && (k === 'M' ? o.masterAlive && !o.retired : o.alive) && !o.hidden; };

// =============================================================
// 仕掛けられる側：お出かけの後に判定
// =============================================================
OUTING_HOOK.after = (s, f, key, api) => {
  if (f.id !== s.playerId || !isTrapper(s, key) || !romanceOk(s, key)) return;
  const { rng } = s; const L = recOf(s, key);
  const [, fid] = key.split(':'); const o = byId(s, fid);
  const T = nameOf(s, key);
  const kin = (s.kin || []).filter((k) => k.fid === f.id && k.status === '平穏');
  const v = { A: f.master.name, T, S: S(f), loc: s.map.byId[o.location]?.name || '', K: kin[0]?.name || '' };
  const fx = { factions: [f.id, o.id] };
  // 籠絡度：観察力と、身内の顔が浮かぶほど上がりにくい
  const gain = Math.max(4, rng.int(LURE.gain[0], LURE.gain[1]) - Math.round((f.master.prof?.observe || 0) * LURE.observeReduce) - kin.length * LURE.kinReduce);
  const before = tierOf(L.on);
  L.on = Math.min(100, L.on + gain);
  L.soft = Math.min(100, L.soft + rng.int(LURE.softGain[0], LURE.softGain[1]));
  const tier = tierOf(L.on);
  const ti = LURE.tiers.findIndex((t) => t.key === tier);
  const out = [fill(fresh(s, `lure:${key}:${ti}`, LURE.talk.sweet[ti]), v)];
  // 見抜く（見抜いても、会い続けるかは自由）
  if (!L.known) {
    const p = LURE.notice.base + (f.master.prof?.observe || 0) * LURE.notice.observe;
    if (rng.chance(p)) { L.known = true; out.push(fill(LURE.talk.noticeSelf[0], v)); }
    else if (f.alive && f.bond >= LURE.notice.servantBond && rng.chance(LURE.notice.servant)) { L.known = true; out.push(fill(LURE.talk.noticeServant[0], v)); }
  }
  // 相手の情が移っていれば、手加減する（こちらに情報を漏らすことも）
  const soft = L.soft >= LURE.softAt && rng.chance(0.5);
  if (soft) {
    out.push(fill(fresh(s, `lureSoft:${key}`, LURE.talk.soft), v));
    if (rng.chance(0.4)) { out.push(fill(LURE.talk.softLeak[0], { ...v, loc: s.map.byId[o.location]?.name })); api.intelEvent(s, f, o, 'exchange', { amount: 1 }); track(s, f, o, PPD); }
  }
  api.log(s, 'affection', out.join(''), `籠絡度 ${L.on - gain}→${L.on}（${tier}）／ 相手の情 ${L.soft}${soft ? '・手加減' : ''}${L.known ? '・罠と気づいている' : ''}`, { ...fx, important: tier !== before });
  if (soft) return;
  // 籠絡度に応じた結果（段階が上がるほど重い）
  api.intelEvent(s, o, f, 'contact', { amount: 0.8 + ti * 0.4, inPerson: true });
  if (ti >= 1) {
    track(s, o, f, PPD);
    (s.kinKnown ||= {})[o.id] ||= {}; for (const k of kin) s.kinKnown[o.id][k.id] = true;
    f.will = Math.max(0, (f.will ?? 50) - 5);
    api.log(s, 'narr', fill(LURE.talk.leak[0], v), '籠絡：居場所・縁者が相手に知られた／戦意−5', { factions: [f.id] });
  }
  if (ti >= 2 && rng.chance(LURE.ambushChance)) {
    s.betrayal[o.id] = f.id; o.location = f.location; // 次に会えば、必ず奇襲される
    api.log(s, 'climax', fill(LURE.talk.ambush[0], v), '籠絡：待ち伏せ（相手がこちらを追ってくる。次に会えば必ず戦いになる）', { ...fx, important: true });
  }
  if (ti >= 3 && rng.chance(LURE.worstChance)) {
    // 最悪の結果。身内・同行者・英霊が止めてくれることも
    const stop = (kin.length && rng.chance(LURE.stopChance.kin) && 'stopKin') || (f.companion && f.companion.injured <= 0 && rng.chance(LURE.stopChance.companion) && 'stopCompanion') || (f.alive && f.bond >= 50 && rng.chance(LURE.stopChance.servant) && 'stopServant');
    if (stop) { api.log(s, 'climax', fill(LURE.talk[stop][0], v), '最悪の事態を止めてくれた（籠絡度−25）', { ...fx, important: true }); L.on = Math.max(0, L.on - 25); return; }
    if (kin.length && rng.chance(0.5)) { harmKin(s, kin[0], o, 'kidnap', api); api.log(s, 'climax', fill(LURE.talk.worstKin[0], v), '籠絡：縁者を連れ去られた', { ...fx, important: true }); }
    else { f.mHp = Math.max(1, Math.round(f.mHp - f.mMaxHp * 0.4)); api.log(s, 'climax', fill(LURE.talk.worstMaster[0], v), `籠絡：マスターが深手（生命 ${f.mHp}/${f.mMaxHp}）`, { ...fx, important: true }); }
  }
};

// 仕掛け役からの誘い（1日1回まで）
export function lureMorning(s, api) {
  const me = meOf(s); if (!me?.masterAlive || me.retired || !s.rng.chance(LURE.inviteChance)) return;
  const cands = [];
  for (const o of s.factions) {
    if (o === me || o.hidden || !s.seen?.[o.id] || frelGet(s, me, o) < -20) continue;
    for (const key of [`M:${o.id}`, `S:${o.id}`]) if (alive(s, key) && isTrapper(s, key) && romanceOk(s, key)) cands.push(key);
  }
  if (!cands.length) return;
  const key = s.rng.pick(cands);
  api.log(s, 'affection', fill(LURE.talk.invite[0], { T: nameOf(s, key) }), '誘い（応じるかは自由）', { factions: [me.id], important: true });
  queueDecision(s, { kind: 'lureInvite', target: key });
}
registerChoice('lureInvite', {
  build: (s, d, me) => {
    if (!me?.masterAlive || !alive(s, d.target)) return null;
    const L = recOf(s, d.target); const [kind, fid] = d.target.split(':'); const o = byId(s, fid); const T = kind === 'M' ? o.master.name : labelFor(s, me.id, o);
    return { title: `${T}からの誘い`, text: `${T}が、二人きりで会いたいと言っている。${L.known ? '――罠だと、分かってはいる。' : ''}（あなたの心：${tierOf(L.on)}）`, options: [
      { key: 'go', label: '会いに行く', desc: '一緒に出かける（仲は深まる。何かを探られているかもしれない）' },
      { key: 'no', label: '今日は断る', desc: '何も起きない' }] };
  },
  resolve: (s, d, key, api) => { if (key === 'go') outing(s, meOf(s), d.target, api); },
});

// =============================================================
// 仕掛ける側（暗躍）：決断「色仕掛けで探る」
// =============================================================
TIME_DECISIONS.add('色仕掛けで探る');
function playTargets(s, f) {
  const out = [];
  for (const o of s.factions) {
    if (o === f || o.hidden || !s.seen?.[o.id]) continue;
    if (o.masterAlive && !o.retired && romanceOk(s, `M:${o.id}`)) out.push(`M:${o.id}`);
    if (o.alive) out.push(`S:${o.id}`);
  }
  return out;
}
registerDecision({ key: '色仕掛けで探る', cat: '謀略', desc: '敵のマスターや英霊に近づき、心を絡め取る（成人同士のみ）。自分で、または自分の英霊に仕掛けさせる。深まるほど情報・居場所・縁者・待ち伏せ・寝返りを引き出せるが、見抜かれれば仇になる。――自分の心も、相手に傾いていく',
  cond: (s, f) => {
    if (!f.masterAlive || f.retired) return { ok: false, hidden: true };
    return playTargets(s, f).length ? { ok: true } : { ok: false, hidden: true };
  },
  choose: (s, f) => playTargets(s, f).flatMap((key) => {
    const [kind, fid] = key.split(':'); const o = byId(s, fid); const L = recOf(s, key);
    const nm = kind === 'M' ? `${o.master.name}（マスター）` : `${labelFor(s, f.id, o)}（英霊）`;
    const st = `相手の心：${tierOf(L.out)}`;
    const opts = [];
    if (romanceOk(s, key)) opts.push({ key: `${key}|self`, label: `自分で ${nm} に近づく`, desc: `${st} ／ 自分の心も揺れる` });
    if (f.alive && !f.split) opts.push({ key: `${key}|sv`, label: `英霊に ${nm} を誘惑させる`, desc: `${st} ／ 英霊の性格によっては嫌がる` });
    return opts;
  }),
  run: (s, f, api, choice) => play(s, f, choice, api) });

function play(s, f, choice, api) {
  const { rng } = s;
  const [key, agent] = String(choice).split('|');
  const [kind, fid] = key.split(':'); const o = byId(s, fid); if (!o) return;
  const L = recOf(s, key);
  const T = nameOf(s, key);
  const v = { A: f.master.name, T, S: S(f) };
  const fx = { factions: [f.id, o.id] };
  const P = LURE.play;
  const dsg = agent === 'self' ? 0 : Math.max(0, ...(f.servant.skills || []).filter((k) => /^変装/.test(k.name)).map((k) => k.value || 0)); // 英霊の変装：村娘に扮して近づく
  const charm = (agent === 'self' ? ((f.master.sheet?.params?.魅 ?? 3) - 3) * P.charmPer : ((f.servant.skills || []).some((k) => LURE.servantSkill.test(k.name)) ? P.skillBonus : 0)) + dsg * 3;
  const targetObs = kind === 'M' ? (o.master.prof?.observe || 0) : 1;
  const out = [fill(agent === 'self' ? LURE.talk.playSelf[0] : LURE.talk.playServant[0], v)];
  // 見抜かれる
  if (rng.chance((P.exposeBase + targetObs * P.exposeObserve) * Math.max(0.3, 1 - dsg * 0.15))) { // 変装が上手いほど見抜かれにくい
    out.push(fill(LURE.talk.exposed[0], v));
    frelAdd(s, f, o, -30); const r = (o.fix ||= {})[f.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.min(100, r.m + 40); r.why = '色仕掛けを見抜いた';
    L.out = 0;
    api.log(s, 'climax', out.join(''), '色仕掛けが見抜かれた（友好度−30・相手の執着+40）', { ...fx, important: true });
    return;
  }
  const gain = Math.max(4, rng.int(P.gain[0], P.gain[1]) + charm - Math.round(targetObs * P.observeReduce));
  L.out = Math.min(100, L.out + gain);
  const ti = LURE.tiers.findIndex((t) => t.key === tierOf(L.out));
  affGain(s, key, Math.round(gain / 2), '色仕掛け', api); frelAdd(s, f, o, 5);
  // 結果（相手の心が傾くほど、引き出せるものが大きい）
  api.intelEvent(s, f, o, 'exchange', { amount: 0.8 + ti * 0.5 });
  if (ti >= 1) {
    track(s, f, o, PPD * 2);
    (s.kinKnown ||= {})[f.id] ||= {}; for (const k of (s.kin || []).filter((x) => x.fid === o.id)) s.kinKnown[f.id][k.id] = true;
    out.push(fill(LURE.talk.playLeak[0], v));
  }
  if (ti >= 2) { o.will = Math.max(0, (o.will ?? 50) - 10); frelAdd(s, f, o, 10); out.push(fill(LURE.talk.playSoften[0], v)); }
  // 自分の心も傾く（自分で仕掛けた時）
  if (agent === 'self') {
    L.mine = Math.min(100, L.mine + rng.int(P.mine[0], P.mine[1]));
    if (L.mine >= 50 && rng.chance(0.5)) out.push(fill(fresh(s, `mine:${key}`, LURE.talk.playMine), v));
  } else if (f.alive) {
    const good = parseAlign(f.servant.alignment || '').good;
    if (good > 0) { out.push(fill(LURE.talk.servantGood[0], v)); api.bondChange(s, f, -4, '色仕掛けをさせられた', api); }
    else if (good < 0) { out.push(fill(LURE.talk.servantEvil[0], v)); api.bondChange(s, f, 2, '暗躍を任された', api); }
  }
  api.log(s, 'affection', out.join(''), `色仕掛け（${agent === 'self' ? '自分' : '英霊'}）：相手の心 ${L.out - gain}→${L.out}（${tierOf(L.out)}）${agent === 'self' ? `／ 自分の心 ${L.mine}` : ''}`, { ...fx, important: true });
  if (ti >= 3) queueDecision(s, { kind: 'lureHarvest', target: key });
}

// 籠絡しきった相手をどうするか
registerChoice('lureHarvest', {
  build: (s, d, me) => {
    if (!me?.masterAlive || !alive(s, d.target)) return null;
    const [kind, fid] = d.target.split(':'); const o = byId(s, fid);
    const nm = kind === 'M' ? o.master.name : labelFor(s, me.id, o);
    return { title: `${nm}は、もうこちらの手の中にある`, text: `${nm}は、${me.master.name}の言葉を疑わなくなった。どうする？`, options: [
      { key: 'ambush', label: '待ち伏せの場所へ誘い出す', desc: '相手をこちらの居場所へおびき寄せる。次に会えば必ず戦いになる' },
      { key: 'confess', label: '陣営の秘密を吐かせる', desc: '真名の手がかりが大きく進む' },
      ...(kind === 'M' ? [{ key: 'retire', label: '聖杯戦争から手を引かせる', desc: `成功すれば相手は降りる（見込み${Math.round(LURE.play.retireChance * 100)}%）` }] : []),
      { key: 'keep', label: '今はこのままにしておく', desc: '関係を続ける' }] };
  },
  resolve: (s, d, key, api) => {
    const me = meOf(s); const [kind, fid] = d.target.split(':'); const o = byId(s, fid); const L = recOf(s, d.target);
    const v = { A: me.master.name, T: nameOf(s, d.target) };
    if (key === 'ambush') { s.betrayal[me.id] = o.id; o.location = me.location; api.log(s, 'climax', fill(LURE.talk.ambushSet[0], v), '相手をおびき寄せた（次に会えば必ず戦いになる）', { factions: [me.id, o.id], important: true }); L.out = 40; }
    if (key === 'confess') { api.intelEvent(s, me, o, 'exchange', { amount: 4 }); api.log(s, 'climax', fill(LURE.talk.confess[0], v), '真名の手がかり（大）', { factions: [me.id, o.id], important: true }); L.out = 50; }
    if (key === 'retire') {
      if (s.rng.chance(LURE.play.retireChance)) { o.retired = true; o.masterAlive = false; api.log(s, 'climax', fill(LURE.talk.retire[0], v), '相手が聖杯戦争を降りた', { factions: [me.id, o.id], important: true }); if (o.alive) api.becomeStray(s, o); }
      else { api.log(s, 'narr', `${o.master.name}は首を横に振った。「それだけは、できない」`, '手を引かせられなかった', { factions: [me.id, o.id] }); L.out = 60; }
    }
  },
});
