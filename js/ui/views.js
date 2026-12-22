import { motiveLabel } from '../core/motive.js';
import { tieLabel } from '../core/crossing.js';
import { relStage } from '../core/finale.js';
import { DECISION_TEXT } from '../data/talk.js';
// =============================================================
// views.js — 表示用の部品（state を受け取って HTML 文字列を返すだけ）
// =============================================================
import { LEYLINE, POLICIES, INTEL, STRATEGY, PPD as PPD_V, OVERSEER, ACTIVITY, PLAYBACK_SPEEDS } from '../data/rules.js';
import { liveRows } from '../core/live.js';
import { OVERSEER_GEN } from '../data/overseer.js';
import { stanceOf, bountyMaxOf } from '../core/overseer.js';
import { strategyLabel, strategyPolicies } from '../core/strategy.js';
import * as MY from '../core/mystic.js';
import { term } from '../data/mystic.js';
import { raceOf } from '../data/race.js';
import { stageInfo, labelFor } from '../core/intel.js';
import { describeArea, whoNote, genderWord } from '../core/dialogue.js';
import { ZONES, EDGE_TYPES, CLIMATES } from '../data/geo.js';
import { bondTier, factionTier, servantTaste, pairKey, thinkingOf } from '../core/bond.js';
import { manaPerf, fuelInfo } from '../core/engine.js';
import { intimacyMul } from '../core/diplomacy.js';
import { classProfileText } from '../core/classes.js';
import { affStage, affOf, willTier, fixOn } from '../core/drama.js';
import { FORT } from '../data/drama.js';
import { supportOf, frontPower } from '../core/formation.js';
import { aptitudes, rankLetter, speechOf } from '../core/masterSheet.js';
import { PERKS } from '../data/masterSheet.js';
import { ITEMS, RARITY } from '../data/equipment.js';
import { GLOSSARY } from '../data/glossary.js';
import { ARTS } from '../data/arts.js';
import { artLabel, aptStatus, artSeenOf } from '../core/arts.js';
import { wayOf, tendencyOf, wayDebug, WAYS } from '../core/way.js';
import { initiativeOf, temperOf } from '../core/pressure.js';
import { vowLabel, vowDebug, VOW_TYPES } from '../core/vow.js';
import { stanceLabel } from '../core/stance.js';
import { wishLabel, wishDebug } from '../core/wish.js';
import { turnLabel, turnDebug, TURN_FX_HELP, TURN_WHEN_HELP } from '../core/turn.js';
import { rulerLabel } from '../core/ruler.js';
import * as CMD from '../core/command.js';
import { actTitle, actDebug } from '../core/act.js'; // 物語の背骨：幕（S1）
import * as SK from '../core/skills.js'; // 技能・特技・英霊の得意技能
import { PRESSURE_TEXT } from '../data/way.js';
import { PRESSURE } from '../data/rules.js';

/** 用語の「？」ボタン（押すと説明が出る） */
export const qm = (term) => (GLOSSARY[term] ? `<button type="button" class="qm" data-term="${esc(term)}" aria-label="${esc(term)}とは">?</button>` : '');
const LOG_TERMS = Object.entries(GLOSSARY).filter(([, g]) => g.log).map(([k]) => k).sort((a, b) => b.length - a.length);
/** ログの文中の用語に「？」を付ける（1件のログにつき各用語1回・タグの中は触らない） */
function annotate(html) {
  const done = new Set();
  return html.split(/(<[^>]+>)/).map((part, i) => {
    if (i % 2 === 1) return part;
    let out = part;
    for (const t of LOG_TERMS) {
      if (done.has(t)) continue;
      const at = out.indexOf(t);
      if (at < 0) continue;
      done.add(t);
      out = `${out.slice(0, at + t.length)}\u0000${t}\u0001${out.slice(at + t.length)}`;
    }
    return out.replace(/\u0000([^\u0001]+)\u0001/g, (_, t) => qm(t));
  }).join('');
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v, max) => Math.max(0, Math.min(100, (v / max) * 100)).toFixed(1);

export const FACTION_COLORS = ['#e0b04a', '#5fa8ff', '#ff6b6b', '#4fd1a5', '#c084fc', '#9aa4b8', '#ff9f43', '#f472b6', '#22d3ee'];
const CLASS_GLYPH = { セイバー: '剣', アーチャー: '弓', ランサー: '槍', ライダー: '騎', キャスター: '術', アサシン: '殺', バーサーカー: '狂' };
export const colorOf = (state, fid) => FACTION_COLORS[state.factions.findIndex((f) => f.id === fid) % FACTION_COLORS.length];

// ---------- 真名の表示 ----------
export const STAGE_LABEL = ['未接触', '判明度 低', '判明度 中', '真名看破'];
const intelRec = (state, o, t) => state.intel?.[o]?.[t];
const clueText = (c) => (typeof c === 'string' ? c : c.text);

/** 主人公陣営から見た段階（自陣営・決着後は3） */
export function viewerStage(state, fid) {
  if (fid === state.playerId) return state.factions.find((f) => f.id === fid)?.selfKnown === false ? 1 : 3;
  return intelRec(state, state.playerId, fid)?.stage ?? 0;
}

/** 段階に応じた表示名：未判明 → 仮称・通り名 → 真名。own=自陣営の英霊（真名を明かされるまでは「真名未開示」） */
export function servantLabelOf(s, stage, own = false) {
  if (s.class === '未契約') return 'サーヴァント不在';
  if (stage >= 3) return `${s.name}（${s.class}）`;
  if (own) return `${s.class}（真名未開示）`;
  if (stage >= 1) return `${String(s.deduction.epithet || s.deduction.alias).replace(/の?(セイバー|ランサー|アーチャー|ライダー|キャスター|アサシン|バーサーカー|ルーラー|アヴェンジャー|シールダー|ムーンキャンサー|アルターエゴ|フォーリナー|プリテンダー)$/, '')}の${s.class}`; // 古いセーブの「〇〇のバーサーカー」も二重にしない
  return `${s.class}（未判明）`;
}
export const servantLabel = (f, stage, own = false) => servantLabelOf(f.servant, stage, own);

/** 文中の {{S:F3}} を、いまの判明段階の呼び名にする（あらすじ・振り返り用・HTMLエスケープ済み） */
export function namesNow(state, text, who = null) { // who：書かれた時の英霊 { 陣営id: { sv, st } }。契約し直して英霊が替わっていたら、当時の英霊の名前で出す
  return rubyHtml(esc(String(text ?? '').replace(/⟪\/?L⟫/g, ''))).replace(/\{\{S:(F\d+)\}\}/g, (m, fid) => {
    const f = state.factions.find((x) => x.id === fid); if (!f) return m;
    const w = who?.[fid]; const old = w && w.sv && w.sv !== f.servant.id && state.servantById?.[w.sv];
    if (old) return `<b class="sv-name">${esc(servantLabelOf(old, w.st ?? 3, fid === state.playerId))}</b>`;
    return `<b class="sv-name">${esc(servantLabelOf(f.servant, viewerStage(state, fid), fid === state.playerId))}</b>`;
  });
}

/** ルビ：青空文庫と同じ書き方「｜漢字《よみ》」（先頭の「｜」が要る。「《噂の断片》」のような今ある括弧はそのまま）。STYLE.md 5-2 */
const RUBY = /｜([^｜《》\n]+)《([^《》\n]+)》/g;
export const rubyHtml = (html) => String(html).replace(RUBY, '<ruby>$1<rt>$2</rt></ruby>');
/** 文字だけで写す時（コピー・あらすじ）：「漢字（よみ）」に */
export const rubyPlain = (text) => String(text).replace(RUBY, '$1（$2）');
/** ログ本文中の {{S:F3}} を、そのログ時点の段階で名前に置き換える */
function renderNames(html, e, state, opt) {
  html = rubyHtml(html);
  html = html.replace(/⟪L⟫/g, '<span class="lore-text">').replace(/⟪\/L⟫/g, '</span>'); // 英霊が語る来歴・夢で見た記憶
  return html.replace(/\{\{S:(F\d+)\}\}/g, (m, fid) => {
    const f = state.factions.find((x) => x.id === fid);
    if (!f) return m;
    // そのログの時点の英霊（再契約で入れ替わっても、過去ログは当時の英霊の名前のまま）
    const sv = state.servantById?.[e.svid?.[fid]] || f.servant;
    const own = fid === state.playerId;
    const stage = e.stg?.[fid]?.[state.playerId] ?? (own ? (f.selfKnown === false ? 1 : 3) : 0); // 名前の見え方の記録が無い時は、いまの状態で
    const debug = opt.spoiler && stage < 3 ? `<small class="true-name">〔${esc(sv.name)}〕</small>` : '';
    return `<b class="sv-name s${stage}">${esc(servantLabelOf(sv, stage, own))}</b>${debug}`;
  });
}

export const namesNowText = (text, state) => namesNow(state, rubyPlain(text)).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

// ---------- 状態行 ----------
export function statusLine(state, pending = false) {
  const alive = state.factions.filter((f) => f.alive).length;
  const reading = (pending ? ' <span class="reading">― ログ再生中</span>' : '') + (observerMode(state) && !state.over ? ` <span class="reading">― ${(() => { const me = state.factions.find((f) => f.id === state.playerId); return !me?.masterAlive ? '主人公のマスターは倒れた（観戦モード）' : me.retired ? '主人公は聖杯戦争を降りた（観戦モード）' : '主人公陣営は脱落（観戦モード）'; })()}</span>` : '');
  if (state.over) {
    const w = state.factions.find((f) => f.id === state.winner);
    return `<span class="over">聖杯戦争 終結</span> ― 第${state.turn}日 ／ 勝者: ${w ? esc(`${w.master.name} & ${w.servant.class}（${w.servant.name}）`) : 'なし'}`;
  }
  const slot = state.slot || (state.phase === 'day' ? '昼' : '夜');
  const ph = `<span class="${state.phase === 'day' ? 'ph-day' : 'ph-night'}">${esc(slot)}</span>`;
  return `第${state.turn}日 ・ ${ph} ／ 残存 ${alive} 騎${reading}`;
}

// ---------- 陣営カード ----------
/** 主人公から見てその陣営の位置が分かるか（同じエリアか隣） */
function locationKnown(state, f, opt) {
  if (opt.spoiler || f.id === state.playerId || !f.alive || state.over) return true;
  const me = state.factions.find((x) => x.id === state.playerId);
  if (!me) return true;
  if (state.disclosed?.[me.id]?.[f.id]) return true; // 拠点・所在を開示し合った陣営
  return f.location === me.location || state.map.byId[me.location]?.neighbors.includes(f.location);
}
const frelOf = (state, a, b) => state.frel?.[pairKey(a, b)] ?? 0;

/** 潜伏中の監督役陣営は、ネタバレ・内部数値ONの時だけ見える */
const visibleFaction = (state, f, opt) => !f.hidden || opt.spoiler;

