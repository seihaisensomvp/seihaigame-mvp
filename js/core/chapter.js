// =============================================================
// chapter.js — 1日＝1章の進行演出
//   ・静かな時間帯：細かいログを「静か」印で畳み、1行の要約を流す（画面の設定で全文も見られる）
//   ・事件のあった時間帯：余韻の一文を強めに流す
//   ・章の終わり（夜の終わり）：今日のまとめ＋次の日への引き。あらすじ用に state.chapters に残す
//   ・英霊の回想：数日前のマスターの決断を思い出して話す
//   乱数は進行用とは別の state.storyRng を使う（戦いの展開を変えないため）
// =============================================================
import { RNG } from './rng.js';
import { QUIET, QUIET_ACT, AFTERMATH, HOOK, MEMORY_PHRASE, MEMORY_TAIL, MEMORY_OPEN } from '../data/chapter.js';
import { visibleEnemies } from './decisions.js';
import { secondOf } from './dialogue.js';

const rngOf = (state) => (state.storyRng ||= new RNG(`${state.seed}::story`));
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const S = (f) => `{{S:${f.id}}}`;
const canWatch = (me) => me && me.masterAlive && !me.retired;

// 畳まずに残すログ（進行に関わる知らせ）
const KEEP = new Set(['bondsum', 'acta', 'move', 'header', 'sep', 'chapter', 'status', 'tutorial', 'unlock', 'decision', 'decision-head', 'decided', 'decision-done', 'overseer', 'system', 'fuel', 'clue', 'quiet', 'climax', 'chapterEnd', 'reveal', 'ending', 'contract']);
// これがあれば「何かあった」時間帯（いつもの決断・手がかり・監督役の通達は、見せるが事件には数えない）
const EVENT = new Set(['reveal', 'decision', 'decided', 'appear', 'contract', 'ending', 'growth', 'diplo']);

/** 朝：1日の始まりを覚えておく */
export function dayStart(state, snap) {
  state._day = { snap, fights: 0, title: state._chapterTitle || '' };
}
/** 時間帯の始め：ログの位置を覚えておく */
export function slotStart(state) { state._slotLog = state.log.length; }

/** 主人公の決断を覚えておく（英霊の回想・あらすじ用） */
export function remember(state, key) {
  (state.memories ||= []).push({ day: state.turn, key });
}

/** 時間帯の終わり（区切り線の前）：静かなら畳んで1行、事件なら余韻 */
export function slotEnd(state, SL, before, after, api) {
  const me = meOf(state); if (!canWatch(me)) return;
  const start = state._slotLog ?? state.log.length;
  const mine = (e) => !e.factions || e.factions.includes(me.id);
  const seg = state.log.slice(start + 1).filter(mine);
  const b = before.factions.find((x) => x.id === me.id); const a = after.factions.find((x) => x.id === me.id);
  const fought = !!state._foughtSet?.has?.(me.id) || (b && a && (a.sHp < b.sHp - 0.5 || a.mHp < b.mHp));
  const drops = before.factions.filter((x) => x.alive && !after.factions.find((y) => y.id === x.id)?.alive).map((x) => state.factions.find((f) => f.id === x.id)).filter(Boolean);
  // 自分が戦った・令呪を使った・選択や看破などがあった → 事件。よその脱落だけなら、自分の時間帯は静かに畳む
  const event = fought || (b && a && a.seals !== b.seals) || seg.some((e) => EVENT.has(e.kind) || e.important || e.chat);
  const rng = rngOf(state);
  const n = state.factions.filter((f) => f.alive && !f.hidden).length;
  const dropLines = () => { for (const x of drops) if (x.id !== me.id) api.log(state, 'climax', fill(rng.pick(AFTERMATH.dropout), { X: S(x), n }), '脱落', { factions: [me.id], important: true }); };
  if (event) {
    if (fought) {
      state._day && state._day.fights++;
      if (me.alive) api.log(state, 'climax', rng.pick(a && b && a.sHp < b.sHp * 0.6 ? AFTERMATH.wounded : AFTERMATH.fought).replace('{S}', S(me)), '事件の余韻', { factions: [me.id], important: true });
    }
    dropLines();
    return;
  }
  // 静かな時間帯：細かいログを畳む
  let folded = 0;
  for (const e of state.log.slice(start + 1)) if (mine(e) && !KEEP.has(e.kind) && !e.chat && !e.keep) { e.quiet = true; folded++; } // 日常会話・幕間（keep）は畳まない
  const actKey = me.activity === '睡眠' ? '睡眠' : me.activity === '日常' ? '日常' : me.policy;
  const t = fill(rng.pick(QUIET[SL.key] || QUIET.昼), { M: me.master.name, P: state.map.byId[me.location]?.name || '街', A: QUIET_ACT[actKey] || QUIET_ACT.default });
  api.log(state, 'quiet', t, `静かな時間帯（${folded}件を省略）`, { factions: [me.id] });
  dropLines();
}

