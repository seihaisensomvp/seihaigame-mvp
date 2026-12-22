// =============================================================
// decisions.js — 主人公の「重大な決断」と、召喚・契約時の問いかけ
//
// エンジンは決断が必要な状況になると state.decQueue に積み、フェイズの終わりに1つずつ
// state.pendingDecision として提示する（その間、ゲームは進まない）。
// 画面で選ばれたら resolveDecision() で結果を反映し、次の決断があれば続けて提示する。
// DOMには触れない。
// =============================================================
import { CONTRACT_TALK, DECISION, SUMMON, ORIGIN, OVERSEER, PACT, FACTION_REL, PPD, ENCOUNTER_CHOICE } from '../data/rules.js';
import { CONTRACT_LINES, DECISION_TEXT, OVERSEER_TALK } from '../data/talk.js';
import { LONE_PATH } from '../data/lone.js';
import { inferToneTags, pickTemplate, render } from './dialogue.js';
import { bondTier, createPact, frelAdd, wishCompat, pactOf } from './bond.js';
import { threatOf, logAllianceMerits } from './diplomacy.js';
import { revealIfEndgame, actsDark } from './overseer.js';
import { labelFor } from './intel.js';
import { escapeOptions } from './skillcheck.js';
import { actIdx } from './act.js'; // 技能チェック「逃げる」

const P = (state) => state.factions.find((f) => f.id === state.playerId);
const fById = (state, id) => state.factions.find((f) => f.id === id);

// 他のファイル（decisions.js など）が選択の種類を追加できるようにする
const EXTRA = {};
export function registerChoice(kind, handler) { EXTRA[kind] = handler; }
/** 他のファイル（drama.js）から差し込む計算（成功率の目安など） */
export const CHOICE_HOOKS = { ambushOdds: null, afterEncounter: null, disposition: null, extraOptions: null, rewriteChoice: null, afterChoice: null, shapeChoice: null, beforeDecision: null }; // beforeDecision は engine.js（飛ばした時間帯のまとまりを先に置く・S4-A）。 shapeChoice は wish.js（文面と選択肢を整える）。extraOptions・rewriteChoice・afterChoice は way.js（流儀と傾向）

/** 選択を順番待ちに積む（同じ種類・対象の重複は積まない） */
export function queueDecision(state, d) {
  state.decQueue ||= [];
  if (state.decQueue.some((x) => x.kind === d.kind && x.target === d.target && x.from === d.from)) return;
  state.decQueue.push(d);
}

// ---------- 召喚・契約時の問いかけ ----------
/** 英霊の反応（絆の増減と台詞）。サーヴァント固有の「契約応答」があれば優先 */
export function contractResponse(f, q) {
  const own = f.servant.contractTalk?.[q];
  let delta = own?.delta;
  const parts = [];
  if (delta === null || delta === undefined) {
    delta = CONTRACT_TALK.base[q] || 0; parts.push(`基本${delta}`);
    for (const t of inferToneTags(f.servant)) { const v = CONTRACT_TALK.tone[t]?.[q]; if (v !== undefined) { delta += v; parts.push(`口調${t}${v >= 0 ? '+' : ''}${v}`); } }
    const dv = CONTRACT_TALK.declare[f.servant.deduction.nameDeclare]?.[q]; if (dv) { delta += dv; parts.push(`名乗り${dv >= 0 ? '+' : ''}${dv}`); }
    const sv = CONTRACT_TALK.summon[f.summon]?.[q]; if (sv) { delta += sv; parts.push(`${f.summon}${sv >= 0 ? '+' : ''}${sv}`); }
  } else parts.push('英霊固有の反応');
  return { delta, own, why: parts.join(' ') };
}