export function factionCards(state, opt) {
  return state.factions.filter((f) => visibleFaction(state, f, opt)).map((f) => {
    const me = f.id === state.playerId;
    const stage = state.over ? 3 : viewerStage(state, f.id);
    const area = state.map.byId[f.location];
    const knowLoc = locationKnown(state, f, opt);
    const showStats = me || opt.spoiler || state.over || !f.alive;
    const owned = state.map.areas.filter((a) => a.owner === f.id);
    const tagHtml = showStats ? [
      ...f.tags.map((t) => `<span class="tag warn">${esc(t)}</span>`),
      ...owned.map((a) => `<span class="tag good">霊脈:${esc(a.name)}</span>`),
      `<span class="tag">令呪 ${'◆'.repeat(f.seals)}${'◇'.repeat(Math.max(0, f.master.seals - f.seals))}</span>`,
      `<span class="tag">方針:${esc(f.policy)}</span>`,
    ].join('') : '';
    // 英霊の性別：主人公の英霊と、一度でも間近で見た英霊だけ（2026-12-05 感想「性別が分かりづらい」）
    const sg = (me || state.seen?.[f.id] || opt.spoiler || state.over) ? genderWord(f.servant.gender) : '';
    const label0 = servantLabel(f, stage, me);
    const label = !sg ? label0 : /）$/.test(label0) ? label0.replace(/）$/, `・${sg}）`) : `${label0}（${sg}）`; // 「ロビンフッド（アサシン・女性）」
    // 再契約：同じ英霊が二つのカードに出るので、どちらにも行き先・来歴を書く（2026-12-05 不具合報告「ライダーが2人いる」）
    const mergedTo = f.merged ? state.factions.find((x) => x.id === f.merged) : null;
    const mergedFrom = state.factions.find((x) => x.merged === f.id && x.servant === f.servant);
    const debugName = opt.spoiler && stage < 3 ? `<small class="true-name">〔${esc(f.servant.name)}〕</small>` : '';
    const bars = showStats ? `
      ${f.alive ? `<div class="bar-label"><span>霊基${qm('霊基')}</span><span>${Math.round(f.sHp)} / ${f.sMaxHp}</span></div>
      <div class="bar hp"><i style="width:${pct(f.sHp, f.sMaxHp)}%"></i></div>` : `<div class="f-sub dead-line">英霊：${mergedTo ? `${esc(mergedTo.master.name)}と再契約（今はそちらの陣営で戦っている）` : '消滅'}</div>`}
      ${!f.masterAlive ? `<div class="f-sub dead-line">マスター：${f.retired ? '退場（教会の保護下）' : '死亡'}</div>` : `<div class="bar-label"><span>マスター魔力${qm('マスター魔力')}</span><span>${Math.round(f.mana)} / ${f.manaMax}</span></div>
      <div class="bar mana"><i style="width:${pct(f.mana, f.manaMax)}%"></i></div>
      <div class="bar-label"><span>マスター生命${qm('マスター生命')}</span><span>${f.mHp} / ${f.mMaxHp}</span></div>
      <div class="bar mhp"><i style="width:${pct(f.mHp, f.mMaxHp)}%"></i></div>`}
      ${f.svManaMax && f.alive ? `<div class="bar-label"><span>英霊の魔力の蓄え（${esc(manaPerf(f).label)}）${qm('英霊の蓄え')}</span><span>${Math.round(f.svMana)} / ${f.svManaMax}</span></div>
      <div class="bar svmana"><i style="width:${pct(Math.max(0, f.svMana), f.svManaMax)}%"></i></div>` : ''}
      ${f.masterAlive && !f.retired && !ACTIVITY.useFatigue && f.activity ? `<div class="bar-label"><span>マスターの過ごし方</span><span>${esc(ACT_LABEL[f.activity] || f.activity)}</span></div>` : ''}
      ${f.masterAlive && !f.retired && ACTIVITY.useFatigue ? `<div class="bar-label"><span>マスターの眠気${f.activity ? `（${esc(ACT_LABEL[f.activity] || f.activity)}）` : ''}${qm('眠気')}</span><span>${Math.round(f.fatigue || 0)} / 100</span></div>
      <div class="bar fatigue"><i style="width:${pct(f.fatigue || 0, 100)}%"></i></div>` : ''}
      ${f.alive && f.will !== undefined ? `<div class="bar-label"><span>戦意（${esc(willTier(f.will))}）${qm('戦意')}</span><span>${Math.round(f.will)} / 100</span></div>
      <div class="bar will"><i style="width:${pct(f.will, 100)}%"></i></div>` : ''}`
      : '<div class="f-sub">霊基・魔力：不明（ネタバレ表示で確認できます）</div>';
    // 出自・状態：はぐれ／脱落マスター（再契約を探す）／再契約で吸収／教会へ
    const status = f.merged ? `再契約で合流${mergedTo ? `（英霊は${mergedTo.master.name}の陣営へ）` : ''}` : f.retired ? '教会の保護下' : !f.alive && f.masterAlive ? '英霊を失った' : f.alive && !f.masterAlive ? 'はぐれ' : mergedFrom ? `再契約（${mergedFrom.master.name}を失った英霊と契約し直した）` : null;
    const where = f.alive || (f.masterAlive && !f.retired && !f.merged) ? (knowLoc ? esc(area?.name || '') : '所在不明') : f.merged ? '合流' : '脱落';
    return `<div class="faction ${me ? 'is-player' : ''} ${f.alive ? '' : 'is-dead'}" style="--fc:${colorOf(state, f.id)}">
      <div class="f-head"><span class="f-cls">${esc(label)}${debugName}</span><span>${where}</span></div>
      ${status ? `<div class="f-status">${esc(status)}${status === '英霊を失った' ? `（令呪${f.seals}画・${f.seals >= 1 ? 'はぐれサーヴァントとの再契約を探している' : '再契約できない'}）` : status === 'はぐれ' ? '（主を探している・魔力供給なし）' : ''}</div>` : ''}
      ${f.summon && (me || opt.spoiler) ? `<div class="f-sub">召喚：${esc(f.summon)}${f.master.catalyst && f.summon === '触媒召喚' ? `（触媒：${esc(f.master.catalyst)}）` : ''}${f.master.origin && f.master.origin !== '正規' ? ` ／ 出自：${esc(f.master.origin)}` : ''}${me && f.selfKnown === false ? ' ／ <b class="warn-text">英霊はまだ真名を明かしていない</b>' : ''}</div>` : ''}
      <div class="f-sub">マスター: ${esc(f.master.name)}${esc(whoNote(f.master.gender, f.master.age) || (f.master.age ? `（${f.master.age}歳）` : ''))}${f.masterAlive ? '' : '（死亡）'}${me ? ' ／ <b>主人公陣営</b>' : ''}</div>
      ${(me || opt.spoiler) && (f.master.role || V_daily(f)) ? `<div class="f-sub">${f.master.role ? `役職：${esc(f.master.role)}` : ''}${f.master.role && V_daily(f) ? ' ／ ' : ''}${V_daily(f) ? `日常：${esc(f.master.dailyLife)}${f.dailyOff ? '（休んでいる）' : ''}` : ''}</div>` : ''}
      ${me ? playerGroups(state, f, opt, { bars, tagHtml }) : f.merged ? bars /* 再契約で合流した陣営：英霊の情報は合流先のカードにまとめる */ : `${bars}
      ${opt.spoiler || stage >= 3 ? servantTraitBlock(f) : ''}
      ${seenMasterLine(f)}
      ${(opt.spoiler || stage >= 3) && f.alive && SK.forteOf(f.servant).length ? `<div class="f-sub">得意技能：${esc(SK.forteOf(f.servant).join('・'))}（技能を手伝える）</div>` : ''}
      <div class="tags">${tagHtml}</div>
      ${relationBlock(state, f, opt)}
      ${enemyIntelBlock(state, f, stage, opt)}
      ${f.companion && opt.spoiler ? companionBlock(f) : ''}`}
      ${opt.stats && (me || opt.spoiler) ? internalBlock(f) : ''}
    </div>`;
  }).join('');
}

const ACT_LABEL = { 戦争: '聖杯戦争中', 睡眠: '睡眠中', 日常: '日常生活中' };
const V_daily = (f) => f.master.dailyLife && f.master.dailyLife !== 'なし';
/** 敵のマスター：見た技能・指揮（相手が技能で退いた・新しい戦い方を使ったのを見ると出る。MASTER_TEXT_DRAFT G） */
function seenMasterLine(f) {
  const parts = [];
  if (f.skillSeen?.length) parts.push(`技能：${f.skillSeen.join('・')}（見た）`);
  if (f.cmdSeen && (f.cmdSeen.tactics || f.cmdSeen.link)) parts.push(`指揮：${[f.cmdSeen.tactics ? `戦術 ${f.cmdSeen.tactics}以上` : '', f.cmdSeen.link ? `連携 ${f.cmdSeen.link}以上` : ''].filter(Boolean).join('・')}（見た）`);
  return parts.length ? `<div class="f-sub">マスターの${esc(parts.join(' ／ '))}</div>` : '';
}
/** 英霊の燃費とクラスの得手不得手（文章） */
function servantTraitBlock(f) {
  const fu = fuelInfo(f); const cp = classProfileText(f.servant);
  return `<div class="fuel-line">燃費${qm('燃費')}：<b>${esc(fu.grade)}</b>（宝具の燃料：${esc(fu.tier)}・1回およそ${fu.npCost}）${fu.reasons.length ? `<br><small>理由：${esc(fu.reasons.join('・'))}</small>` : ''}</div>
    ${cp ? `<div class="f-sub">${esc(f.servant.class)}の得意：${esc(cp.strengths.join('・') || '—')} ／ 苦手：${esc(cp.weaknesses.join('・') || 'なし')}${cp.exceptions.length ? `（例外：${esc(cp.exceptions.join('・'))}は苦手ではない）` : ''}</div>` : ''}`;
}