/** 夜の終わり：英霊の回想 */
export function memoryTalk(state, api) {
  const me = meOf(state); if (!canWatch(me) || !me.alive || me.activity === '睡眠') return;
  const rng = rngOf(state);
  const mem = (state.memories || []).filter((m) => m.day < state.turn && !m.recalled && MEMORY_PHRASE[m.key]);
  if (!mem.length || !rng.chance(0.45)) return;
  const m = mem[mem.length - 1]; m.recalled = true;
  const tone = me.servant.tone || {};
  const d = state.turn - m.day;
  const v = { '1st': tone.firstPerson || '私', '2nd': secondOf(me.servant, rng) || 'マスター', d, when: d === 1 ? '昨日' : d === 2 ? '一昨日' : `${d}日前` };
  const tier = me.bond >= 50 ? 'high' : me.bond < 10 ? 'low' : 'mid';
  const what = fill(MEMORY_PHRASE[m.key], v);
  const line = `${fill(rng.pick(MEMORY_OPEN), { ...v, what })}……${fill(rng.pick(MEMORY_TAIL[tier]), v)}`;
  api.log(state, 'speech', `${S(me)}：「${line}」`, `英霊の回想（${m.day}日目の決断「${m.key}」）`, { factions: [me.id], important: true });
}

/** 章の終わり：今日のまとめと次の日への引き */
export function chapterEnd(state, snapNow, api) {
  const me = meOf(state); if (!me) return;
  const d = state._day; const ds = d?.snap; if (!ds) return;
  const pts = [];
  const was = (id) => ds.factions.find((x) => x.id === id);
  const drops = state.factions.filter((f) => was(f.id)?.alive && !f.alive);
  if (d.fights) pts.push(`${d.fights}度、刃を交えた`);
  for (const f of drops) pts.push(f.id === me.id ? `${S(f)}を失った` : `${S(f)}が脱落した`);
  for (const [tid, r] of Object.entries(state.intel[me.id] || {})) if (r.revealed && !ds.intel?.[me.id]?.[tid]?.revealed) pts.push(`${S(state.factions.find((f) => f.id === tid))}の真名を看破した`);
  const b0 = was(me.id)?.bond; if (b0 !== undefined && Math.round(b0) !== Math.round(me.bond)) pts.push(`英霊との絆 ${Math.round(b0)}→${Math.round(me.bond)}`);
  const s0 = was(me.id)?.seals; if (s0 !== undefined && s0 !== me.seals) pts.push(`令呪を使った（残り${me.seals}画）`);
  const decs = [...new Set((state.memories || []).filter((m) => m.day === state.turn).map((m) => m.key))];
  if (decs.length) pts.push(`決断：${decs.slice(0, 3).join('・')}${decs.length > 3 ? ` ほか${decs.length - 3}つ` : ''}`);
  if (!pts.length) pts.push('大きな出来事のない一日だった');
  // 次の日への引き
  const n = state.factions.filter((f) => f.alive && !f.hidden).length;
  const foes = me.masterAlive ? visibleEnemies(state, me) : [];
  const area = state.map.byId[me.location];
  const tags = new Set(['default']);
  if (n <= 3) tags.add('final');
  if (!me.alive) tags.add('noServant');
  if (foes.some((o) => o.location === me.location || area?.neighbors.includes(o.location))) tags.add('near');
  if (me.mana / (me.manaMax || 1) < 0.35) tags.add('lowMana');
  if (foes.filter((o) => !state.intel[me.id]?.[o.id]?.revealed).length >= 2) tags.add('unknown');
  const pri = ['final', 'noServant', 'near', 'lowMana', 'unknown', 'default'].find((k) => tags.has(k));
  const hook = rngOf(state).pick(HOOK.filter((h) => h.when === pri)).t;
  const title = d.title || '';
  (state.chapters ||= []).push({ day: state.turn, title, points: pts, hook, bond: Math.round(me.bond), n });
  api.log(state, 'chapterEnd', `第${state.turn}章「${title}」　了`, '章の終わり', { factions: [me.id], lines: pts, hook });
}