/** 問いかけを実行（主人公の選択・NPCの自動選択の両方） */
export function applyContractTalk(state, f, q, api) {
  const { rng } = state;
  const res = contractResponse(f, q);
  const fx = { factions: [f.id] };
  const tone = inferToneTags(f.servant);
  const area = state.map.byId[f.location];
  const vars = { '1st': f.servant.tone.firstPerson, end: rng.pick(f.servant.tone.endings), myName: f.servant.name };
  api.log(state, 'contract', `${f.master.name}：${CONTRACT_TALK.questions[q].label}`, '召喚直後の問いかけ', { ...fx, speaker: 'master' });
  const mood = res.delta >= 3 ? 'good' : res.delta <= -3 ? 'bad' : 'neutral';
  const masked = !!(f.servant.mask && Object.keys(f.servant.mask).length && !f.voiceFound); // 狂化の偽装：まだ言葉を交わせない（名乗れない・願いも語れない）
  const grunt = f.servant.dialogueParts?.共通?.遭遇?.[0] || '「……ウゥ……」';
  const line = masked ? `${grunt}――問いかけに、唸り声だけが返ってきた` : res.own?.lines?.length ? rng.pick(res.own.lines) : pickTemplate(rng, CONTRACT_LINES[q][mood], { tone })?.t;
  // 「真名は？」に名乗らない英霊なら、名は伏せたまま
  const safeLine = q === '真名は' && res.delta < 0 ? String(line).replace(/\{myName\}/g, '……') : line;
  if (safeLine) api.log(state, 'contract', `${api.S(f)}：${render(safeLine, vars)}`, `反応：${mood === 'good' ? '好感' : mood === 'bad' ? '反感' : '普通'}（絆${res.delta >= 0 ? '+' : ''}${res.delta}：${res.why}）`, { ...fx, speaker: 'servant' });
  api.bondChange(state, f, res.delta, `召喚時の問いかけ「${q}」`, api);
  if (q === '真名は' && res.delta >= 0 && f.selfKnown === false && !masked) api.selfReveal(state, f, 'ask');
  if (q === '願いは' && res.delta >= 0 && !masked) f.wishKnown = true;
  if (q === '令呪' && f.seals > 0) {
    f.seals--; f.obeyUntil = state.phaseIndex + CONTRACT_TALK.sealObeyPhases; api.sealMana(state, f);
    if (f.selfKnown === false) api.selfReveal(state, f, 'seal');
  }
  return res;
}
/** NPC陣営は、マスターの性格で問いかけを選ぶ */
export function npcContractTalk(state, f, api) {
  const q = f.master.origin === '巻き込まれ' ? '何者だ' : CONTRACT_TALK.npcChoice[f.master.personality] || 'よろしく';
  applyContractTalk(state, f, q, api);
}

// ---------- 状況から決断を探す（フェイズの終わり） ----------
export function scanDecisions(state, api) {
  const me = P(state); if (!me) return;
  state.decFlags ||= {};
  const F = state.decFlags;
  // 主従の危機
  if (me.alive && me.masterAlive) {
    const t = bondTier(me.bond);
    if (DECISION.bondCrisisTiers.includes(t) && !F[`crisis_${t}_${me.servant.id}`]) { F[`crisis_${t}_${me.servant.id}`] = true; queueDecision(state, { kind: 'bondCrisis', tier: t }); }
    // 願いの衝突
    if ((me.selfKnown || me.wishKnown) && me.bond >= 10 && !F[`wish_${me.servant.id}`] && wishCompat(me.master.wishTags, me.servant.wishTags).kind === 'conflict') {
      F[`wish_${me.servant.id}`] = true; queueDecision(state, { kind: 'wishConflict' });
    }
  }
  // 英霊を失った：教会に保護を求めるか
  if (!me.alive && me.masterAlive && !me.retired && !me.merged && me.loneSince !== undefined && me.loneSince !== null
    && (me.lostServant ? state.slotIdx === 0 : state.phaseIndex - me.loneSince >= DECISION.lonePromptPhases) && !F[`lone_${me.loneSince}`]) {
    F[`lone_${me.loneSince}`] = true; queueDecision(state, { kind: 'lonePath' });
  }
  // 残りわずか：最後の局面をどう迎えるか
  const foesLeft = state.factions.filter((f) => f !== me && f.alive && !f.hidden).length;
  if (me.alive && me.masterAlive && foesLeft >= 1 && foesLeft <= 2 && !F.endgame && !state.duel) { F.endgame = true; queueDecision(state, { kind: 'endgame' }); }
  // 監督役への疑念
  const o = state.overseer;
  if (o && !F.overseer && me.masterAlive && (o.suspicion[me.id] || 0) >= OVERSEER.suspicion.threshold) { F.overseer = true; queueDecision(state, { kind: 'overseerSuspicion' }); }
  // 黙って見続けた：試練の幕（第三幕）に入り、2日たったら「確信」としてもう一度（一度だけ）
  if (o && o.silentAt != null && !F.overseerSure && me.masterAlive && !o.revealed && actIdx(state) >= 3 && state.phaseIndex - o.silentAt >= OVERSEER.sureAfterDays * PPD) {
    F.overseerSure = true;
    if (actsDark(o)) queueDecision(state, { kind: 'overseerSuspicion', sure: true }); // 「確信」は黒い監督役の時だけ
    else { o.silentCleared = true; api.log(state, 'overseer', render(DECISION_TEXT.silentClear, { O: o.name }), '黙って見続けた：監督役は公正だった（疑いが晴れた）', { factions: [me.id] }); }
  }
}