/** 敵陣営：看破ゲージ＋段階ごとに見える情報＋見つけた手がかり */
function enemyIntelBlock(state, f, stage, opt) {
  const rec = intelRec(state, state.playerId, f.id);
  if (!rec) return '';
  const pctV = state.over ? 100 : rec.pct;
  const me = state.factions.find((x) => x.id === state.playerId);
  const rows = stageInfo(f.servant, f.sc, state.over ? 3 : stage, me?.servant);
  const clues = (rec.clues || []).map(clueText);
  return `<div class="intel-block">
    <div class="bar-label"><span>看破ゲージ（${STAGE_LABEL[state.over ? 3 : stage]}）${qm('看破ゲージ')}</span><span>${pctV}%</span></div>
    <div class="bar gauge s${state.over ? 3 : stage}"><i style="width:${pctV}%"></i><em style="left:40%"></em><em style="left:80%"></em></div>
    ${rows.length ? `<dl class="intel-rows">${rows.map((r) => `<dt class="t-${r.tier}">${esc(r.label)}</dt><dd>${esc(r.text)}</dd>`).join('')}</dl>` : '<p class="f-sub">まだ接触していない。</p>'}
    ${clues.length ? `<ul class="clue-list">${clues.slice(-4).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
  </div>`;
}

/** 自陣営：自分の真名が誰に割れているか（相手に突きつけられて「知っている」分だけ） */
function ownIntelBlock(state, f, opt) {
  const exposed = state.factions.filter((o) => o !== f && o.alive).map((o) => ({ o, r: intelRec(state, o.id, f.id) }))
    .filter(({ r }) => r && (r.revealed && (r.announced || opt.spoiler)));
  if (!exposed.length) return '<div class="intel-block"><span class="f-sub">真名：まだどの陣営にも割れていない（はず）</span></div>';
  return `<div class="intel-block"><span class="f-sub">真名露見：${exposed.map(({ o, r }) => `${esc(o.servant.class)}陣営${r.announced ? '' : '<small>（相手は黙っている）</small>'}`).join('、')}</span></div>`;
}

// ---------- 主人公の欄：グループごとに色分け（2026-12-04 作者の要望：陣営ページを分かりやすく） ----------
//   いまの状態／主従／英霊／マスター／装備・陣地／縁・つながり。見出しを押すと畳める（畳んだものは覚えておく）
const FG_KEY = 'seihai.factionGroupsClosed';
const fgClosed = (() => { try { return new Set(JSON.parse(localStorage.getItem(FG_KEY) || '[]')); } catch { return new Set(); } })();
/** グループを開いた・畳んだ（main.js から呼ぶ） */
export function rememberGroupToggle(key, open) {
  if (open) fgClosed.delete(key); else fgClosed.add(key);
  try { localStorage.setItem(FG_KEY, JSON.stringify([...fgClosed])); } catch { /* 保存できなくても動く */ }
}
const fgroup = (key, title, inner) => (inner && inner.trim() ? `<details class="fgroup fg-${key}" data-fg="${key}"${fgClosed.has(key) ? '' : ' open'}><summary>${esc(title)}</summary><div class="fg-body">${inner}</div></details>` : '');
const dlRows = (rows) => (rows.length ? `<dl class="intel-rows">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : '');
const R = (k, v, g = '') => [`${esc(k)}${qm(g)}`, v]; // v は HTML（呼ぶ側で esc する）
const labelRow = (k, L) => (L ? [R(k, `<b>${esc(L.head)}</b>${L.sub ? `<br><small>${esc(L.sub)}</small>` : ''}`)] : []);

/** 主人公の欄の中身（グループごと） */
function playerGroups(state, f, opt, { bars, tagHtml }) {
  const G = { state: [], bond: [], servant: [], master: [], gear: [], tie: [] };
  const alive = f.masterAlive;
  // いまの状態
  if (alive) G.state.push(R('所持金', `${Math.round(f.money || 0).toLocaleString('ja-JP')}円`));
  for (const [k, v, g] of liveRows(f)) G.state.push(R(k, esc(v), g)); // ライブのできる英霊：話題度・人気度
  const stateHtml = `${bars}<div class="tags">${tagHtml}</div>${dlRows(G.state)}`;
  // 主従
  let bondHtml = '';
  if (alive) {
    const tier = bondTier(f.bond); const w = ((f.bond + 100) / 2).toFixed(1); const taste = servantTaste(f.servant);
    G.bond.push(R('英霊の願い', f.selfKnown === false ? '<span class="unknown">（真名を明かすまで語らない）</span>' : esc(f.servant.wish || '（語らない）')));
    G.bond.push(R('マスターの願い', esc(f.master.wish || '（未設定）')));
    if (f.id === state.playerId) {
      if (state.act) G.bond.push(R('今の幕', `<b>${esc(actTitle(state))}</b>${state.act.hist.length > 1 ? `<br><small>${state.act.hist.slice(0, -1).map((h) => esc(actTitle(state, h.idx ?? ['summon', 'contact', 'mid', 'trial', 'final', 'end'].indexOf(h.key)))).join(' → ')} → 今</small>` : ''}`));
      G.bond.push(R('流儀', `<b>${esc(wayOf(f.master))}</b>：${esc(WAYS[wayOf(f.master)].short)}<br><small>決断の傾向：${esc(tendencyOf(f).join('・') || 'まだはっきりしない')}。流儀に沿った決断で絆が深まり、貫いてきたマスターは土壇場で踏みとどまる。傾向がはっきりすると、選べることが増える</small>`));
      if (f.alive) G.bond.push(R('主導権', `${esc(initiativeOf(f) ? PRESSURE_TEXT.initiative[initiativeOf(f)] : PRESSURE_TEXT.calm)}${f.way?.promise != null ? `<br><small>英霊との約束：あと${Math.max(0, f.way.promise - state.phaseIndex)}時間帯のうちに、英霊どうしで戦う</small>` : ''}`));
      G.bond.push(...labelRow('日常', stanceLabel(state, f)), ...labelRow('誓い', vowLabel(state, f)), ...labelRow('裁定者', rulerLabel(state, f)), ...labelRow('転機', turnLabel(state, f)), ...labelRow('願い', wishLabel(state, f)));
    }
    G.bond.push(R('好む方針', esc(taste.like.join('・') || '-')), R('嫌う方針', esc(taste.dislike.join('・') || '-')));
    if (state.lover) { const [k, id] = state.lover.split(':'); const t = state.factions.find((x) => x.id === id); if (t) G.bond.push(R('恋人', esc(k === 'M' ? t.master.name : id === f.id ? '自分の英霊' : labelFor(state, state.playerId, t)), '親愛')); }
    bondHtml = `<div class="bar-label"><span>主従の絆（<b class="bt-${tier}">${tier}</b>）${qm('絆')}</span><span>${f.bond}</span></div>
    <div class="bar bond"><i style="width:${w}%"></i><em style="left:50%"></em></div>${dlRows(G.bond)}${opt.stats ? `<div class="internal">絆の初期値：${(f.bondInit || []).map(([k, v]) => `${esc(k)} ${v >= 0 ? '+' : ''}${v}`).join('／')}</div>` : ''}`;
  }
  // 英霊
  if (f.alive && SK.forteOf(f.servant).length) G.servant.push(R('得意技能', `${esc(SK.forteOf(f.servant).join('・'))}<br><small>技能を手伝える${f.discipleOf === f.servant.id ? '（師弟：手伝いが大きい）' : ''}${Object.keys(f.master.learnedFrom || {}).length ? ` ／ 教わった技能：${esc(Object.values(f.master.learnedFrom).flat().join('・'))}` : ''}</small>`, '得意技能'));
  if (alive) G.servant.push(R('得意な戦い方', `${esc(strategyLabel(f.servant) || '-')}<br><small>向いている方針をとると、攻撃・防御×${STRATEGY.fitMul}（${esc(strategyPolicies(f.servant).join('・') || '-')}）</small>`));
  if (supportOf(f.servant) > 0) G.servant.push(R('隊列', esc(`${f.servant.formation === '英霊前衛' ? '英霊前衛（マスター前衛にもできる）' : 'マスター前衛・英霊は後衛'}（支援${supportOf(f.servant)}／マスターの攻撃力${frontPower(f.master)}）`), '隊列'));
  if (f.split?.infil && f.infil) { const t = state.factions.find((x) => x.id === f.infil.target); const left = Math.max(0, Math.ceil((f.infil.until - state.phaseIndex) / PPD_V)); G.servant.push(R('潜入中', esc(`英霊は${t ? `${t.master.name}の陣営` : '敵の陣営'}に潜入中（期限まであと${left}日）。マスターは拠点でひとり`), '別行動')); }
  else if (f.split) G.servant.push(R('別行動', esc(`英霊は単独で行動中${f.split.companion ? `（同行者は${f.split.companion === 'master' ? 'マスター' : '英霊'}と）` : ''}`), '別行動'));
  const servantHtml = `${servantTraitBlock(f)}${dlRows(G.servant)}${ownIntelBlock(state, f, opt)}${alive ? profileBlock(f, opt, false) : ''}`;
  // マスター・装備・縁
  if (alive) {
    const M = G.master;
    if (f.master.art) M.push(R('戦闘術', esc(`${artLabel(f.master.art)}：${ARTS[f.master.art.name]?.note || ''}`), '戦闘術'));
    { const ap = aptStatus(f.master); M.push(R('武術の素養', esc(`${ap.name}${ap.state}――${ap.note}`), '武術の素養')); }
    if (f.master.sheet) {
      const ap = aptitudes(f.master);
      M.push(R('適性', esc(Object.entries(ap).map(([k, v]) => `${k}${v}`).join('・')), '適性'));
      // 指揮（戦術・連携。MASTER_SYSTEM_DRAFT 3-1）：主人公（と検証の内部数値）だけ。ほかの陣営は「？」
      if (f.id === state.playerId || opt.stats) M.push(R('指揮', `戦術 ${CMD.dots(CMD.tacticsLv(f))} ・ 連携 ${CMD.dots(CMD.linkLv(f))}<br><small>戦術：攻撃+${CMD.tacticsLv(f) * 2}%・退く成功+${CMD.tacticsLv(f) * 5}%${CMD.tacticsLv(f) >= 3 ? '・奇襲を見抜く' : ''} ／ 連携：被害−${CMD.linkLv(f) * 2}%・宝具+${CMD.linkLv(f) * 3}%（共に戦った回数 ${CMD.togetherCount(f)}）${CMD.commandActive(f) ? '' : ' ／ いまは効いていない（マスターと英霊が離れている）'}</small>`, '指揮'));
      if (!(f.id === state.playerId || opt.stats)) M.push(R('指揮', f.cmdSeen ? [f.cmdSeen.tactics ? `戦術 ${f.cmdSeen.tactics}以上（見た）` : '', f.cmdSeen.link ? `連携 ${f.cmdSeen.link}以上（見た）` : ''].filter(Boolean).join(' ・ ') : '？', '指揮')); // 新しい戦い方を使ったのを見ると、その分だけ出る（MASTER_TEXT_DRAFT G）
      if (f.id === state.playerId || opt.stats) { M.push(R('技能', `${esc(SK.skillLine(f.master))}<br><small>技能（得意なもの）。●が多いほど得意</small>`, '技能')); if (SK.tokugiOf(f.master).length) M.push(R('特技', esc(SK.tokugiLine(f.master)), '特技')); }
      else M.push(R('技能', f.skillSeen?.length ? `${esc(f.skillSeen.join('・'))}（見た）` : '？', '技能')); // 相手が技能で退いたのを見ると出る
      const pk = Object.entries(f.master.sheet.perks).map(([k, v]) => `${k}${rankLetter(v)}`);
      if (pk.length) M.push(R('パーク', esc(pk.join('・')), 'パーク'));
      if (f.master.sheet.fate) M.push(R('運命', esc(`${f.master.sheet.fate.type}${f.master.sheet.fate.detail.length ? `（${f.master.sheet.fate.detail.join('・')}）` : ''}`), '運命'));
      if (f.master.sheet.archetypes.length || f.master.sheet.extraRoles.length) M.push(R('人となり', esc([...f.master.sheet.extraRoles, ...f.master.sheet.archetypes].join('・'))));
      if (f.id === state.playerId) M.push(R('話し方', esc(speechOf(f.master)))); // 話し方の型（作者 OK 12-17。本性は見せない）
      const fs = Object.keys(f.fearSeen || {});
      if (fs.length) M.push(R('苦手なもの', esc(fs.join('・'))));
    }
    if (raceOf(f.master)) M.push(R('種族', `${esc(f.master.race)}${f.master.realAge ? `（稼働${f.master.realAge}年）` : ''}<br><small>${esc(raceOf(f.master).note)}</small>`));
    if (MY.describe(f.master).length || f.master.elementDormant || f.master.sealed) M.push(R('マスターの神秘', `${MY.describe(f.master).map((x) => `<b>${esc(x.kind === '起源' ? term('起源') : x.kind)}：${esc(x.name)}</b> ${esc(x.note)}${x.cost ? `<br><small>代償：${esc(x.cost)}</small>` : ''}`).join('<br>')}${f.master.elementDormant && f.master.element ? `${MY.describe(f.master).length ? '<br>' : ''}<b>魔術属性：${esc(f.master.element)}</b> <small>（まだ眠っている）</small>` : ''}${f.master.sealed ? `<br><b>${esc(term('封印指定'))}</b> <small>${esc(term('協会'))}の${esc(term('執行者'))}に狙われている</small>` : ''}`));
    const gr = Object.entries(f.growth || {}).filter(([, v]) => v > 0).map(([k, v]) => `${{ magic: '魔術', body: '体術', observe: '観察', scheme: '策謀', ambush: '奇襲' }[k] || k}+${v}`);
    if (gr.length) M.push(R('成長', esc(gr.join('・')), '素質'));
    if ((f.master.aptitude || []).length || (f.servant.teach || []).length) M.push(R('素質×指導', esc(`${(f.master.aptitude || []).join('・') || '—'} × ${(f.servant.teach || []).join('・') || '—'}`), '指導'));
    M.push(R('所属・好み', esc(`${f.master.affiliation || '無所属'} ／ 好物 ${f.master.favorites.join('・') || '-'} ／ 趣味 ${f.master.hobbies.join('・') || '-'} ／ 思考：${thinkingOf(f.master).key}`)));
    // 装備・陣地
    if (f.gear) {
      const it = (u) => (u && f.items?.[u] ? ITEMS[f.items[u].id] : null);
      const lab = (u) => { const x = it(u); return x ? `${x.name}〔${RARITY[x.rarity].label}〕` : 'なし'; };
      G.gear.push(R('武器', esc(lab(f.gear.武器)), '装備'), R('防具', esc(lab(f.gear.防具)), '装備'), R('礼装', esc(f.gear.礼装.map(lab).join('・') || 'なし'), '装備'));
      if (f.gear.bag.length) G.gear.push(R('道具袋', esc(f.gear.bag.map(lab).join('・')), '装備'));
    }
    if (f.fort) G.gear.push(R('陣地', esc(`${FORT.levels[f.fort].name}（${FORT.levels[f.fort].desc}）`), '陣地'));
    else if (f.workshop) G.gear.push(R('陣地', 'あり', '陣地'));
    if (f.familiars?.length) G.gear.push(R('使い魔', esc(f.familiars.map((x) => state.map.byId[x.area]?.name).join('・')), '使い魔'));
    // 縁・つながり
    const kin = (state.kin || []).filter((k) => k.fid === f.id);
    if (kin.length) G.tie.push(R('縁者', esc(kin.map((k) => `${k.name}（${k.rel}・${k.status}${k.threat ? '・狙われている' : ''}）`).join('、'))));
    const ties = (state.ties || []).filter((t) => t.known && [t.a, t.b].includes(f.id)).map((t) => `${state.factions.find((x) => x.id === (t.a === f.id ? t.b : t.a))?.master.name}（${t.key}）`);
    if (ties.length) G.tie.push(R('因縁', esc(ties.join('、'))));
    const fx = Object.entries(f.fix || {}).filter(([, r]) => Math.max(r.s || 0, r.m || 0) >= 40).map(([id, r]) => { const t = state.factions.find((x) => x.id === id); return t ? `${labelFor(state, state.playerId, t)}陣営 ${Math.round(Math.max(r.s, r.m))}${r.s >= r.m ? '（英霊）' : '（マスター）'}` : ''; }).filter(Boolean);
    if (fx.length) G.tie.push(R('因縁', esc(fx.join('、')), '因縁'));
  }
  const sh = f.master.sheet;
  const maskHtml = alive && sh ? `<details class="mask"><summary>詳しい能力（マスクデータ・普段は見なくて大丈夫）</summary><dl class="intel-rows"><dt>能力</dt><dd>${esc(Object.entries(sh.params).map(([k, v]) => `${k}${rankLetter(v)}`).join(' ') || '-')}</dd><dt>性格の5因子</dt><dd>${esc(Object.entries(sh.big5).map(([k, v]) => `${k.replace(/性|傾向/, '')}${rankLetter(v)}`).join(' ') || '-')}</dd><dt>練度（計算後）</dt><dd>${esc(Object.entries(f.master.prof).map(([k, v]) => `${{ magic: '魔術', scheme: '策謀', ambush: '奇襲', terrain: '環境利用', body: '体術', observe: '観察' }[k] || k}${rankLetter(v)}`).join(' '))}</dd><dt>性格・思考</dt><dd>${esc(`${f.master.personality}・${f.master.thinking || '-'}`)}</dd><dt>パークの効果</dt><dd>${esc(Object.keys(sh.perks).map((k) => `${k}：${PERKS[k].note}`).join(' ／ ') || '-')}</dd></dl></details>` : '';
  const tieHtml = `${dlRows(G.tie)}${f.companion ? companionBlock(f) : ''}`;
  return [
    fgroup('state', 'いまの状態', stateHtml),
    fgroup('bond', '主従', bondHtml),
    fgroup('servant', '英霊', servantHtml),
    fgroup('master', 'マスター', `${dlRows(G.master)}${maskHtml}`),
    fgroup('gear', '装備・陣地', dlRows(G.gear)),
    fgroup('tie', '縁・つながり', tieHtml),
  ].join('');
}

/** 判明した英霊の好み（未判明は「？」。内部数値ONで全部表示） */
function profileBlock(f, opt, withMaster = true) {
  const s = f.servant; const k = f.know || { fav: [], hate: [], hobby: [], affil: false };
  const row = (label, all, known) => {
    const shown = opt.spoiler ? all.map((x) => (known.includes(x) ? x : `〔${x}〕`)) : known;
    const rest = all.length - known.length;
    return `<dt>${label}</dt><dd>${esc(shown.join('・') || (all.length ? '' : '-'))}${!opt.spoiler && rest > 0 ? `<span class="unknown">${'？'.repeat(Math.min(rest, 3))}</span>` : ''}</dd>`;
  };
  return `<div class="profile"><div class="f-sub">英霊について分かったこと（会話で判明）</div><dl class="intel-rows">
    ${row('好物', s.favorites, k.fav)}${row('嫌いなもの', s.hates, k.hate)}${row('趣味', s.hobbies, k.hobby)}
    <dt>生前の所属</dt><dd>${k.affil || opt.spoiler ? esc(s.affiliation || '-') + (k.affil ? '' : '〔未判明〕') : '<span class="unknown">？</span>'}</dd>
  </dl>
  ${withMaster ? `<div class="f-sub">マスター：${esc(f.master.affiliation || '無所属')} ／ 好物 ${esc(f.master.favorites.join('・') || '-')} ／ 趣味 ${esc(f.master.hobbies.join('・') || '-')} ／ 思考：${esc(thinkingOf(f.master).key)}</div>` : ''}</div>`;
}

/** 敵陣営：主人公陣営との友好度・拠点の開示・休戦 */
function relationBlock(state, f, opt) {
  const v = frelOf(state, state.playerId, f.id);
  const tier = factionTier(v);
  const p = activePact(state, state.playerId, f.id);
  const im = p?.type === '同盟' ? intimacyMul(state, f, state.factions.find((x) => x.id === state.playerId)) : null;
  const pactTag = p ? `<span class="tag good">${esc(p.type)}中${p.type === '共闘' ? `（標的：${esc(state.factions.find((x) => x.id === p.target)?.servant.class || '')}）` : ''}・残り${Math.max(1, Math.ceil((p.until - (state.phaseIndex ?? 0) + 1) / PPD_V))}日${im ? `・裏切りやすさ×${im.mul}` : ''}</span>` : '';
  const disclosed = state.disclosed?.[state.playerId]?.[f.id];
  const home = disclosed ? state.map.byId[f.home]?.name : null;
  const affil = state.affilKnown?.[state.playerId]?.[f.id] || opt.spoiler ? f.master.affiliation : null;
  const th = opt.spoiler ? `<span class="tag">思考:${esc(thinkingOf(f.master).key)}</span>` : '';
  const artK = f.masterAlive ? (opt.spoiler ? (f.master.art ? artLabel(f.master.art) : null) : artSeenOf(state, state.playerId, f.id)) : null; // 敵のマスターの武術：戦った・話した時に分かる
  const artTag = artK ? `<span class="tag">武術${qm('戦闘術')}：${esc(artK)}</span>` : '';
  const affM = f.masterAlive ? affStage(state, `M:${f.id}`) : null; const affS = f.alive ? affStage(state, `S:${f.id}`) : null;
  const seen = state.seen?.[f.id];
  const affTag = seen && (affM || affS) ? `<span class="tag aff">親愛${qm('親愛')}：${affM ? `マスター ${esc(affM)}` : ''}${affM && affS ? '・' : ''}${affS ? `英霊 ${esc(affS)}` : ''}${opt.stats ? `（${Math.round(affOf(state, `M:${f.id}`))}/${Math.round(affOf(state, `S:${f.id}`))}）` : ''}</span>` : '';
  const me = state.factions.find((x) => x.id === state.playerId);
  const fx = me ? fixOn(me, f.id) : 0; const fxr = f.fix?.[state.playerId];
  const fixTag = fx >= 40 ? `<span class="tag warn">因縁${qm('因縁')}：こちらから ${Math.round(fx)}</span>` : '';
  const fixTag2 = (opt.stats || opt.spoiler) && fxr && Math.max(fxr.s, fxr.m) >= 40 ? `<span class="tag warn">相手からの因縁 ${Math.round(Math.max(fxr.s, fxr.m))}</span>` : '';
  return `<div class="rel-line"><span class="tag rel-${tier}">関係：${tier}${opt.stats ? ` ${v}` : ''}</span>${pactTag}${affTag}${fixTag}${fixTag2}${home ? `<span class="tag">拠点：${esc(home)}（開示）</span>` : ''}${affil ? `<span class="tag">所属：${esc(affil)}</span>` : ''}${artTag}${th}</div>`;
}

/** 有効な協定（表示用：スナップショットの pacts を使う） */
function activePact(state, a, b) {
  const p = state.pacts?.[pairKey(a, b)];
  if (!p || p.until < (state.phaseIndex ?? 0)) return null;
  if (p.type === '共闘' && !state.factions.find((x) => x.id === p.target)?.alive) return null;
  return p;
}

function companionBlock(f) {
  const c = f.companion; const d = c.data;
  const st = !f.masterAlive ? '<span class="tag warn">マスター不在</span>' : c.injured > 0 ? `<span class="tag warn">負傷 残り${c.injured}フェイズ</span>` : '<span class="tag good">同行中</span>';
  const gear = ['武器', '防具', '礼装'].map((k) => c.gear?.[k] && ITEMS[f.items?.[c.gear[k]]?.id]).filter(Boolean).map((it) => it.name); // 同行者に持たせた装備（core/compGear.js）
  return `<div class="companion">同行者：<b>${esc(d.name)}</b>（${esc(d.role)}）${st}${gear.length ? `<span class="hint">　持たせた装備：${esc(gear.join('・'))}</span>` : ''}</div>`;
}

const bdText = (bd) => bd.map(([k, v]) => `${esc(k)} ${typeof v === 'number' && v >= 0 ? '+' : ''}${esc(v)}`).join('／');

function internalBlock(f) {
  const c = f.sc.combat; const m = f.mc; const s = f.servant;
  const sr = s.statRanks;
  return `<div class="internal">
    <table>
      <tr><td>強さ重み</td><td><b>${f.sc.power.value}</b>（素 ${f.sc.power.raw}）<br>${bdText(f.sc.power.breakdown)}</td></tr>
      <tr><td>魔力消費重み</td><td><b>${f.sc.mana.value}</b> ／ 維持${f.sc.mana.costs.upkeep}・攻撃${f.sc.mana.costs.attack}・宝具${f.sc.mana.costs.np}<br>${bdText(f.sc.mana.breakdown)}</td></tr>
      <tr><td>霊格</td><td><b>${f.sc.spirit}</b>（騒乱の起こしやすさ。1.3以上は居るだけで騒乱が溜まる）</td></tr>
      <tr><td>実効能力</td><td>攻${c.atk} 防${c.def} 速${c.spd} 幸${c.luck} 対魔力${c.antiMagic} 気配遮断${c.presence} 階層${c.tier}</td></tr>
      <tr><td>ランク</td><td>筋${esc(sr.str)} 耐${esc(sr.end)} 敏${esc(sr.agi)} 魔${esc(sr.mag)} 幸${esc(sr.luk)} 宝${esc(sr.np)}</td></tr>
      <tr><td>推理</td><td>推理難度 <b>${f.servant.deduction.difficulty}</b> ／ 重み ${Object.entries(f.servant.deduction.weights).map(([k, v]) => `${esc(k)}${v}`).join(' ')} ／ 名乗り:${esc(f.servant.deduction.nameDeclare)}</td></tr>
      <tr><td>人間の練度</td><td><b>${m.proficiency}</b>${f.master.ageGroup ? `［${esc(f.master.ageGroup)}の補正込み］` : ''}（${bdText(m.proficiencyBreakdown)}）<br>回路 質${esc(f.master.circuits.qualityRank)} 量${esc(f.master.circuits.quantityRank)} → 最大魔力${m.manaMax} 回復${m.manaRegen}/フェイズ ／ 階層${m.tier} ／ 性格:${esc(f.master.personality)} ／ 得意地形:${esc(f.master.terrainTags.join('・') || 'なし')}</td></tr>
      <tr><td>戦績</td><td>交戦${f.record.battles} 撃破${f.record.kills}</td></tr>
    </table>
  </div>`;
}

// ---------- マップ ----------
export function mapSvg(state, opt) {
  const W = 1000; const H = 620;
  const { areas, byId } = state.map;
  const X = (a) => a.x * W; const Y = (a) => a.y * H;
  const k = opt.mini ? 2 : 1; // スマホの小さな地図では文字と印を大きく
  // 地形（ランダム生成の舞台のみ）：ゾーンの格子と川
  const T = state.map.terrain;
  let terrain = '';
  if (T) {
    const cw = W / T.cols; const ch = H / T.rows;
    terrain = T.grid.map((row, r) => row.map((z, c) => `<rect x="${(c * cw).toFixed(1)}" y="${(r * ch).toFixed(1)}" width="${(cw + 0.5).toFixed(1)}" height="${(ch + 0.5).toFixed(1)}" fill="${ZONES[z].color}"/>`).join('')).join('');
    if (T.river) terrain += `<polyline points="${T.river.map(([x, y]) => `${(x * W).toFixed(0)},${(y * H).toFixed(0)}`).join(' ')}" fill="none" stroke="#3d7ac0" stroke-width="10" stroke-opacity="0.55" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  // 道：種類ごとに色・太さ・破線を変える
  const edges = (state.map.edges || []).map((e) => {
    const a = byId[e.a]; const b = byId[e.b]; const t = EDGE_TYPES[e.type] || EDGE_TYPES.道路;
    const label = opt.mapDetail ? `<text x="${((X(a) + X(b)) / 2).toFixed(0)}" y="${((Y(a) + Y(b)) / 2 - 4).toFixed(0)}" text-anchor="middle" font-size="11" fill="#9aa4c4">${esc(e.type)}</text>` : '';
    return `<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" stroke="${t.color}" stroke-width="${t.width}" ${t.dash ? `stroke-dasharray="${t.dash}"` : ''} stroke-linecap="round"><title>${esc(e.type)}：${esc(a.name)}〜${esc(b.name)}</title></line>${label}`;
  });
  const leyColor = { 通常: '#4a5070', 小霊地: '#6a7fd0', 中霊地: '#a58bff', 大霊地: '#ffd27a' };
  const nodes = areas.map((a) => {
    const g = LEYLINE[a.leyline].grade;
    const r = 22 + g * 5;
    const owner = a.owner ? `<circle cx="${X(a)}" cy="${Y(a)}" r="${r + 5}" fill="none" stroke="${colorOf(state, a.owner)}" stroke-width="3" stroke-dasharray="6 4"/>` : '';
    // 騒乱度：赤い波紋（戦闘の残響。近くの陣営を引き寄せる）
    const dist = a.disturbance || 0;
    const riot = dist > 0 ? `<circle cx="${X(a)}" cy="${Y(a)}" r="${r + 10 + dist * 4}" fill="#b8323f" fill-opacity="${(0.06 + dist * 0.04).toFixed(2)}" stroke="#ff6b6b" stroke-opacity="0.5" stroke-width="1.5"><title>騒乱度 ${dist}（感度${a.riotSens}・静まりやすさ${a.riotDecay}）</title></circle>` : '';
    const detail = opt.mapDetail
      ? `<text x="${X(a)}" y="${Y(a) + r + 30}" text-anchor="middle" font-size="13" fill="#8b92ad">${esc(a.id)}｜${esc(a.leyline)}｜${esc(a.tags.join('・'))}</text>` : '';
    const dest = opt.dest === a.id ? `<circle cx="${X(a)}" cy="${Y(a)}" r="${r + 9}" fill="none" stroke="#4fd1c5" stroke-width="4"/><text x="${X(a)}" y="${Y(a) - r - 12}" text-anchor="middle" font-size="16" font-weight="700" fill="#4fd1c5">移動先</text>` : '';
    const pick = opt.pick?.has(a.id) ? `<circle cx="${X(a)}" cy="${Y(a)}" r="${r + 8}" fill="#4fd1c5" fill-opacity="0.18" stroke="#4fd1c5" stroke-width="3" stroke-dasharray="5 4"/>` : '';
    const dim = opt.pick && !opt.pick.has(a.id) ? ' opacity="0.45"' : '';
    const fld = a.field && a.field.until >= state.phaseIndex ? `<circle cx="${X(a)}" cy="${Y(a)}" r="${r + 9}" fill="none" stroke="#ffd98a" stroke-width="2" stroke-dasharray="6 3" pointer-events="none"><title>『${esc(a.field.name)}』展開中</title></circle>` : '';
    return `<g class="map-node" data-area="${esc(a.id)}"${dim}><circle cx="${X(a)}" cy="${Y(a)}" r="${r + 18}" fill="transparent"/>${riot}${owner}${pick}${dest}${fld}<circle cx="${X(a)}" cy="${Y(a)}" r="${r}" fill="#141827" stroke="${leyColor[a.leyline]}" stroke-width="${g ? 3 : 1.5}"/>
      <text x="${X(a)}" y="${Y(a) + r + 15 * k}" text-anchor="middle" font-size="${15 * k}" fill="#dfe2ee" stroke="#0d0f16" stroke-width="${k > 1 ? 4 : 0}" paint-order="stroke">${esc(a.name)}</text>${detail}</g>`;
  });
  // 陣営マーカー
  const markers = [];
  areas.forEach((a) => {
    const here = state.factions.filter((f) => f.alive && f.location === a.id && locationKnown(state, f, opt) && visibleFaction(state, f, opt));
    here.forEach((f, i) => {
      const ang = (i / Math.max(1, here.length)) * Math.PI * 2 - Math.PI / 2;
      const rr = here.length > 1 ? 13 * k : 0;
      const cx = X(a) + Math.cos(ang) * rr; const cy = Y(a) + Math.sin(ang) * rr;
      const me = f.id === state.playerId;
      markers.push(`<g pointer-events="none"><circle cx="${cx}" cy="${cy}" r="${11 * k}" fill="${colorOf(state, f.id)}" stroke="${me ? '#fff' : '#000'}" stroke-width="${me ? 2.5 * k : 1}"/>
        <text x="${cx}" y="${cy + 5 * k}" text-anchor="middle" font-size="${13 * k}" font-weight="700" fill="#0d0f16">${CLASS_GLYPH[f.servant.class] || '?'}</text>
        <title>${esc(servantLabel(f, state.over ? 3 : viewerStage(state, f.id)))} / ${esc(f.master.name)}</title></g>`);
    });
  });
  // 自陣営の印：拠点（陣地）・使い魔・別行動中のマスター
  const own = [];
  const me = state.factions.find((f) => f.id === state.playerId);
  if (me && !state.over) {
    const badge = (a, dx, dy, txt, fill, title, r = 9) => {
      const cx = X(a) + dx * k; const cy = Y(a) + dy * k;
      own.push(`<g pointer-events="none"><circle cx="${cx}" cy="${cy}" r="${r * k}" fill="${fill}" stroke="#0d0f16" stroke-width="${1.5 * k}"/><text x="${cx}" y="${cy + 4 * k}" text-anchor="middle" font-size="${11 * k}" font-weight="700" fill="#0d0f16">${txt}</text><title>${esc(title)}</title></g>`);
    };
    const home = byId[me.home];
    if (home && me.masterAlive) {
      const fortName = me.fort ? ['', '結界', '工房', '要塞', '神殿'][me.fort] : '';
      own.push(`<circle cx="${X(home)}" cy="${Y(home)}" r="${(22 + LEYLINE[home.leyline].grade * 5) + 14}" fill="none" stroke="${colorOf(state, me.id)}" stroke-width="${2 * k}" stroke-dasharray="2 5" pointer-events="none"/>`);
      badge(home, -26, -22, '拠', '#e0b04a', `自分の拠点${fortName ? `（陣地：${fortName}）` : ''}`);
      if (fortName) badge(home, 26, -22, '陣', '#4fd1c5', `陣地：${fortName}`);
    }
    for (const fam of me.familiars || []) { const a = byId[fam.area]; if (a) badge(a, 24, 18, '使', '#c58bff', '自分の使い魔', 8); }
    // 拠点を明かし合った陣営：その陣営の色で「拠」の印（その陣営の色の点線の輪）
    for (const o of state.factions) {
      if (o === me || !o.masterAlive || o.hidden || !state.disclosed?.[me.id]?.[o.id]) continue;
      const h = byId[o.home]; if (!h) continue;
      own.push(`<circle cx="${X(h)}" cy="${Y(h)}" r="${(22 + LEYLINE[h.leyline].grade * 5) + 10}" fill="none" stroke="${colorOf(state, o.id)}" stroke-width="${1.5 * k}" stroke-dasharray="1 4" pointer-events="none"/>`);
      badge(h, 26, 22, '拠', colorOf(state, o.id), `${o.master.name}の拠点（開示）`, 8);
    }
    if (me.split && me.masterAlive && home) badge(home, -24, 20, '主', '#ffffff', `マスター（${me.master.name}）は拠点に残っている`, 10);
    if (me.infil && me.alive) { const t = state.factions.find((x) => x.id === me.infil.target); const a = byId[me.location]; if (a) badge(a, 0, -30, '潜', '#ff8a5c', `自分の英霊は${t ? `${t.master.name}の陣営` : '敵の陣営'}に潜入中（マスターとは別行動）`, 10); }
  }
  return `<svg viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="戦域図">${terrain}${edges.join('')}${nodes.join('')}${markers.join('')}${own.join('')}</svg>`;
}
/** 情報タブの「地図」：エリアの説明 */
export function areaInfoHtml(state, areaId, opt) {
  const a = state.map.byId[areaId]; if (!a) return '';
  const me = state.factions.find((f) => f.id === state.playerId);
  const here = state.factions.filter((f) => f.alive && f.location === a.id && locationKnown(state, f, opt) && visibleFaction(state, f, opt));
  const owner = a.owner && state.factions.find((f) => f.id === a.owner);
  const notes = [];
  if (me?.home === a.id) notes.push(`自分の拠点${me.fort ? `（陣地：${['', '結界', '工房', '要塞', '神殿'][me.fort]}）` : ''}`);
  if ((me?.familiars || []).some((x) => x.area === a.id)) notes.push('自分の使い魔がいる');
  if (state.overseer?.churchId === a.id) notes.push(`監督役${state.overseer.name}の教会`);
  if (state.playerDest === a.id) notes.push('移動先に指定中');
  const first = { pick: (arr) => (arr && arr.length ? arr[0] : undefined) }; // 説明文は毎回同じものを
  const desc = describeArea(first, a);
  return `<div class="card area-info"><h2>${esc(a.name)}</h2>
    ${desc ? `<p>${esc(desc)}</p>` : ''}
    ${a.field && a.field.until >= state.phaseIndex ? `<p class="field-note">◇ 『${esc(a.field.name)}』が展開中（${esc(state.factions.find((f) => f.id === a.field.owner)?.id === state.playerId ? '自陣営' : '他陣営')}・あと${a.field.until - state.phaseIndex + 1}時間帯${a.field.oath?.length ? `・誓約：${esc(a.field.oath.join('・'))}` : ''}）</p>` : ''}
    <dl class="intel-rows"><dt>地形</dt><dd>${esc(a.tags.join('・') || '-')}</dd><dt>霊脈</dt><dd>${esc(a.leyline)}${owner ? `（${esc(owner.id === me?.id ? '自陣営' : `${labelFor(state, state.playerId, owner)}陣営`)}が確保）` : ''}</dd>
    <dt>騒乱度</dt><dd>${a.disturbance || 0}</dd><dt>いる陣営</dt><dd>${here.length ? here.map((f) => esc(servantLabel(f, viewerStage(state, f.id), f.id === state.playerId))).join('、') : '（分かる範囲では）いない'}</dd>
    ${notes.length ? `<dt>メモ</dt><dd>${esc(notes.join('・'))}</dd>` : ''}</dl>
    <button data-area-dest="${esc(a.id)}">${state.playerDest === a.id ? '移動先の指定を解除' : 'ここを移動先にする'}</button></div>`;
}