/** 順番待ちから1つ取り出して提示 */
export function activateDecision(state, api) {
  if (state.pendingDecision) return;
  if (state.over && !['grailEnd', 'servantEpilogue', 'ovGrail'].includes(state.decQueue?.[0]?.kind)) return; // 終結後は聖杯の選択と英霊のエピローグだけ
  const me = P(state);
  while (state.decQueue?.length) {
    const d = state.decQueue.shift();
    const built = build(state, d, me);
    if (!built) continue;
    if (CHOICE_HOOKS.extraOptions && !d.last) { const ex = CHOICE_HOOKS.extraOptions(state, { ...d, ...built }, me); if (ex?.length) built.options = [...built.options, ...ex]; } // 決断の傾向で増える選択肢
    if (!d.last) CHOICE_HOOKS.shapeChoice?.(state, built, d, me); // 願いの衝突（wish.js）
    { const rc = CHOICE_HOOKS.recall?.(state, d); if (rc && built.text) built.text = `${built.text}\n${rc}`; } // 物語の糸：前の出来事を呼び戻す（語り部 段階4）
    if (built.told) { built.text = `${built.text}${built.told}`; delete built.told; } // 遭遇の場面の書き換え（meet.js）の後に、告発への一言を足す
    CHOICE_HOOKS.beforeDecision?.(state);
    state.decSeq = (state.decSeq || 0) + 1;
    state.pendingDecision = { id: `D${state.decSeq}`, ...d, ...built };
    const label = ['encounter', 'meet3'].includes(d.kind) ? '【遭遇】' : EXTRA[d.kind] ? '【選択】' : '【重大な選択】';
    state.pendingDecision.label = label.slice(1, -1);
    api.log(state, 'decision', `${label}${built.title}`, built.text, { factions: [state.playerId], decisionId: state.pendingDecision.id, choiceKind: d.kind, ...(['encounter', 'meet3', 'talk3'].includes(d.kind) && built.text ? { scene: built.text } : {}) }); // 遭遇の場面の入り（選択の画面の文）をログにも（作者 12-15：場面の入りが無い）
    if (d.kind === 'encounter' && built.options.some((o) => String(o.key).startsWith('skill:')) && !(state.hints ||= {}).skillEscape) { state.hints.skillEscape = true; api.log(state, 'narr', `――${me.master.name}の技能が、退き方を増やした。「確実」なら必ず逃れられる。`, '技能を使った退き方（MASTER_TEXT_DRAFT H）', { factions: [state.playerId] }); } // 一度だけの案内
    return;
  }
}

/** 決断の文面と選択肢 */
function build(state, d, me) {
  const o = state.overseer;
  if (EXTRA[d.kind]) return EXTRA[d.kind].build(state, d, me);
  switch (d.kind) {
    case 'encounter': {
      if (!me?.alive || !me.masterAlive) return null;
      const foes = d.foes.map((id) => fById(state, id)).filter((f) => f?.alive && f.location === me.location);
      if (!foes.length) return null;
      const name = (t) => labelFor(state, me.id, t);
      if (d.last) { // 最後の二騎：約束の夜は、避ける・話すを選べない（作者 12-22）
        const t = foes[0]; const odds = CHOICE_HOOKS.odds && t.masterAlive ? ` ／ ${CHOICE_HOOKS.odds(state, me, t)}` : '';
        return { title: '最後の決着', text: `残るのは、${name(t)}だけ。どちらかが倒れるまで、この戦いは終わらない。`, options: [{ key: `fight:${t.id}`, label: `${name(t)}と決着をつける`, desc: `撤退なし${odds}` }] };
      }
      const canAmbush = me.sc.combat.presence >= ENCOUNTER_CHOICE.ambushReq.presence || me.master.prof.ambush >= ENCOUNTER_CHOICE.ambushReq.ambushProf;
      const opts = [];
      // 相手の態度（敵対的／中立的／友好的）で、選べることが変わる
      const disp = (t) => (CHOICE_HOOKS.disposition ? CHOICE_HOOKS.disposition(state, me, t) : '中立');
      const DL = { 敵対: '敵対的', 中立: '中立的', 友好: '友好的' };
      for (const t of foes.slice(0, 3)) {
        // 主を失ったはぐれの英霊：死んだマスターとは話せない（2026-12-05 不具合報告 TADVJ4UJ「暗殺したのに敵が生きているような表示」）
        if (!t.masterAlive) {
          opts.push({ key: `fight:${t.id}`, label: `【はぐれ】${name(t)}を討つ`, desc: '主を失った英霊。魔力の供給がなく、放っておいてもいずれ消える' });
          if (canAmbush) opts.push({ key: `ambush:${t.id}`, label: `【はぐれ】${name(t)}に奇襲を仕掛ける`, desc: '先手を取り、最初の一撃が重くなる' });
          continue;
        }
        const dp = disp(t); const tag = `【${DL[dp]}】`;
        const odds = CHOICE_HOOKS.odds ? ` ／ ${CHOICE_HOOKS.odds(state, me, t)}` : ''; // 勝てる見込みは、選択の画面にだけ出す（ログには流さない・作者 OK 12-16）
        const ambush = canAmbush ? { key: `ambush:${t.id}`, label: `${tag}${name(t)}に${dp === '友好' ? '不意を突いて襲いかかる' : '奇襲を仕掛ける'}`, desc: `先手を取り、最初の一撃が重くなる${dp === '友好' ? '（信頼を裏切る。友好度が大きく下がる）' : ''} ／ 奇襲の成否：${CHOICE_HOOKS.ambushOdds ? CHOICE_HOOKS.ambushOdds(state, me, t) : '?'}` } : null;
        const duel = !me.split && !t.split && t.masterAlive && t.activity === '戦争' ? { key: `master:${t.id}`, label: `${tag}${t.master.name}にマスター戦を挑む`, desc: '英霊同士が牽制し合う間に、マスター同士で決着をつける（自分の生命を賭ける）' } : null;
        if (dp === '敵対') {
          opts.push({ key: `fight:${t.id}`, label: `${tag}${name(t)}を迎え撃つ`, desc: `相手は殺気立っている。話し合いの余地はない ／ マスター：${t.master.name}${odds}` });
          if (ambush) opts.push(ambush); if (duel) opts.push(duel);
        } else if (dp === '中立') {
          opts.push({ key: `fight:${t.id}`, label: `${tag}${name(t)}に戦いを挑む`, desc: `マスター：${t.master.name}${odds}` });
          if (ambush) opts.push(ambush);
          opts.push({ key: `probe:${t.id}`, label: `${tag}牽制して手の内を探る`, desc: '刃は交えず、睨み合って手がかりを得る（相手にも少し見られる）' });
          opts.push({ key: `talk:${t.id}`, label: `${tag}${t.master.name}と話し合う`, desc: '交渉を試みる（相手の友好度次第）' });
          if (duel) opts.push(duel);
        } else {
          opts.push({ key: `talk:${t.id}`, label: `${tag}${t.master.name}に声をかける`, desc: '話し合い・情報交換・協定の相談（ほぼ確実に応じてくれる）' });
          opts.push({ key: `probe:${t.id}`, label: `${tag}挨拶だけして様子を見る`, desc: '手の内を少し探る' });
          opts.push({ key: `fight:${t.id}`, label: `${tag}${name(t)}に戦いを挑む`, desc: '友好的な相手に刃を向ける（友好度が下がる）' });
          if (ambush) opts.push(ambush);
        }
      }
      opts.push({ key: 'avoid', label: '接触を避けて離れる', desc: '素早さ次第で逃げ切れる。失敗すると追いつかれる' });
      opts.push(...escapeOptions(state, me, foes.filter((t) => t.masterAlive || t.alive), name)); // 技能を使った退き方（2つまで。SKILLCHECK_DRAFT 第5節）
      opts.push({ key: 'watch', label: '成り行きに任せる', desc: 'こちらからは動かない（いつも通りの判定）' });
      // 告発の後、遭遇した相手のマスターが一度だけ触れる（OVERSEER_DRAFT 2-3 の5）
      const ov = state.overseer; const teller = ov?.accused && !ov.accuseMentioned && foes.find((t) => t.masterAlive && !t.retired);
      let told = '';
      if (teller) { ov.accuseMentioned = true; told = `\n${teller.master.name}：${ov.accuseRight ? DECISION_TEXT.accuseMeetRight : DECISION_TEXT.accuseMeetWrong}`; }
      return { title: `${state.map.byId[me.location].name}に敵の気配`, text: `${foes.map((t) => (t.masterAlive ? `${name(t)}（${t.master.name}・${DL[disp(t)]}）` : `${name(t)}（主を失ったはぐれ）`)).join('、')}が同じ場所にいる。どうする？`, options: opts, told };
    }
    case 'summonTalk': {
      if (!me?.alive || !me.masterAlive) return null;
      const opts = Object.entries(CONTRACT_TALK.questions).filter(([k]) => k !== '令呪' || me.seals > 0)
        .map(([key, q]) => ({ key, label: q.label, desc: q.desc }));
      return { title: '召喚――最初の言葉', text: `魔法陣の光が収まり、${me.servant.class}の英霊が${me.master.name}を見下ろしている。最初に何と声をかける？（英霊の反応で、絆の初期値が大きく変わる）`, options: opts };
    }
    case 'pactOffer': {
      const a = fById(state, d.from); const t = d.target && fById(state, d.target);
      if (!a?.alive || !me?.alive || pactOf(state, a, me)) return null;
      return { title: `${a.master.name}からの${d.type}の申し出`, text: `${a.master.name}（${a.servant.class}）が${d.type}を申し出てきた。${d.type === '共闘' && t ? `標的は${t.servant.class}。` : ''}期限は${PACT.turns[d.type]}日。`, options: [{ key: 'accept', label: '受ける', desc: '協定中は互いに戦わない' }, { key: 'refuse', label: '断る', desc: '友好度が少し下がる' }] };
    }
    case 'recontractChance': {
      const sv = fById(state, d.target);
      if (!sv?.alive || sv.masterAlive || me.alive || !me.masterAlive) return null;
      return { title: 'はぐれサーヴァントとの再契約', text: `主を失った${sv.servant.class}が近くにいる。令呪は残り${me.seals}画。この英霊と契約するか？`, options: [{ key: 'contract', label: '契約する', desc: '再び聖杯戦争に戻る' }, { key: 'pass', label: '見送る', desc: '別の機会を待つ' }] };
    }
    case 'lonePath':
      if (me.alive || !me.masterAlive || me.retired) return null;
      if (me.lostServant) { // 失った翌朝（作者 OK 12-22）
        const k = me.seals >= ORIGIN.recontract.needSeals ? 'seals' : 'noSeals';
        return { title: LONE_PATH.title, text: LONE_PATH[k].replace(/\{Am\}/g, me.master.name).replace(/\{A\}/g, `{{S:${me.id}}}`), options: [{ key: 'retire', ...LONE_PATH.retire }, { key: 'keep', label: LONE_PATH.keep.label, desc: LONE_PATH.keep[k] }] };
      }
      return { title: '英霊を失って', text: '英霊を失ってから時間が経った。教会に保護を求めて戦いから降りるか、それとも再契約の機会を探し続けるか。', options: [{ key: 'retire', label: '教会に保護を求める', desc: '聖杯戦争から退場する（以後は観戦）' }, { key: 'keep', label: '探し続ける', desc: 'はぐれサーヴァントを待つ' }] };
    case 'bondCrisis':
      if (!me?.alive || !me.masterAlive) return null;
      return { title: '主従の危機', text: `${me.servant.class}との関係は「${d.tier}」まで冷え込んだ。このままでは命令を聞かなくなる。`, options: [
        ...(me.seals > 0 ? [{ key: 'seal', label: '令呪で従わせる', desc: '令呪1画。しばらく不服従は起きないが、絆はさらに下がる' }] : []),
        { key: 'talk', label: '腹を割って話す', desc: `成功すれば絆が大きく回復（成功率${Math.round(DECISION.talkSuccess * 100)}%）` },
        { key: 'leave', label: '放っておく', desc: DECISION_TEXT.bondCrisisLeaveDesc }] };
    case 'wishConflict':
      return { title: '願いの衝突', text: `${me.servant.class}の願いと、${me.master.name}の願いは両立しない。聖杯を手にした時、どちらを優先する？`, options: [{ key: 'yield', label: '英霊の願いを優先すると約束する', desc: '絆が大きく上がる' }, { key: 'keep', label: '自分の願いは譲らない', desc: '絆が下がる' }, { key: 'hold', label: '答えを保留する', desc: '何もしない' }] };
    case 'rival': {
      const t = fById(state, d.target);
      if (!t?.alive || !me?.alive) return null;
      return { title: `強敵の正体――${t.servant.name}`, text: `看破した${t.servant.class}の正体は${t.servant.name}。こちらより格上の相手だ。どう向き合う？`, options: [
        { key: 'duel', label: '決戦を挑む', desc: `この相手を追い、攻撃+${Math.round((DECISION.duelMorale - 1) * 100)}%` },
        { key: 'avoid', label: '避ける', desc: 'この相手との遭遇を避けやすくなる' },
        { key: 'ally', label: '手を組めないか打診する', desc: '相手の判断次第で休戦か同盟' }] };
    }
    case 'bountyJoin': {
      const t = fById(state, d.target);
      if (!t?.alive || !me?.alive || !me.masterAlive) return null;
      return { title: '監督役の討伐令', text: `監督役${o?.name}が${t.servant.class}陣営に討伐令を出した。討伐すれば令呪一画が与えられる。`, options: [{ key: 'join', label: '討伐令に乗る', desc: 'この陣営を追う' }, { key: 'ignore', label: '無視する', desc: '自分のやり方で戦う' }] };
    }
    case 'overseerSuspicion':
      if (!me?.masterAlive) return null;
      return { title: d.sure ? DECISION_TEXT.sureTitle : '監督役への疑念', text: d.sure ? render(DECISION_TEXT.sureText, { O: o.name }) : `監督役${o.name}の振る舞いは、中立とは思えない。どうする？`, options: [
        { key: 'accuse', label: '他の陣営に告発する', desc: d.sure ? DECISION_TEXT.sureAccuseDesc : DECISION_TEXT.accuseDesc },
        { key: 'deal', label: '監督役と取引する', desc: '情報を得られる。英霊によっては嫌がる' },
        { key: 'silent', label: '黙っておく', desc: d.sure ? '何もしない（もう問われない）' : DECISION_TEXT.silentDesc }] };
    default: return null;
  }
}