export function mapDetailTable(state) {
  const rows = state.map.areas.map((a) => {
    const here = state.factions.filter((f) => f.alive && f.location === a.id).map((f) => `<span style="color:${colorOf(state, f.id)}">${esc(f.servant.class)}</span>`).join(' ');
    const owner = a.owner ? state.factions.find((f) => f.id === a.owner) : null;
    const L = LEYLINE[a.leyline];
    return `<tr><td>${esc(a.id)}</td><td>${esc(a.name)}<br><small>${esc(a.locId)}</small></td><td>${esc(a.tags.join('・'))}</td>
      <td>${esc(a.leyline)}<br><small>回復+${L.regen} 遭遇+${L.encounter}</small></td>
      <td>${a.disturbance ? `<b style="color:#ff6b6b">${a.disturbance}</b>` : '-'}<br><small>感度${a.riotSens} 減衰${a.riotDecay}</small></td>
      <td>${esc((a.geo || []).join('・'))}<br><small>見晴らし${a.visibility}</small></td>
      <td>${owner ? `<span style="color:${colorOf(state, owner.id)}">${esc(owner.servant.class)}</span>` : '-'}</td>
      <td>${here || '-'}</td><td><small>${a.neighbors.map((n) => `${esc(n)}:${esc(state.map.edgeType ? state.map.edgeType(a.id, n) : '')}`).join('<br>')}</small></td></tr>`;
  }).join('');
  return `<div class="table-scroll"><table><thead><tr><th>ID</th><th>名称</th><th>タグ</th><th>霊地の格</th><th>騒乱</th><th>地理</th><th>霊脈所有</th><th>在陣営</th><th>隣接</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---------- ログ ----------
/** フィルタ（ログ詳細OFFならsystemを隠す / 自陣営のみ）で見せるかどうか */
/**
 * 見せるかどうか。通常は主人公陣営の視点：主人公陣営が関わるログだけ。
 * ネタバレ表示ONなら他陣営のログも見せる。
 */
/** フレーバー（読み物）：情景描写・日常会話・心の声・戦闘中の台詞。省略しても進行は追える */
export function isFlavor(e) {
  if (e.chat) return false; // フキダシで呼んだ会話は、フレーバー省略中でも必ず見せる
  return !!e.flavor || ['talk', 'interlude', 'thought'].includes(e.kind) || (e.kind === 'speech' && !e.important);
}
export function isLogVisible(e, state, opt) {
  if (e.kind === 'system' && !opt.logDetail) return false;
  if (opt.noFlavor && isFlavor(e)) return false;
  if (e.byAct) return false; // 幕が変わる夜の章の終わり（幕の見出しが代わり）
  if (e.fold) return false; // 今日の二人にまとめた場面（1日の終わりの1枚で読む・⑤）
  if (e.noted && !opt.logDetail) return false;
  if (sysHidden(e, opt)) return false; // 要点で読む：仕組みの行は時間帯の終わりの1行に（⑥-A・作者 12-15） // 情報だけの行：「手帳に書き留めた」の1行で代わりに見せる（S4-B）
  if (e.quiet && !opt.quietFull) return false; // 静かな時間帯の細かいログ（1行の要約で代わりに見せる）
  if (!opt.spoiler && !observerMode(state) && e.factions && !e.factions.includes(state.playerId)) return false;
  return true;
}
/** 主人公陣営が脱落したら観戦モード（全陣営のログを流す） */
export function observerMode(state) {
  const me = state.factions.find((f) => f.id === state.playerId);
  // 英霊もマスターも失った／マスターが倒れた／退場した → 観戦（全陣営のログを流す）
  return !!me && (!me.masterAlive || me.retired || (!me.alive && (me.merged || me.seals < 1)));
}
const otherView = (e, state) => e.factions && !e.factions.includes(state.playerId);

/**
 * 最高潮の回収の読む速さ：段落ごとに、前の段落を読み終えた頃に次を出す。{ at:[各段落が出る時刻ms], total:全部を読み終えるまでms }
 * 「ゆっくり読む」はその速さで、それ以外（固定の秒数・速め も）は読書ペースで（最高潮は読み飛ばさせない）
 */
export function recallPace(e, pace) {
  const sp = pace === 'ゆっくり読む' ? PLAYBACK_SPEEDS.ゆっくり読む : PLAYBACK_SPEEDS.読書ペース;
  const len = (t) => String(t).replace(/\{\{S:F\d+\}\}/g, '英霊名英霊名').replace(/\n/g, '').length;
  const at = []; let t = 0;
  for (const p of [e.text, ...(e.lines || [])]) { at.push(t); t += Math.round(sp.base + len(p) * sp.perChar); }
  return { at, total: t };
}
/** ログ1件分のHTML */
export function logEntryHtml(e, state, opt, isNew = false) {
  const anim = isNew ? ' is-new' : '';
  const spoil = opt.spoiler && otherView(e, state) ? ' spoiler' : '';
  if (e.kind === 'sep') {
    const lines = (e.summary || []).filter((l) => typeof l === 'string' || opt.spoiler || l.fid === state.playerId)
      .map((l) => (typeof l === 'string' ? l : l.text));
    const sum = opt.stats && lines.length
      ? `<ul class="sep-summary">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
      : (opt.stats && e.level !== 'situation' ? '<div class="sep-summary none">（変化なし）</div>' : '');
    const dg = e.level === 'phase' && keyOnlyOn(opt) ? slotDigest(state, e) : '';
    return `<div class="log-sep ${e.level}${spoil}${anim}" role="separator"><span>${esc(e.text)}</span>${dg ? `<div class="sep-digest">${esc(dg)}</div>` : ''}${sum}</div>`;
  }
  const detail = opt.logDetail && e.detail ? `<span class="log-detail">└ ${esc(e.detail)}</span>` : '';
  if (e.kind === 'reveal') {
    // 真名看破の特殊演出
    return `<div class="log-reveal${e.self ? ' self' : ''}${spoil}${anim}">
      <div class="rv-title">${esc(e.text)}</div>
      ${e.scene ? `<div class="rv-scene">${esc(e.scene)}</div>` : ''}
      ${(e.lines || []).length ? `<ul>${e.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${detail}</div>`;
  }
  const mine = e.factions?.includes(state.playerId) ? ' mine' : '';
  if (e.kind === 'act') { // 幕の見出し（S1）：章扉より一段大きく
    const ln = (e.lines || []).map((l) => `<p class="act-text">${renderNames(esc(l), e, state, opt)}</p>`).join('');
    return `<div class="log-act${spoil}${anim}" role="heading" aria-level="2"><div class="act-title">―― ${esc(e.text)} ――</div>${ln}${detail}</div>`;
  }
  if (e.kind === 'recall') { // 最高潮の回収：まとまり1つ・行ごとに改行・段落の間を少し空ける（金色の細い線）。新しく出た時は、段落を1つずつ読む速さで出す
    const at = isNew && !opt.bulk ? recallPace(e, opt.pace).at : null;
    const para = (t, i) => { const sp = /^\{\{S:F\d+\}\}：/.test(t); return `<p class="rc-${sp ? 'speech' : 'line'}${at ? ' rc-in' : ''}"${at ? ` style="animation-delay:${at[i]}ms"` : ''}>${renderNames(esc(t), e, state, opt).replace(/\n/g, '<br>')}</p>`; };
    return `<div class="log-recall${mine}${spoil}${anim}">${[e.text, ...(e.lines || [])].map(para).join('')}${detail}</div>`;
  }
  if (e.kind === 'chapterEnd') {
    const pts = (e.lines || []).map((l) => `<li>${renderNames(esc(l), e, state, opt)}</li>`).join('');
    return `<div class="log-chapter-end${spoil}${anim}"><div class="ce-title">${esc(e.text)}</div><div class="ce-label">今日のまとめ</div><ul>${pts}</ul>${e.hook ? `<p class="ce-hook">${esc(e.hook)}</p>` : ''}<p class="ce-note">― ここで中断しても大丈夫です（オートセーブされます）―</p>${detail}</div>`;
  }
  if (e.kind === 'today') { // 今日の二人（⑤）：場面の名前＋最後の1行。押すと全部読める
    const nm = (t) => renderNames(esc(t), e, state, opt);
    const pts = (e.scenes || []).map((c) => `<li><span class="td-name">${esc(c.title)}</span>　${nm(c.last)}</li>`).join('');
    const full = (e.scenes || []).map((c) => `<div class="td-scene"><div class="td-head">${esc(c.title)}</div>${c.lines.map((l) => `<p class="td-line${l.sp ? ` td-${l.sp}` : ''}">${nm(l.t)}</p>`).join('')}</div>`).join('');
    return `<div class="log-today${spoil}${anim}"><div class="td-title">${esc(e.text)}<small>（${(e.scenes || []).length}つの場面）</small></div><ul>${pts}</ul><details class="td-more"><summary>▶ ひらいて読む</summary>${full}</details>${detail}</div>`;
  }
  if (e.kind === 'interlude') {
    return `<div class="log-interlude${spoil}${anim}"><span>${esc(e.text)}</span>${detail}</div>`;
  }
  const vs = sysVoice(e) ? ' v-sys' : '';
  if (e.kind === 'ending' && /^【[^】]+】\s*/.test(e.text || '')) { // 結末の見出し（進行）と本文（語り）を分ける（語り部 段階1）
    const m = e.text.match(/^(【[^】]+】)\s*([\s\S]*)$/);
    return `<div class="log-entry ending${mine}${spoil}${anim}"><div class="v-title">${esc(m[1])}</div>${renderNames(esc(m[2]), e, state, opt).replace(/\n/g, '<br>')}${detail}</div>`;
  }
  if (e.kind === 'overseer' && /^監督役.{0,12}通達：/.test(e.text || '') && /――「/.test(e.text)) { // 通達（進行）と監督役の言葉（人物の声）を分ける
    const k = e.text.indexOf('――「');
    return `<div class="log-entry overseer-split${mine}${spoil}${anim}"><p class="log-entry v-sys">${renderNames(esc(e.text.slice(0, k)), e, state, opt)}</p><p class="log-entry overseer">${renderNames(esc(e.text.slice(k + 2)), e, state, opt)}</p>${detail}</div>`;
  }
  const cls = e.kind === 'header' ? `header ${e.phase} slot-${{ 朝: 'morning', 昼: 'noon', 夕: 'evening', 夜: 'night' }[e.slot] || 'none'}` : e.kind === 'talk' ? `talk ${e.speaker || 'narr'}` : e.kind === 'bond' ? `bond ${e.up === false ? 'down' : ''}` : e.kind;
  let src = '';
  let text = e.text;
  const sm = typeof text === 'string' && (text.match(/^([\s\S]*?)（(情報源：[^（）]+)）$/) || (e.kind === 'growth' && text.match(/^([\s\S]*?)（(連携 [●○]+)）$/))); // 情報源・連携の段階は進行の小さな札に
  if (sm) { text = sm[1]; src = `<span class="v-src">${esc(sm[2])}</span>`; }
  let body = renderNames(esc(text), e, state, opt);
  if (opt.glossary !== false && !isFlavor(e) && !['header', 'status'].includes(e.kind)) body = annotate(body);
  body = body.replace(/\n/g, '<br>'); // 改行（お出かけなど、場面ごとに区切る文）
  if (e.kind === 'decision' && e.scene) body += `<span class="dec-scene">${renderNames(esc(e.scene), e, state, opt).replace(/\n/g, '<br>')}</span>`; // 遭遇の場面の入り
  const lines = (e.lines || []).length ? `<ul class="log-lines">${e.lines.map((l) => `<li>${renderNames(esc(l), e, state, opt)}</li>`).join('')}</ul>` : '';
  return lines ? `<div class="log-entry ${cls}${vs}${mine}${spoil}${anim}">${body}${src}${lines}${detail}</div>` : `<p class="log-entry ${cls}${vs}${mine}${spoil}${anim}">${body}${src}${detail}</p>`;
}

// ---------- 3つの声（語り部 段階1・docs/NARRATOR_DRAFT.md） ----------
// 進行（ゲームで何が起きたか。灰色の帯）／語り部（それが主人公にとって何を意味するか）／人物の声（台詞・心の声）
export const SYS_VOICE_KINDS = new Set(['status', 'move', 'clue', 'pref', 'fuel', 'role', 'system', 'notes', 'bondsum', 'decided']);
export function sysVoice(e) {
  if (SYS_VOICE_KINDS.has(e.kind)) return true;
  const t = typeof e.text === 'string' ? e.text : '';
  if (e.kind === 'affection' && /^親愛：/.test(t)) return true;
  if (e.kind === 'overseer' && /^監督役.{0,12}通達：/.test(t)) return true;
  if (e.kind === 'climax' && /^【警告】/.test(t)) return true;
  if (e.kind === 'growth' && /^【/.test(t)) return true;
  return false;
}

export const LOG_MAX_DOM = 1500;
// ---------- 開幕時の情報・ヒントのまとめ（折りたたんで1件として流す。待ち時間を減らす） ----------
const OPEN_KINDS = ['role', 'fuel', 'system', 'clue', 'status', 'tutorial', 'pref', 'affection', 'unlock'];
const ogCache = new WeakMap();
/** 開幕（「開幕 ― 全陣営、配置完了」の区切りまで）の情報・ヒントのログ。{ first, set } か null */
export function openingGroup(state, opt) {
  const key = `${state.log.length > 0 ? state.seed : ''}|${opt.logDetail}|${opt.spoiler}|${opt.noFlavor}`;
  const hit = ogCache.get(state); if (hit && hit.key === key && hit.len <= state.log.length && hit.done) return hit.g;
  const end = state.log.findIndex((e) => e.kind === 'sep' && /開幕/.test(e.text || ''));
  if (end < 0) return null;
  const idxs = [];
  for (let i = 0; i < end; i++) {
    const e = state.log[i];
    if (!isLogVisible(e, state, opt)) continue;
    if (OPEN_KINDS.includes(e.kind) || (e.kind === 'narr' && /情報源|噂/.test(e.text || ''))) idxs.push(i);
  }
  const g = idxs.length >= 3 ? { first: idxs[0], set: new Set(idxs) } : null;
  ogCache.set(state, { key, g, len: state.log.length, done: true });
  return g;
}
export function openingGroupHtml(state, opt, g) {
  const items = [...g.set].map((i) => logEntryHtml(state.log[i], state, opt)).join('');
  return `<details class="log-group"><summary>開幕時の情報とヒント（${g.set.size}件）― タップで開く／あとで「メモ」の手帳からも見られます</summary>${items}</details>`;
}
// ---------- 要点で読む（退屈さの改善⑥ 案A・作者OK 12-15） ----------
// 情景・1手ずつの攻防・心の声・掛け声・姿の描写は「▷ くわしく読む（n行）」にしまい、大事な行だけを流す。
// 流すもの：選択・勝負どころ・宝具・真名・令呪（important・cutin の行）・場面の結末（区切りの直前の1行）・選んだ直後の1行・
//           それ以外の種類の行（区切り・見出し・絆・監督役・手がかり・最高潮・結末など）。開幕の前と、聖杯戦争の終結の後は全部流す。
// 設定「要点で読む」（opt.keyOnly。既定オン）を切るか、「ログに計算根拠」なら今まで通り。
export const MORE_KINDS = new Set(['narr', 'speech', 'thought', 'fix', 'appear']);
// A：仕組みの行（手帳・絆の数字・決断の見出し・「各陣営が動いた」の区切り）は流さず、時間帯の終わりの区切りに1行で添える
const SYS_KINDS = new Set(['notes', 'bondsum', 'decision-head']);
const GENERIC_SEP = /^―― 各陣営が、それぞれに動いた ――$/;
export const sysHidden = (e, opt) => keyOnlyOn(opt) && (SYS_KINDS.has(e.kind) || (e.kind === 'sep' && GENERIC_SEP.test(e.text || '')) || LESS_SYS(e));
/** 進行の帯を減らす（作者 OK 12-16）：遭遇でない選択の「▶」・助言の数値・手がかり（時間帯の終わりの1行と手帳で読める） */
const LESS_SYS = (e) => (e.kind === 'decided' && e.dk && !['encounter', 'meet3', 'talk3'].includes(e.dk)) || (e.kind === 'status' && e.detail === '助言の数値（進行）') || e.kind === 'clue';
/** 時間帯の終わりの1行：その時間帯の手帳と絆の動き（「手帳：手がかり4・新しい決断2 ／ 主従の絆 47→57」） */
export function slotDigest(state, e) {
  const i = state.log.indexOf(e); if (i < 0) return '';
  let a = i - 1; while (a >= 0 && !(state.log[a].kind === 'sep' && state.log[a].level === 'phase')) a--;
  let b = i + 1; while (b < state.log.length && state.log[b].kind !== 'header') b++;
  const mine = (x) => !x.factions || x.factions.includes(state.playerId);
  const notes = {}; let b0 = null; let b1 = null;
  for (let k = a + 1; k < b; k++) {
    const x = state.log[k]; if (!mine(x)) continue;
    if (x.kind === 'notes') {
      const body = String(x.text).replace(/^――手帳に書き留めた：/, '').replace(/（.*$/, '');
      for (const it of body.split('・')) { const m = it.match(/^(.*?)(\d*)$/); if (m[1]) notes[m[1]] = (notes[m[1]] || 0) + (+m[2] || 1); }
    }
    if (x.kind === 'bondsum') { const m = String(x.text).match(/絆\s*([\d.]+)→([\d.]+)/); if (m) { if (b0 == null) b0 = m[1]; b1 = m[2]; } }
  }
  const parts = [];
  const nt = Object.entries(notes).map(([k, v]) => `${k}${v > 1 ? v : ''}`);
  if (nt.length) parts.push(`手帳：${nt.join('・')}`);
  if (b0 != null && Math.round(b0) !== Math.round(b1)) parts.push(`主従の絆 ${Math.round(b0)}→${Math.round(b1)}`);
  return parts.join(' ／ ');
}
// D：大きな出来事の場面（脱落・マスターが倒れた・決戦・最高潮の回収・契約の引き継ぎ）は畳まない
const bigEntry = (e) => ['recall', 'contract', 'ending'].includes(e.kind) || (e.kind === 'decision' && /倒れ|決戦|最後|強敵/.test(e.text || '')) || /脱落|息絶え|命を落と/.test(e.text || '');
export const keyOnlyOn = (opt) => opt.keyOnly !== false && !opt.logDetail;
const moreBounds = (state) => {
  const c = state._mb; if (c && c.len === state.log.length) return c;
  const open = state.log.findIndex((e) => e.kind === 'sep' && /開幕/.test(e.text || ''));
  const end = state.log.findIndex((e) => e.kind === 'sep' && /終結/.test(e.text || ''));
  const v = { len: state.log.length, open, end };
  Object.defineProperty(state, '_mb', { value: v, writable: true, configurable: true, enumerable: false }); // セーブには入れない
  return v;
};
/** 見えている行の番号 idxs（順に並ぶ）のうち、「くわしく読む」にしまう行か。最後の行（次がまだ無い）はしまわない */
export function moreMask(state, opt, idxs) {
  if (!keyOnlyOn(opt)) return idxs.map(() => false);
  const { open, end } = moreBounds(state);
  // 場面（区切りから区切りまで）ごとに、大きな出来事があるか
  const scene = new Map(); const big = new Set(); const vis = new Set(idxs);
  if (idxs.length) { let sc = 0; for (let k = idxs[0]; k <= idxs[idxs.length - 1]; k++) { const x = state.log[k]; if (x.kind === 'sep') sc++; scene.set(k, sc); if (vis.has(k) && bigEntry(x)) big.add(sc); } }
  const m = idxs.map((i, j) => {
    const e = state.log[i];
    if (big.has(scene.get(i))) return false; // 大きな出来事の場面は畳まない
    if (e.fight) return false; // 戦いの場面はしまわない（作者 12-21：戦いのログは見応えがある）
    if (!MORE_KINDS.has(e.kind) || e.important || e.cutin || e.keep || e.chat || e.sit || e.decisionId || e.lines) return false;
    if (open < 0 || i <= open || (end >= 0 && i >= end)) return false; // 開幕の前・終結の後は全部
    const n = idxs[j + 1] != null ? state.log[idxs[j + 1]] : null;
    if (!n || n.kind === 'sep') return false; // 場面の結末の1行（区切りの直前）
    const p = j > 0 ? state.log[idxs[j - 1]] : null;
    if (p?.kind === 'decided') return false; // 選んだ直後の1行
    return true;
  });
  return m.map((v, j) => v && (m[j - 1] || m[j + 1])); // 1行だけなら、しまわずに流す（押す手間の方が大きい）
}
export function moreHtml(state, opt, list) {
  return `<details class="log-more"><summary>▷ くわしく読む（${list.length}行）</summary>${list.map((e) => logEntryHtml(e, state, opt)).join('')}</details>`;
}
/** 表示済み（先頭から upto 件）のログをまとめてHTMLに */
export function logHtml(state, opt, upto = state.log.length) {
  const g = openingGroup(state, opt);
  const idxs = [];
  for (let i = 0; i < Math.min(upto, state.log.length); i++) if (isLogVisible(state.log[i], state, opt)) idxs.push(i);
  const mask = moreMask(state, opt, idxs);
  const out = []; let run = [];
  const flush = () => { if (run.length) out.push(moreHtml(state, opt, run)); run = []; };
  idxs.forEach((i, j) => {
    const e = state.log[i];
    if (g?.set.has(i)) { flush(); if (i === g.first) out.push(openingGroupHtml(state, opt, g)); return; }
    if (mask[j]) { run.push(e); return; }
    flush(); out.push(logEntryHtml(e, state, opt));
  });
  flush();
  return out.slice(Math.max(0, out.length - LOG_MAX_DOM)).join('');
}

/**
 * 表示用の状態：ログを順に読んでいる途中は、最後に表示された区切りのスナップショットで
 * 陣営カード・マップ・状態行を描く（結果の先バレ防止）。
 */
export function displayStateOf(state, upto) {
  let snap = null;
  for (let i = Math.min(upto, state.log.length) - 1; i >= 0; i--) if (state.log[i].snap) { snap = state.log[i].snap; break; }
  if (!snap || upto >= state.log.length) return { view: state, pending: false };
  const areas = state.map.areas.map((a) => ({ ...a, owner: snap.owners[a.id] ?? null, disturbance: snap.disturb?.[a.id] ?? a.disturbance }));
  const view = {
    ...state, turn: snap.turn, phase: snap.phase, slot: snap.slot ?? state.slot, over: snap.over, winner: snap.winner,
    factions: state.factions.map((f) => {
      const sf = snap.factions.find((x) => x.id === f.id);
      const companion = f.companion ? { ...f.companion, injured: snap.companions?.[f.id] ?? f.companion.injured } : null;
      return { ...f, ...sf, companion, know: snap.know?.[f.id] || f.know };
    }),
    map: { ...state.map, areas, byId: Object.fromEntries(areas.map((a) => [a.id, a])) },
    intel: snap.intel || state.intel,
    frel: snap.frel || state.frel, pacts: snap.pacts || state.pacts, disclosed: snap.disclosed || state.disclosed, phaseIndex: snap.phaseIndex ?? state.phaseIndex,
  };
  return { view, pending: true };
}

// ---------- 方針 ----------
/** 方針の欄（設定で「以前の形」のパネルを選んだ時） */
export function policyOptions(current, allowed = () => true, sv = null) {
  const fit = sv ? strategyPolicies(sv) : [];
  return [`<option value="自動" ${current === '自動' ? 'selected' : ''}>自動（AIに任せる）</option>`,
    ...Object.entries(POLICIES).filter(([k]) => allowed(k)).map(([k, p]) => `<option value="${esc(k)}" ${k === current ? 'selected' : ''}>${fit.includes(k) ? '★' : ''}${esc(p.label)}</option>`)].join('');
}

/** 方針の札：いつも見える4枚と、「…」の中の残り（作者 12-22：札を横に並べて1回で選ぶ） */
const POLICY_MAIN = ['自動', '偵察', '攻勢', '防衛'];
const POLICY_SHORT = { 攻勢: '攻め', 防衛: '守り' };
export function policyChips(current, allowed = () => true, sv = null, open = false) {
  const fit = sv ? strategyPolicies(sv) : [];
  const chip = (k) => `<button class="pol-chip" data-policy="${esc(k)}" aria-pressed="${k === current}" title="${esc(POLICIES[k]?.label || '自動（AIに任せる）')}">${fit.includes(k) ? '★' : ''}${esc(POLICY_SHORT[k] || k)}</button>`;
  const rest = Object.keys(POLICIES).filter((k) => !POLICY_MAIN.includes(k) && allowed(k));
  const inRest = rest.includes(current);
  return {
    main: POLICY_MAIN.filter((k) => k === '自動' || allowed(k)).map(chip).join('')
      + `<button class="pol-chip pol-more${inRest ? ' on' : ''}" data-policy-more aria-expanded="${open}" aria-controls="policyMore" aria-label="ほかの方針${inRest ? `（今は${esc(current)}）` : ''}">${inRest ? esc(current) : '…'}</button>`,
    rest: rest.map(chip).join(''),
  };
}

/** 地図の細い帯：今いる場所と、となりの場所（押すと移動先）。遠い移動先は先頭に出す */
export function mapBand(state, dest) {
  const me = state.factions.find((f) => f.id === state.playerId);
  const here = me && state.map.byId[me.location];
  if (!here) return { here: '―', kind: '', near: '' };
  const ids = here.neighbors.filter((id) => state.map.byId[id]);
  if (dest && !ids.includes(dest) && state.map.byId[dest]) ids.unshift(dest);
  ids.sort((a, b) => (b === dest) - (a === dest));
  const off = state.over || !me.masterAlive ? ' disabled' : '';
  return { here: here.name, kind: here.type || '', near: ids.map((id) => `<button class="near-chip" data-area="${esc(id)}" aria-pressed="${id === dest}"${off}>${id === dest ? '→ ' : ''}${esc(state.map.byId[id].name)}</button>`).join('') };
}

/** 遭遇の画面：相手の態度を、題の横の札1つにまとめる。相手ごとに態度が違う時は、今まで通り選択肢に付ける */
const MOOD_TAG = /^【(敵対的|中立的|友好的|はぐれ)】/;
export function moodOf(d) {
  if (d?.kind !== 'encounter') return null;
  const tags = new Set(d.options.map((o) => MOOD_TAG.exec(o.label || '')?.[1]).filter(Boolean));
  return tags.size === 1 ? [...tags][0] : null;
}
export const stripMood = (t) => String(t || '').replace(MOOD_TAG, '').replace(/・(敵対的|中立的|友好的)）/g, '）');

// ---------- 設定タブの解析結果 ----------
export function parseResultHtml(data, gameWarnings = []) {
  const lines = [];
  lines.push(`<div class="ok">読み込み: サーヴァント ${data.servants.length} ／ マスター ${data.masters.length} ／ ロケーション ${data.locations.length} ／ 同行者 ${(data.companions || []).length}</div>`);
  data.errors.forEach((e) => lines.push(`<div class="err">✖ ${esc(e)}</div>`));
  [...data.warnings, ...gameWarnings].forEach((w) => lines.push(`<div class="warn">⚠ ${esc(w)}</div>`));
  return lines.join('');
}

export function calcPreviewHtml(state, opt) {
  if (!state) return '';
  const rows = state.factions.map((f) => {
    const s = f.servant;
    const np = s.noblePhantasms[0];
    const bonds = Object.entries(s.bonds).map(([id, b]) => `${id}=${b.type}`).join(', ');
    const dlg = Object.entries(s.dialogueParts).map(([rel, v]) => `${rel}:${Object.keys(v).join('/')}`).join(' ');
    return `<tr><td><b>${esc(s.class)}</b><br>${esc(s.name)}<br><small>${esc(s.id)}</small></td>
      <td><b>${f.sc.power.value}</b>${opt.stats ? `<div class="bd">${bdText(f.sc.power.breakdown)}</div>` : ''}</td>
      <td><b>${f.sc.mana.value}</b>${opt.stats ? `<div class="bd">${bdText(f.sc.mana.breakdown)}</div>` : ''}</td>
      <td>${esc(np ? `${np.name}（${np.rank} / ${np.type}）` : 'なし')}</td>
      <td>一人称「${esc(s.tone.firstPerson)}」 二人称「${esc(s.tone.secondPerson)}」 語尾「${esc([...new Set(s.tone.endings)].join('|'))}」<br><small>口調: ${esc(s.tone.styleTags.join('・') || '-')}</small></td>
      <td><small>出典: ${esc(s.originTags.join('・') || '-')}<br>因縁: ${esc(bonds || '-')}<br>固有台詞: ${esc(dlg || 'なし（汎用で補完）')}<br>仮称「${esc(s.deduction.alias)}」 推理難度${s.deduction.difficulty} 手がかり${['early', 'mid', 'late'].map((t) => s.deduction.cluePool[t].length).join('/')} 名乗り:${esc(s.deduction.nameDeclare)}</small></td>
      <td>${esc(f.master.name)}<br><small>練度 ${f.mc.proficiency}</small></td></tr>`;
  }).join('');
  return `<p class="hint">「内部数値」をONにすると、強さ重み・魔力消費重みの内訳も表示されます。</p>
    <div class="table-scroll"><table class="calc-table"><thead><tr><th>英霊</th><th>強さ重み</th><th>魔力消費重み</th><th>宝具</th><th>口調</th><th>出典タグ／因縁／掛け合い</th><th>マスター</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---------- 真名看破（内部）一覧：内部数値ON時 ----------
export function intelDebugHtml(state, opt) {
  if (!opt.stats || !opt.spoiler) return '';
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me) return '';
  const rows = state.factions.filter((f) => f !== me).map((f) => {
    const r = state.intel[me.id][f.id];
    const d = f.servant.deduction;
    const found = new Set((r.clues || []).map(clueText));
    const remain = ['early', 'mid', 'late'].flatMap((t) => d.cluePool[t].filter((c) => !found.has(c.text)).map((c) => `[${{ early: '序', mid: '中', late: '終' }[t]}] ${c.text}`));
    const counts = Object.entries(r.counts || {}).map(([k, v]) => `${INTEL.typeLabel[k] || k}×${v}`).join(' ');
    return `<tr class="${f.alive ? '' : 'dead'}"><td><b>${esc(f.servant.name)}</b><br><small>${esc(f.servant.class)}「${esc(d.alias)}」</small></td>
      <td><b>${r.pct}%</b><br><small>${STAGE_LABEL[r.stage]}${r.revealed ? (r.announced ? '・宣告済' : '・未宣告') : ''}</small></td>
      <td>${r.points}+${r.flat}=${r.score}<br><small>÷難度${d.difficulty}</small></td>
      <td><small>${esc(counts || '-')}</small></td>
      <td><small>${found.size}/${found.size + remain.length}</small><div class="remain">${remain.map((c) => esc(c)).join('<br>') || '（すべて発見）'}</div></td></tr>`;
  }).join('');
  // 全陣営の判明度マトリクス
  const fs = state.factions;
  const head = fs.map((t) => `<th>${esc(t.servant.class.slice(0, 2))}</th>`).join('');
  const body = fs.map((o) => `<tr><th>${esc(o.servant.class.slice(0, 2))}</th>${fs.map((t) => {
    if (o === t) return '<td>-</td>';
    const r = state.intel[o.id][t.id];
    return `<td class="${r.revealed ? 'rv' : ''}">${r.pct}</td>`;
  }).join('')}</tr>`).join('');
  return `<h2>真名看破（内部）</h2>
    <p class="hint">主人公陣営（${esc(me.master.name)}）から見た各英霊の推理状況。判明度＝(手がかり点＋因縁/洞察の補正)÷推理難度。</p>
    <div class="table-scroll"><table class="calc-table intel-table"><thead><tr><th>実際の真名</th><th>判明度</th><th>点数</th><th>手がかり源</th><th>手がかり（発見/全）・残り</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint">全陣営の判明度（行＝見る側、列＝見られる側、金色＝看破済み）</p>
    <div class="table-scroll"><table class="calc-table matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// ---------- 関係値（内部）：内部数値ON時 ----------
export function relationDebugHtml(state, opt) {
  if (!opt.stats || !opt.spoiler) return '';
  const fs = state.factions;
  const bonds = fs.map((f) => `<tr class="${f.alive ? '' : 'dead'}"><td>${esc(f.master.name)}<br><small>${esc(f.master.personality)}・${esc(f.master.alignment)}</small></td>
    <td>${esc(f.servant.name)}<br><small>${esc(f.servant.alignment)}・思考:${esc(thinkingOf(f.master).key)}</small></td>
    <td><b>${f.bond}</b><br><small>${bondTier(f.bond)}</small></td>
    <td><small>${esc((f.master.wishTags || []).join('・') || '-')} × ${esc((f.servant.wishTags || []).join('・') || '-')}</small></td>
    <td><small>${(f.bondInit || []).map(([k, v]) => `${esc(k)} ${v >= 0 ? '+' : ''}${v}`).join('<br>')}</small></td></tr>`).join('');
  const head = fs.map((t) => `<th>${esc(t.master.name.split(/\s/)[0])}</th>`).join('');
  const body = fs.map((a) => `<tr><th>${esc(a.master.name.split(/\s/)[0])}</th>${fs.map((b) => {
    if (a === b) return '<td>-</td>';
    const v = frelOf(state, a.id, b.id); const k = pairKey(a.id, b.id);
    const p = activePact(state, a.id, b.id);
    const mark = p ? { 休戦: '✦', 同盟: '◆', 共闘: '⚔' }[p.type] : '';
    return `<td class="rel-${factionTier(v)}" title="${esc(state.frelWhy?.[k] || '')}">${v}${mark}${state.disclosed?.[a.id]?.[b.id] ? '⌂' : ''}</td>`;
  }).join('')}</tr>`).join('');
  return `<h2>関係値（内部）</h2>
    <p class="hint">主従の絆（-100〜100）。初期値は属性・願いタグ・性格×口調の相性で決まり、日常会話・方針の好き嫌い・戦闘・令呪で変化します。</p>
    <div class="table-scroll"><table class="calc-table"><thead><tr><th>マスター</th><th>サーヴァント</th><th>絆</th><th>願いタグ</th><th>初期値の内訳</th></tr></thead><tbody>${bonds}</tbody></table></div>
    <p class="hint">陣営どうしの友好度（✦休戦 ◆同盟 ⚔共闘 ⌂拠点開示済み。セルにカーソルで初期値の内訳）。友好度は戦闘にも効きます：敵視×1.05／友好×0.95／親交×0.9／盟約×0.85（手加減）、友好的な相手からは撤退しやすい。</p>
    <div class="table-scroll"><table class="calc-table matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// ---------- 幕（内部）：内部数値ON時（S1） ----------
export function actDebugHtml(state, opt) {
  if (!opt.stats) return '';
  const D = actDebug(state); if (!D) return '';
  const r = D.rule || {};
  const rule = [r.minTurns !== undefined ? `最短${r.minTurns}手番` : '', r.maxTurns !== undefined ? `最長${r.maxTurns}手番` : '', r.maxDay !== undefined ? `最長：第${r.maxDay}日の${['朝', '昼', '夕', '夜'][r.maxSlot || 0]}` : ''].filter(Boolean).join('・');
  return `<h2>幕（内部）</h2>
    <p class="internal">今の幕 <b>${esc(D.title)}</b>（この幕で${D.turns}手番${D.via ? `・入ったきっかけ：${esc(D.via)}` : ''}）${rule ? ` ／ 安全弁：${esc(rule)}` : ''}<br>
    立ったフラグ：${esc(D.flags.join('・') || 'なし')}${state.act.capped ? ` ／ 「絆」の段階の手前で止めた絆：${Math.round(state.act.capped)}` : ''}<br>
    これまで：${esc(D.hist.join(' → '))}</p>`;
}

// ---------- 流儀と決断の傾向（内部）：内部数値ON時（P4-6） ----------
export function wayDebugHtml(state, opt) {
  if (!opt.stats) return '';
  const D = wayDebug(state); if (!D) return '';
  const sg = (v) => `${v > 0 ? '+' : ''}${v}`;
  const sc = Object.entries(D.scores).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)}${v}`).join('・') || '-';
  const C = D.clutchReq;
  const log = (D.w.log || []).slice(-8).reverse().map((x) => `<tr><td>${Math.floor(x.at / PPD_V) + 1}日目</td><td>${esc(x.act)}</td><td>${sg(x.b)}</td><td>${sg(x.c)}</td><td>${x.fit > 0 ? '沿う' : x.fit < 0 ? '背く' : '-'}</td></tr>`).join('');
  return `<h2>流儀と決断の傾向（内部）</h2>
    <p class="internal">流儀 <b>${esc(D.way)}</b>${D.explicit ? '（設定で指定）' : ''} ／ 点数：${sc}<br>理由：${esc(D.why.join('・') || '-')}<br>英霊の受け止め方：${['嫌う', 'ふつう', '好む'][D.aff + 1]}（沿うと絆+${2 + (D.aff > 0 ? 2 : 0)}${D.aff > 0 ? '・背くと絆−3' : ''}）<br>
    傾向：積極的${sg(D.w.bold)}／冷徹${sg(D.w.cold)}（±3ではっきりする）→ <b>${esc(D.tend.join('・') || 'なし')}</b> ／ 記録した決断・選択 ${D.w.n}回・流儀に沿う${D.w.keep}・背く${D.w.broke}（一致率${D.ratio}%）<br>
    土壇場の補正：${D.clutch ? `<b>発動中</b>（攻撃×${C.atk}・防御×${C.def}）` : `条件：沿う${C.keep}回以上・一致率${C.ratio * 100}%以上で、マスターの生命${C.masterHp * 100}%未満か霊基${C.servantHp * 100}%未満`}</p>
    ${(() => { const me = state.factions.find((x) => x.id === state.playerId); if (!me) return ''; const tp = temperOf(me.servant); const w = me.way || {}; return `<p class="internal">消極度 <b>${w.passive || 0}</b> / ${PRESSURE.max} ／ 英霊の気質：<b>${esc(tp)}</b>${tp === '守勢' ? '（圧力なし）' : `（${tp === '血気' ? '問いかけ' : 'ぼやき'} ${PRESSURE.askAt[tp]}以上・敵が力をつける ${PRESSURE.growAt[tp]}以上）`} ／ 主導権：${esc(initiativeOf(me) || '-')}${w.promise != null ? ` ／ 約束の期限：${w.promise}` : ''}<br>敵が力をつけた回数：${(w.grows || []).length}（${esc((w.grows || []).slice(-5).map((g) => ({ fort: '陣地', ley: '霊地', train: '修行' })[g.kind]).join('・') || '-')}）</p>`; })()}
    ${(() => { const X = turnDebug(state); if (!X) return ''; const t = X.t || {}; const R = X.req;
      return `<p class="internal">転機：<b>${esc(X.src === 'own' ? '英霊固有' : `共通の型（${X.type}）`)}</b>「${esc(X.theme || '-')}」 ／ ${t.done ? `済み：${esc(t.choice)}${t.ok === false ? '（失敗）' : ''}・印 ${esc((t.marks || []).join('・') || '-')}` : t.queued ? '場面を待っている' : `まだ（${R.minDay}〜${R.maxDay}日目・条件を満たした時間帯ごとに${Math.round(R.chance * 100)}%）`}<br>
      きっかけ：${esc(X.when.join('・') || '（日数だけ）')} → ${X.cond.ok ? '満たしている' : '満たしていない'}${X.cond.bad.length ? ` ／ <b>読めない言葉</b>：${esc(X.cond.bad.join('・'))}` : ''}${t.bad?.length ? ` ／ <b>読めない効果</b>：${esc(t.bad.join('・'))}` : ''} ／ 選択肢：${esc(X.options.join('・'))}<br>
      補正：攻撃×${t.mul?.atk ?? 1}・防御×${t.mul?.def ?? 1}${t.npSealed ? '・宝具を封じた' : ''} ／ ルートの点：${esc(X.route ? Object.entries(X.route).map(([k, v]) => `${k}${v}`).join('・') : '-')}<br>
      ${opt?.spoiler && X.npcs.length ? `他陣営の転機：${X.npcs.map((n) => `${esc(n.name)}（${esc(n.cls)}）${esc(n.choice)}`).join(' ／ ')}<br>` : ''}      <small>きっかけの言葉：${esc(TURN_WHEN_HELP.join('／'))}<br>効果の言葉：${esc(TURN_FX_HELP.join('／'))}</small></p>`; })()}
    ${(() => { const X = wishDebug(state); if (!X) return ''; const w = X.w || {}; const R = X.req; const sg = (v) => `${v >= 0 ? '+' : ''}${v}`;
      return `<p class="internal">願いのわだかまり <b>${w.rift ?? 0}</b> / ${R.max} ／ 相性：${esc(X.compat)}${X.hasWish ? '' : '（英霊は願いを持たない）'} ／ 英霊の願いを${X.known ? '知っている' : '知らない'} ／ 段階 ${w.stage ?? 0}（兆し${R.signAt}・衝突${R.clashAt}・決裂寸前${R.breakAt}・決裂${R.max}）${w.broken ? ' ／ <b>決裂した</b>' : ''}<br>
      約束：${esc(w.promise || 'なし')}${w.distance ? '（距離を置いている）' : ''} ／ 次の時間帯：${X.next ? `${sg(X.next.d)}（${esc(Object.entries(X.next.parts).map(([k, v]) => `${k}${v ? sg(v) : ''}`).join('・') || '-')}）` : '-'} ／ 説得の成功率：${X.odds != null ? `${Math.round(X.odds * 100)}%` : '-'} ／ 連携：攻撃×${X.mul}<br>
      たまった理由の合計：${esc(Object.entries(w.why || {}).map(([k, v]) => `${k}${sg(v)}`).join('・') || '-')} ／ 記録：${esc((w.log || []).join('→') || '-')}${opt?.spoiler && X.npcs.length ? `<br>他陣営の願いのわだかまり：${X.npcs.map((n) => `${esc(n.name)}（${esc(n.cls)}・${esc(n.compat)}）${n.rift}・段階${n.stage}${n.promise ? `・${esc(n.promise)}` : ''}${n.broken ? '・<b>決裂</b>' : ''}${n.defected ? '・<b>英霊が去った</b>' : ''}`).join(' ／ ')}` : ''}</p>`; })()}
    ${(() => { const X = vowDebug(state); if (!X) return ''; const v = X.vow; const R = X.req;
      const cands = X.cands.map((c) => `${esc(VOW_TYPES[c.type].name)}${c.score}${c.fit ? '★' : ''}`).join('・') || '-';
      if (!v) return `<p class="internal">誓い：${X.asked ? '（場面は出た・未選択）' : `まだ（${R.oathDay}日目に場面）`} ／ 候補の点数：${cands}</p>`;
      return `<p class="internal">誓い <b>${esc(v.type === 'none' ? 'なし' : VOW_TYPES[v.type].name)}</b>${v.target ? `（守る人：${esc(v.target.name)}・${esc(v.target.rel)}）` : ''} ／ 段階 ${v.stage}/4 ／ 揺らいだ ${v.shaken || 0}/${R.shakeMax}${v.broken ? ' ／ <b>破れた</b>' : ''} ／ 今の判定：${X.fulfilled ? '果たせる' : '果たせない'}<br>
      試練：${v.stage === 1 ? `次の場面＝${esc(X.trialNext || '条件待ち')}（${R.trialDay}日目・英霊の霊基${R.trialServantHp * 100}%未満・マスターの生命${R.trialMasterHp * 100}%未満・縁者が狙われる・願いの衝突）` : v.stage > 1 ? '済み' : '-'} ／ 岐路：残り${R.crossAt}陣営以下 ／ 候補の点数：${cands}<br>記録：${esc((v.log || []).join('／') || '-')}</p>`; })()}
    ${log ? `<div class="table-scroll"><table class="calc-table"><thead><tr><th>いつ</th><th>決断・選択</th><th>積極</th><th>冷徹</th><th>流儀</th></tr></thead><tbody>${log}</tbody></table></div>` : ''}`;
}

// ---------- 方針の重み（内部）：内部数値ON時（P3-4） ----------
export function policyDebugHtml(state, opt) {
  if (!opt.stats || !opt.spoiler) return '';
  const rows = state.factions.filter((f) => f.id !== state.playerId && f.alive).map((f) => {
    const why = f._policyWhy; const pct = f._policyPct || {};
    const top = Object.entries(pct).slice(0, 4).map(([k, v]) => `${esc(k)} ${v}%`).join('<br>');
    return `<tr><td>${esc(f.master.name)}<br><small>${esc(f.master.personality)}${f.master.role ? `・${esc(f.master.role)}` : ''}</small></td>
      <td>${esc(f.servant.class)}</td>
      <td><b>${esc(f.activity === '戦争' ? f.policy || '-' : f.activity || '-')}</b></td>
      <td><small>${top || '-'}</small></td>
      <td><small>${!f._policyPct ? '（まだ方針を選んでいない）' : (why?.notes || []).map((n) => esc(n)).join('<br>') || '（性格の表のまま）'}</small></td></tr>`;
  }).join('');
  if (!rows) return '';
  const alive = state.factions.filter((f) => f.alive).length;
  const ov = (state.overtures || []).slice(-3).map((o) => `${({ duel: '果たし状', plot: '奇襲の企み', truce: '休戦の打診' })[o.kind]}（${esc(state.factions.find((f) => f.id === o.from)?.master.name || o.from)}・停滞度${o.stall}）`).join('／');
  const stall = `<p class="internal">停滞度 <b>${Math.round(state.stall || 0)}</b> / 100（戦いの無い時間帯ごとに上がり、戦いで下がり、脱落で0に）${alive <= 3 ? '／<b>終盤補正</b>（残り3陣営以下：攻勢×2・温存×0.5）' : ''}<br>仕掛けの判定：${esc(state._overtureWhy || '-')}${ov ? `<br>これまでの仕掛け：${ov}` : ''}</p>`;
  return `<h2>方針の重み（内部）</h2>${stall}
    <p class="hint">敵陣営が方針を選ぶ時の重み（上位4つの割合）と、性格の表に重ねた補正の理由（役職・思考・練度・クラス・英霊の強さ・魔力）。傷・終盤・戦意・昼夜の補正も含んだ、最後に選んだ時の値です。</p>
    <div class="table-scroll"><table class="calc-table"><thead><tr><th>マスター</th><th>クラス</th><th>いまの方針</th><th>選ばれやすさ</th><th>補正の理由</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---------- 舞台の説明 ----------
export function stageInfoHtml(state, opt) {
  const st = state.map.stage; if (!st) return '';
  const C = CLIMATES[st.climate] || {};
  const types = [...new Set((state.map.edges || []).map((e) => e.type))];
  const legend = types.map((t) => { const e = EDGE_TYPES[t]; return `<span class="edge-legend"><svg width="26" height="8"><line x1="1" y1="4" x2="25" y2="4" stroke="${e.color}" stroke-width="${e.width}" ${e.dash ? `stroke-dasharray="${e.dash}"` : ''}/></svg>${esc(t)}</span>`; }).join('');
  const effects = opt.stats ? `<div class="hint">気候の効果：${[
    C.visibility ? `見晴らし${C.visibility > 0 ? '+' : ''}${C.visibility}` : '', C.ambush ? `奇襲+${C.ambush}` : '',
    C.encounter ? `遭遇 昼${C.encounter.day >= 0 ? '+' : ''}${C.encounter.day}/夜${C.encounter.night >= 0 ? '+' : ''}${C.encounter.night}` : '',
    C.regen ? `魔力回復×${C.regen}` : '', C.traceLife ? `痕跡の残り${C.traceLife > 0 ? '+' : ''}${C.traceLife}` : '', C.decay ? `騒乱の静まり+${C.decay}` : '',
    C.retreat ? `撤退${C.retreat > 0 ? '+' : ''}${C.retreat}` : '', C.leyRegen ? `霊地の回復+${C.leyRegen}` : '',
  ].filter(Boolean).join(' ／ ') || 'なし'}</div>` : '';
  return `<div class="stage-head"><b class="stage-name">${esc(st.name)}</b><span class="tag">${esc(st.archetype)}</span><span class="tag climate">${esc(C.label || st.climate)}</span></div>
    <p class="stage-desc">${esc(st.desc)}</p>${effects}<div class="edge-legends">${legend}</div>`;
}

// ---------- 真名・推理の一覧（シート） ----------
export function intelListHtml(state, opt) {
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me) return '';
  const own = `<div class="faction is-player" style="--fc:${colorOf(state, me.id)}"><div class="f-head"><span class="f-cls">${esc(servantLabel(me, viewerStage(state, me.id), true))}</span><span>自陣営</span></div>
    <div class="f-sub">召喚：${esc(me.summon || '-')} ／ ${me.selfKnown === false ? '<b class="warn-text">英霊はまだ真名を明かしていない</b>' : '真名は分かっている'}</div>${ownIntelBlock(state, me, opt)}</div>`;
  const others = state.factions.filter((f) => f !== me && visibleFaction(state, f, opt) && f.servant.class !== '未契約' && !f.merged).map((f) => {
    const stage = state.over ? 3 : viewerStage(state, f.id);
    const debugName = opt.spoiler && stage < 3 ? `<small class="true-name">〔${esc(f.servant.name)}〕</small>` : '';
    return `<div class="faction ${f.alive ? '' : 'is-dead'}" style="--fc:${colorOf(state, f.id)}"><div class="f-head"><span class="f-cls">${esc(servantLabel(f, stage))}${debugName}</span><span>${f.alive ? '' : '脱落'}</span></div>
      <div class="f-sub">マスター: ${esc(f.master.name)}</div>${enemyIntelBlock(state, f, stage, opt)}</div>`;
  }).join('');
  return `<div class="intel-list">${own}${others}</div>`;
}

// ---------- 監督役（シート） ----------
/** 監督役の内部（内部数値ON・他陣営も表示ON）：スタンスの数値と関連フラグ（P3-3） */
function overseerDebug(o) {
  const S = stanceOf(o);
  const flags = [o.generated ? 'シードから生成' : '設定テキスト', o.hierophant ? '大アルカナ「教皇」' : '', o.hiddenFid ? `隠れた陣営 ${o.hiddenFid}` : '', o.revealed ? '正体を現した' : '', o.accused ? '告発された' : '', o.dead ? '死亡' : ''].filter(Boolean);
  return `<div class="internal">スタンス：${esc(o.stance)}／裏の顔：${esc(o.pattern)}<br>
    警告の騒乱度 ${Math.round((OVERSEER.warnDisturbance + S.warnAdd) * 100) / 100}・目をつぶる ${Math.round(S.lookAway * 100)}%・討伐令まで警告${S.bountyAfter}回超・討伐令の間隔 ${Math.round(OVERSEER.bountyCooldown * S.cooldownMul)}フェイズ・暗躍の間隔 ${Math.round(OVERSEER.manipulateEvery * S.manipMul)}フェイズ<br>
    練度 ${Object.entries(o.prof || {}).map(([k, v]) => `${esc({ magic: '魔術', scheme: '策謀', ambush: '奇襲', terrain: '環境利用', body: '体術', observe: '観察' }[k] || k)}${v}`).join(' ')}／性格 ${esc(o.personality)}<br>フラグ：${esc(flags.join('・') || 'なし')}</div>`;
}