/** 決断を反映する */
export function resolveDecision(state, key, api) {
  const d = state.pendingDecision; if (!d) return;
  state.pendingDecision = null;
  const me = P(state);
  const { rng } = state;
  const opt = d.options.find((x) => x.key === key);
  api.log(state, 'decided', `▶ ${opt?.label || key}`, d.title, { factions: [state.playerId], dk: d.kind }); // dk：要点で読むでは、遭遇の選択だけ残す（進行の帯を減らす・作者 OK 12-16）
  CHOICE_HOOKS.respond?.(state, d, key, api); // 語り部 段階3：応答（narrator.js・作者 OK 12-16）
  const vars = { ...api.varsOf(state, me, null, state.map.byId[me.location]), m1st: me.master.tone.firstPerson, O: state.overseer?.name };
  const fx = { factions: [me.id] };
  const origKey = key;
  const after = () => CHOICE_HOOKS.afterChoice?.(state, d, origKey, opt?.label, api); // 決断の傾向と流儀（way.js）
  if (CHOICE_HOOKS.rewriteChoice) { const r = CHOICE_HOOKS.rewriteChoice(state, d, key, api); if (r === null) { after(); activateDecision(state, api); return; } if (typeof r === 'string') key = r; }
  if (EXTRA[d.kind]) { EXTRA[d.kind].resolve(state, d, key, api); after(); activateDecision(state, api); return; }
  switch (d.kind) {
    case 'encounter': {
      const [mode, target] = key.split(':');
      state.encOrder = mode === 'skill' ? { at: d.at ?? state.phaseIndex, mode, target: null, skill: target } : { at: d.at ?? state.phaseIndex, mode, target: target || null };
      // 日常生活の途中でも、自分から動くと決めたら聖杯戦争に切り替える
      if (CHOICE_HOOKS.afterEncounter) CHOICE_HOOKS.afterEncounter(state, mode, api);
      if (['fight', 'ambush', 'master', 'talk', 'probe'].includes(mode) && me?.activity === '日常') { me.activity = '戦争'; api.log(state, 'narr', `${me.master.name}は${me.master.dailyLife || '日常'}を抜け出した。`, '日常生活→聖杯戦争', { factions: [me.id] }); }
      break;
    }
    case 'summonTalk': applyContractTalk(state, me, key, api); break;
    case 'pactOffer': {
      const a = fById(state, d.from);
      if (key === 'accept') { createPact(state, a, me, d.type, PACT.turns[d.type], d.target || null); frelAdd(state, a, me, FACTION_REL.delta.truce); api.log(state, 'diplo', `${a.master.name}との${d.type}が成立した。`, '主人公の決断', { factions: [a.id, me.id], pact: d.type }); if (d.type === '同盟') logAllianceMerits(state, a, me, api); }
      else { frelAdd(state, a, me, -3); state.pactCooldown[[a.id, me.id].sort().join('|')] = state.phaseIndex + PACT.cooldownPhases; api.log(state, 'diplo', `${a.master.name}の申し出を断った。`, '主人公の決断', { factions: [a.id, me.id] }); }
      break;
    }
    case 'recontractChance': {
      const sv = fById(state, d.target);
      if (key === 'contract' && sv?.alive && !sv.masterAlive) { api.recontract(state, me, sv, d.compat ?? 0, 1); queueDecision(state, { kind: 'summonTalk' }); }
      else state.decFlags[`pass_${d.target}_${state.phaseIndex}`] = true;
      break;
    }
    case 'lonePath':
      if (key === 'retire') { me.retired = true; api.emit(state, OVERSEER_TALK.protect, {}, { O: state.overseer?.name || '監督役', Am: me.master.name }, 'overseer', '退場（教会の保護下へ）', fx); }
      else if (me.lostServant) api.log(state, 'narr', (LONE_PATH.after[me.master.personality] || LONE_PATH.after.標準).replace(/\{Am\}/g, me.master.name), 'まだ降りない', { ...fx, keep: true });
      break;
    case 'bondCrisis':
      if (key === 'seal' && me.seals > 0) { me.seals--; api.sealMana(state, me); me.obeyUntil = state.phaseIndex + CONTRACT_TALK.sealObeyPhases; api.emit(state, DECISION_TEXT.bondCrisisSeal, {}, vars, 'narr', '令呪−1・しばらく不服従なし', fx); api.bondChange(state, me, -5, '令呪で従わせた', api); }
      if (key === 'talk') {
        if (rng.chance(DECISION.talkSuccess)) { api.emit(state, DECISION_TEXT.bondCrisisTalkOk, {}, vars, 'narr', '', fx); api.bondChange(state, me, 15, '腹を割って話した', api); }
        else { api.emit(state, DECISION_TEXT.bondCrisisTalkNg, {}, vars, 'narr', '', fx); api.bondChange(state, me, -3, '言葉が届かなかった', api); }
      }
      if (key === 'leave') api.log(state, 'narr', render(DECISION_TEXT.bondCrisisLeave, vars), '放っておいた（さらに冷えれば、また問われる）', fx);
      break;
    case 'wishConflict':
      if (key === 'yield') { api.emit(state, DECISION_TEXT.wishYield, {}, vars, 'narr', '', fx); api.bondChange(state, me, 12, '英霊の願いを優先すると約束した', api); me.promisedWish = true; }
      if (key === 'keep') { api.emit(state, DECISION_TEXT.wishKeep, {}, vars, 'narr', '', fx); api.bondChange(state, me, -6, '願いを譲らなかった', api); }
      break;
    case 'rival': {
      const t = fById(state, d.target);
      const v2 = { ...vars, B: api.S(t) };
      if (key === 'duel') { state.duelTarget = t.id; api.emit(state, DECISION_TEXT.duel, {}, v2, 'narr', `決戦の相手：${t.servant.class}（攻撃×${DECISION.duelMorale}）`, fx); }
      if (key === 'avoid') { state.avoidTargets = [...(state.avoidTargets || []), t.id]; api.emit(state, DECISION_TEXT.avoid, {}, v2, 'narr', `遭遇率${DECISION.avoidEncounter}`, fx); }
      if (key === 'ally') {
        const ev = api.evaluatePact(state, t, me, '同盟');
        const ev2 = api.evaluatePact(state, t, me, '休戦');
        const type = ev.value >= PACT.threshold.同盟 - PACT.acceptMargin ? '同盟' : ev2.value >= PACT.threshold.休戦 - PACT.acceptMargin ? '休戦' : null;
        if (type && !pactOf(state, t, me)) { createPact(state, t, me, type, PACT.turns[type]); api.log(state, 'diplo', `${t.master.name}は打診に応じた。${type}が成立した。`, `相手の評価 同盟${ev.value}/休戦${ev2.value}`, { factions: [t.id, me.id], pact: type }); }
        else { frelAdd(state, t, me, -2); api.log(state, 'diplo', `${t.master.name}は打診を拒んだ。`, `相手の評価 同盟${ev.value}/休戦${ev2.value}`, { factions: [t.id, me.id] }); }
      }
      break;
    }
    case 'bountyJoin':
      if (key === 'join') { state.bountyJoin = d.target; api.log(state, 'narr', `${me.master.name}は討伐令に乗ることにした。`, '討伐令の標的を追う', fx); }
      break;
    case 'overseerSuspicion': {
      const o = state.overseer;
      if (key === 'accuse') {
        // 告発の作り直し（OVERSEER_DRAFT 2-2）：当たれば暗躍が止まる・外れれば信用を失う。どちらでも教会の扉は閉ざされる
        const right = actsDark(o); // 裏の顔があっても、今回動いていなければ証拠はない（誤った告発）
        o.accused = true; o.accuseRight = right; o.churchClosed = true;
        const gain = right ? (d.sure ? OVERSEER.sureAccuseFrel : 6) : OVERSEER.wrongAccuseFrel; // 黙って見続けた後の告発は、証拠が確か
        api.emit(state, DECISION_TEXT.accuse, {}, vars, 'narr', `他陣営との友好度${gain > 0 ? '+' : ''}${gain}${d.sure ? '（確かな証拠）' : ''}`, fx);
        for (const x of state.factions) if (x !== me && x.alive && x.masterAlive && !x.hidden) frelAdd(state, x, me, gain);
        if (right) {
          o.exposedByAccuse = true; // 偏った討伐令・情報の横流し・令呪の回収が止まる
          api.log(state, 'overseer', render(DECISION_TEXT.accuseClosed, vars), '監督役の暗躍が止まった・教会の扉が閉ざされた（「監督役に会いに行く」が使えない）', fx);
          if (o.bounty?.unfair && o.bounty.target !== me.id) { const bt = fById(state, o.bounty.target); api.log(state, 'overseer', render(DECISION_TEXT.accuseBountyDrop, { A: bt?.servant.class || '' }), '不審な討伐令の取り下げ', {}); o.bounty = null; o.bountyEnded = state.phaseIndex; }
          o.forceReveal = !!o.hiddenFid; // 隠れた陣営がいれば、追い詰められて正体を現す
          if (!revealIfEndgame(state, api) && !o.bounty && rng.chance(0.5)) {
            o.bounty = { target: me.id, until: state.phaseIndex + OVERSEER.bountyTurns * PPD, unfair: true };
            api.emit(state, OVERSEER_TALK.bounty, {}, { O: o.name, T: o.title || '', A: me.servant.class, Am: me.master.name }, 'overseer', '報復の討伐令（主人公が標的）', {});
          }
        } else {
          api.log(state, 'narr', render(DECISION_TEXT.accuseWrong, vars), `誤った告発（監督役は公正だった）：他陣営との友好度${OVERSEER.wrongAccuseFrel}`, fx);
          api.log(state, 'overseer', render(DECISION_TEXT.accuseWrongClosed, vars), '教会の扉が閉ざされた（「監督役に会いに行く」が使えない）', fx);
        }
      }
      if (key === 'silent') {
        if (!d.sure) o.silentAt = state.phaseIndex;
        api.log(state, 'narr', render(d.sure ? DECISION_TEXT.silentAgain : DECISION_TEXT.silentDone, vars), d.sure ? '黙っておく（もう問われない）' : '黙って見続ける（試練の幕で、もう一度問われる）', fx);
      }
      if (key === 'deal') {
        o.dealt = true; o.favored = me.id;
        api.emit(state, DECISION_TEXT.dealOverseer, {}, vars, 'narr', '情報を得た', fx);
        for (const t of rng.shuffle(state.factions.filter((x) => x !== me && x.alive && !x.hidden)).slice(0, 2)) api.intelEvent(state, me, t, 'exchange', { amount: OVERSEER.leakAmount * 1.5 });
        if (me.servant.alignment.includes('秩序') || me.servant.alignment.includes('善')) api.bondChange(state, me, -4, '監督役との裏取引', api);
      }
      break;
    }
    default: break;
  }
  after();
  activateDecision(state, api); // 続けて次の決断があれば提示
}

/** 看破した敵が格上なら「強敵の正体」の決断 */
export function maybeRivalDecision(state, obs, tgt) {
  if (obs.id !== state.playerId || !obs.alive) return;
  if (threatOf(state, tgt) > threatOf(state, obs) * 1.1) queueDecision(state, { kind: 'rival', target: tgt.id });
}
export { SUMMON, ORIGIN };