export function overseerHtml(state, opt) {
  const o = state.overseer; if (!o) return '';
  const me = state.factions.find((f) => f.id === state.playerId);
  const church = state.map.byId[o.churchId];
  const bt = o.bounty && state.factions.find((f) => f.id === o.bounty.target);
  const sus = o.suspicion?.[state.playerId] || 0;
  const th = 5;
  const known = o.revealed || opt.spoiler || (o.accused && o.accuseRight);
  const hidden = o.hiddenFid && state.factions.find((f) => f.id === o.hiddenFid);
  return `<div class="card overseer-card">
    <dl>
      <dt>監督役</dt><dd><b>${esc(o.name)}</b>${o.title ? ` ${esc(o.title)}` : ''}${o.age ? `（${o.age}歳）` : ''}</dd>
      <dt>所属</dt><dd>${esc(o.affiliation)}</dd>
      <dt>人柄</dt><dd>${esc(OVERSEER_GEN.stances[o.stance]?.label || '-')}${opt.stats && opt.spoiler ? ` <small>（スタンス：${esc(o.stance)}）</small>` : ''}</dd>
      <dt>居場所</dt><dd>${esc(church?.name || '-')}</dd>
      <dt>討伐令</dt><dd>${bt ? `${esc(bt.servant.class)}陣営（${esc(bt.master.name)}）${o.bounty.unfair && known ? ' <small>※不審な標的</small>' : ''}` : 'なし'}</dd>
      <dt>警告</dt><dd>${me && o.warnings[me.id] ? `主人公陣営へ${o.warnings[me.id]}回` : 'なし'}</dd>
      <dt>討伐令の回数</dt><dd>${o.bountyCount || 0} / ${bountyMaxOf(o)} 回</dd>
      <dt>預託令呪</dt><dd>${o.deposit ?? 0} 画 <small>（討伐令の報酬などに使われる）</small></dd>
      <dt>霊器盤</dt><dd>あり <small>（現界している英霊のクラスが分かる。教会を訪ねると一部を教えてもらえることも）</small></dd>
      <dt>真意</dt><dd>${esc((motiveLabel(state) || '').replace(/^真意：/, ''))}</dd>
      ${me ? `<dt>あなたとの関係</dt><dd>${esc([tieLabel(state), relStage(state)].filter(Boolean).join('・'))}</dd>` : ''}
      ${me && o.coop === me.id ? '<dt>協力関係</dt><dd>毎朝、密書が届く</dd>' : ''}
      ${o.feud && o.feud !== 'なし' ? `<dt>因縁</dt><dd>${esc(o.feud)}</dd>` : ''}
      <dt>裏の顔</dt><dd>${known ? `<b>${esc(o.pattern)}</b>${hidden ? `（隠れた陣営：${esc(hidden.servant.class)}・${hidden.hidden ? '潜伏中' : '参戦'}）` : ''}` : '<span class="unknown">不明</span>'}</dd>
    </dl>
    ${opt.stats && opt.spoiler ? overseerDebug(o) : ''}
    <div class="bar-label" style="margin-top:8px"><span>監督役への疑念</span><span>${sus} / ${th}</span></div>
    <div class="bar suspicion"><i style="width:${Math.min(100, (sus / th) * 100)}%"></i></div>
    ${signList(o)}
    <p class="hint">討伐令の標的が騒ぎを起こしていない、ある陣営が知り得ない情報を持っている、保護されたマスターの令呪が消えた――といった不審な兆候を見るたびに疑念が溜まり、一定を超えると重大な選択が起きます。決断タブの「監督役に会いに行く」で、自分から教会を訪ねることもできます。</p>
  </div>`;
}

/** 疑念の根拠（いつ・何を見たか。OVERSEER_DRAFT 2-1） */
const SIGN_LABEL = { unfairBounty: (n) => `不審な討伐令（${n}陣営）`, nearChurchNight: () => '夜の教会から漂う、英霊の魔力', sealHarvest: (n) => `令呪の跡だけを残して消えたマスター（${n}）`, leakSeen: () => '知り得ない情報を握る陣営', visit: () => '教会での面会（言葉の端の引っかかり）', crossProbe: () => '教会からの招き（はぐらかされた問い）', dealOffer: () => '取引を持ちかけられた', dealFeign: () => '取引の裏で、監督役の目的を探り当てた' };
function signList(o) {
  const L = (o.signs || []).filter((x) => SIGN_LABEL[x.key]);
  if (!L.length) return '';
  const when = (at) => `第${Math.floor(at / PPD_V) + 1}日 ${['朝', '昼', '夕', '夜'][at % PPD_V] || ''}`;
  return `<div class="bar-label" style="margin-top:6px"><span>疑念の根拠</span></div><ul class="sign-list">${L.map((x) => `<li><small>${when(x.at)}</small>　${esc(SIGN_LABEL[x.key](x.note || ''))}</li>`).join('')}</ul>${o.churchClosed ? `<p class="hint">${esc(DECISION_TEXT.churchClosed)}</p>` : ''}`;
}

// ---------- 決断タブ ----------
export function decisionListHtml(list, state, rec = {}) {
  const timeTag = (d) => `<span class="time-tag ${d.time ? 'uses' : ''}">${d.time ? '⏳ 時間を使う' : '⚡ 時間を使わない'}</span>`;
  if (!list.length) return '<p class="f-sub">いま使える決断はありません。</p>';
  const busy = state.pendingDecision ? '選択の途中です' : state.over ? '聖杯戦争は終わった' : '';
  // おすすめの決断は、先頭の「★おすすめ」にまとめる
  list = [...list.filter((d) => rec[d.key]).map((d) => ({ ...d, cat: '★ おすすめ', why: rec[d.key] })), ...list.filter((d) => !rec[d.key])];
  const cats = [...new Set(list.map((d) => d.cat))];
  const note = busy ? `<p class="hint why">いまは実行できません：${esc(busy)}${state.pendingDecision ? '（戦況タブに戻って、出ている選択肢を選んでください）' : ''}</p>` : '';
  return note + cats.map((c) => `<div class="dec-cat">${esc(c)}</div>` + list.filter((d) => d.cat === c).map((d) => {
    const cls = `${d.available ? 'ok' : d.sealed ? 'sealed' : ''}${d.why ? ' rec' : ''}`;
    const tag = d.available ? (d.unlocked ? '解禁済み' : '') : d.sealed ? '封印' : '未解禁';
    return `<div class="dec-item ${cls}"><div class="dec-body"><b>${esc(d.key)}${tag ? ` <small style="display:inline">［${tag}］</small>` : ''} ${timeTag(d)}</b>${d.why ? `<small class="rec-why">★ ${esc(d.why)}</small>` : ''}<small>${esc(d.desc)}</small>${!d.available && d.reason ? `<small class="why">${esc(d.reason)}</small>` : ''}</div>
      ${d.available ? `<button data-dec="${esc(d.key)}" ${busy ? `disabled title="${esc(busy)}"` : ''}>実行…</button>` : ''}</div>`;
  }).join('')).join('');
}

/** 戦いの1合のまとまり（④）の待ち時間：1行ずつの待ち時間の合計から、2行目からの「行の始まりの間」を引く。固定の秒数なら1回分 */
export function groupDelay(grp, sp, one) {
  if (sp.fixed) return one(grp[0]);
  const sum = grp.reduce((t, x) => t + one(x), 0);
  return Math.max(one(grp[0]), sum - sp.base * (grp.length - 1));
}
