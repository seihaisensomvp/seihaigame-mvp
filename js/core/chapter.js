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
import { SKIP } from '../data/night.js';
import { LONE_SKIP } from '../data/lone.js';
import { SLOTS } from '../data/rules.js';
import { wakeNotes } from './night.js';

const rngOf = (state) => (state.storyRng ||= new RNG(`${state.seed}::story`));
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const S = (f) => `{{S:${f.id}}}`;
const canWatch = (me) => me && me.masterAlive && !me.retired;

// 畳まずに残すログ（進行に関わる知らせ）
const KEEP = new Set(['act', 'bondsum', 'acta', 'move', 'header', 'sep', 'chapter', 'status', 'tutorial', 'unlock', 'decision', 'decision-head', 'decided', 'decision-done', 'overseer', 'system', 'fuel', 'clue', 'quiet', 'climax', 'recall', 'chapterEnd', 'reveal', 'ending', 'contract']);
// これがあれば「何かあった」時間帯（いつもの決断・手がかり・監督役の通達は、見せるが事件には数えない）
const EVENT = new Set(['reveal', 'decision', 'decided', 'appear', 'contract', 'ending', 'interlude', 'talk', 'affection', 'speech', 'act', 'recall', 'tutorial']); // 成長・同盟の知らせは、飛ばすまとまりの箇条に（S4-A）
// 飛ばす時間帯でも見せたままにするもの（それ以外は畳んで、知るべきことは箇条に）
const SHOW = new Set(['act', 'chapter', 'chapterEnd', 'decision', 'decision-head', 'decided', 'decision-done', 'tutorial', 'system', 'ending', 'contract', 'reveal', 'climax', 'recall']);
/** 飛ばすまとまりの箇条にするログ */
function bulletOf(e) {
  const t = String(e.text || '');
  if (e.kind === 'clue') return fill(SKIP.clue, { t });
  if (e.kind === 'move') return fill(SKIP.move, { t: t.replace(/^【移動】/, '') });
  if (['diplo', 'overseer', 'unlock', 'growth', 'bondsum'].includes(e.kind)) return t;
  return null;
}

/** 朝：1日の始まりを覚えておく */
export function dayStart(state, snap) {
  const me = meOf(state);
  state._day = { snap, fights: 0, title: state._chapterTitle || '', ev: [], rev0: me ? Object.entries(state.intel[me.id] || {}).filter(([, r]) => r.revealed).map(([id]) => id) : [] };
}
/** 時間帯の始め：ログの位置を覚えておく */
export function slotStart(state) { state._slotLog = state.log.length; }

/** 主人公の決断を覚えておく（英霊の回想・あらすじ用） */
export function remember(state, key) {
  (state.memories ||= []).push({ day: state.turn, key });
}

const isEvent = (e) => !e.fold && (EVENT.has(e.kind) || e.important || e.chat || e.keep);
/** この時間帯も、前の時間帯も、主人公に何も起きていないか（時間帯の終わりに見る） */
export function quietTwice(state) {
  const me = meOf(state);
  return (state._quietRun || 0) >= 1 && !state._foughtSet?.has?.(me.id) && !state.log.slice((state._slotLog ?? state.log.length) + 1).some((e) => (!e.factions || e.factions.includes(me.id)) && isEvent(e));
}

/** 時間帯の終わり（区切り線の前）：静かなら畳んで1行、事件なら余韻 */
export function slotEnd(state, SL, before, after, api) {
  const me = meOf(state); if (!canWatch(me)) return;
  const start = state._slotLog ?? state.log.length;
  const mine = (e) => !e.factions || e.factions.includes(me.id);
  const seg = state.log.slice(start + 1).filter(mine);
  const b = before.factions.find((x) => x.id === me.id); const a = after.factions.find((x) => x.id === me.id);
  const fought = !!state._foughtSet?.has?.(me.id) || (b && a && (a.sHp < b.sHp - 0.5 || a.mHp < b.mHp));
  const drops = before.factions.filter((x) => x.alive && !after.factions.find((y) => y.id === x.id)?.alive).map((x) => state.factions.find((f) => f.id === x.id)).filter((f) => f && !f.merged); // 再契約で別の陣営に移った英霊は、消えていない（12-22 作者のテストプレイ）
  // 自分が戦った・令呪を使った・選択や看破などがあった → 事件。よその脱落だけなら、自分の時間帯は静かに畳む
  const event = fought || (b && a && a.seals !== b.seals) || seg.some(isEvent); // 今日の二人にまとめる場面は事件に数えない（⑤）
  state._quietRun = event ? 0 : (state._quietRun || 0) + 1; // 何も起きない時間帯が、いくつ続いたか（誘い・invite.js）
  const rng = rngOf(state);
  const n = state.factions.filter((f) => f.alive && !f.hidden).length;
  const dropLines = () => { for (const x of drops) if (x.id !== me.id) api.log(state, 'climax', fill(rng.pick(AFTERMATH.dropout), { X: S(x), n }), '脱落', { factions: [me.id], important: true }); };
  if (event) {
    if (state._skip) flushSkip(state, api, start); // その前の飛ばした時間帯を、この時間帯の前に
    if (me.wakeNote) { me.wakeNote = false; for (const n of wakeNotes(state, me)) api.log(state, n.kind, n.text, '', { factions: [me.id] }); }
    if (fought) {
      state._day && state._day.fights++;
      if (me.alive && state._closedAt !== state.phaseIndex && a && b && a.sHp < b.sHp * 0.6) api.log(state, 'climax', rng.pick(AFTERMATH.wounded).replace('{S}', S(me)), '事件の余韻', { factions: [me.id], important: true }); // 余韻は霊基が傷ついた時だけ（「焦げた匂い」などの決まり文句は作者 12-17 でなくした）。場面の結びが出た時は出さない（語り部 段階3）
    }
    dropLines();
    return;
  }
  // 静かな時間帯：見出し・区切りごと畳んで、続けて静かな時間帯は1つのまとまりに（時間を飛ばす・S4-A）
  const K = (state._skip ||= { from: SL.label, day: state.turn, act: me.activity, busy: me.busyLabel, mana0: Math.round(b?.mana ?? me.mana), slept: false, n: 0, lines: [], alone: !me.alive, seals: me.seals > 0 });
  K.to = SL.label; K.toIdx = state.slotIdx || 0; K.n++; K.mana1 = Math.round(me.mana);
  if (me.activity === '睡眠') K.slept = true;
  for (const e of state.log.slice(start)) {
    if (!mine(e) || e.quiet || e.fold || SHOW.has(e.kind) || e.chat || e.keep || e.sit) continue; // 状況説明（語り部）は畳まない
    e.quiet = true; const bl = bulletOf(e); if (bl) K.lines.push(bl);
  }
  if (me.wakeNote) { me.wakeNote = false; K.woke = true; K.notes = wakeNotes(state, me); }
  state._skipEnd = state.log.length;
  dropLines();
}

/** 英霊を失った後の、時間を飛ばした文（作者 OK 12-22）。物語専用の乱数。直前と同じ文は避ける */
function loneAct(state, K, act) {
  if (act === 'sleep') return LONE_SKIP.sleep;
  if (act !== 'war') return SKIP.act[act];
  const moved = K.lines.some((l) => l.startsWith(fill(SKIP.move, { t: '' })));
  let pool = LONE_SKIP.war.filter((x) => !(x.stay && moved) && !(x.seals && !K.seals));
  if (pool.length > 1) pool = pool.filter((x) => x.t !== state._loneSkip);
  const c = pool[Math.floor(new RNG(`lone::${state.seed ?? ''}::${state.phaseIndex ?? 0}`).float() * pool.length)];
  state._loneSkip = c.t; return c.t;
}
/** 飛ばした時間帯のまとまりを、ログの pos の位置に置く（まだ画面に出ていない所より前には置かない） */
export function flushSkip(state, api, pos = state.log.length) {
  const K = state._skip; if (!K) return; state._skip = null;
  const me = meOf(state); if (!me) return;
  const at = Math.min(state.log.length, Math.max(pos, state._callStart ?? 0));
  const area = state.map.byId[me.location];
  const act = K.slept ? 'sleep' : K.act === '日常' ? 'daily' : K.act === '決断' ? 'busy' : 'war';
  const v = { Am: me.master.name, A: S(me), job: me.master.dailyLife || '日常', what: K.busy ? `${K.busy}こと` : '用事', P: area?.name || '街', from: K.from, to: K.to, slot: K.from };
  const head = fill(K.n > 1 && K.from !== K.to ? SKIP.range : SKIP.one, v);
  const lines = [...K.lines];
  if (K.slept && K.mana1 !== K.mana0) lines.push(fill(SKIP.mana, { a: K.mana0, b: K.mana1 }));
  const adds = [];
  api.log(state, 'skip', `${head}${fill(K.alone ? loneAct(state, K, act) : SKIP.act[act], v)}`, `時間を飛ばした（${K.n}時間帯）`, { factions: [me.id], lines });
  adds.push(state.log.pop());
  if (K.woke) {
    api.log(state, 'narr', fill(SKIP.wake, { ...v, slot: SLOTS[((K.toIdx ?? 0) + 1) % SLOTS.length].label }), '', { factions: [me.id] }); adds.push(state.log.pop());
    for (const n of K.notes || []) { api.log(state, n.kind, n.text, '', { factions: [me.id] }); adds.push(state.log.pop()); }
  }
  for (const e of adds) e.turn = K.day;
  state.log.splice(at, 0, ...adds);
}

/** 時間帯の後始末（engine の時間帯の最後）：飛ばした時間帯の区切り・状態の行も畳む。何か見せるものが続いたら、まとまりを先に置く */
export function afterSlot(state, api) {
  const at = state._skipEnd; if (at == null) return; state._skipEnd = null;
  const K = state._skip; const me = meOf(state); if (!K || !me) return;
  let other = false;
  for (const e of state.log.slice(at)) {
    if (e.factions && !e.factions.includes(me.id)) continue;
    if (e.quiet) continue;
    if (['sep', 'status', 'header'].includes(e.kind) && !e.chat) e.quiet = true; // 助言の数値の帯（chat）は、台詞と一緒に見せる
    else if (e.kind === 'bondsum') { e.quiet = true; K.lines.push(String(e.text)); }
    else other = true;
  }
  if (other || state.pendingDecision || state.over || (state.slotIdx || 0) === 0 || !canWatch(me)) flushSkip(state, api, at);
}

/** ドラマの物差し（S4-B）：数値や情報だけの行は、時間帯の終わりに「手帳に書き留めた」の1行にまとめる。
 *  本文は手帳（メモ）の「情報」「ヒント」に残る。設定「詳しいログ」では今まで通り並ぶ */
const NOTE_KIND = { clue: '手がかり', pref: '判明', unlock: '新しい決断', fuel: '魔力の知らせ', role: '役職の知らせ' };
export function foldNotes(state, api) {
  const me = meOf(state); if (!me || !canWatch(me)) return;
  const from = Math.max(state._slotLog ?? state.log.length, state._callStart ?? 0);
  const n = {};
  for (const e of state.log.slice(from)) {
    if (e.quiet || e.noted || (e.factions && !e.factions.includes(me.id))) continue;
    if (NOTE_KIND[e.kind]) { e.noted = true; n[NOTE_KIND[e.kind]] = (n[NOTE_KIND[e.kind]] || 0) + 1; }
    else if (e.kind === 'status' && /^【[^】]*を終えて】/.test(e.text || '')) e.noted = true;
  }
  const parts = Object.entries(n).map(([k, v]) => `${k}${v > 1 ? v : ''}`);
  if (!parts.length) return;
  const first = !(state.hints ||= {}).notes; state.hints.notes = true;
  api.log(state, 'notes', `――手帳に書き留めた：${parts.join('・')}${first ? '（手帳の「情報」「ヒント」で読めます）' : ''}`, 'ドラマの物差し：情報だけの行をまとめた', { factions: [me.id] });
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
  const drops = state.factions.filter((f) => was(f.id)?.alive && !f.alive && !f.merged);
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
  // その時の英霊と名前の見え方を覚えておく（後で別の英霊と契約し直しても、あらすじは当時の名前のまま）
  const who = {}; for (const m of pts.join('').matchAll(/\{\{S:(F\d+)\}\}/g)) { const f = state.factions.find((x) => x.id === m[1]); if (f) who[f.id] = { sv: f.servant.id, st: f === me ? null : state.intel?.[me.id]?.[f.id]?.stage ?? 0 }; }
  (state.chapters ||= []).push({ day: state.turn, title, points: pts, who, hook, bond: Math.round(me.bond), n });
  api.log(state, 'chapterEnd', `第${state.turn}章「${title}」　了`, '章の終わり', { factions: [me.id], lines: pts, hook: state._hooked === state.turn ? null : hook }); // 語り部の引きが出た日は、カードの引きは外す
}

// =============================================================
// 今日の二人（退屈さの改善⑤・UX_PLAN 第12節・作者OK 12-15）
//   自分から起こしたのではない日常の場面（幕間の日常会話・ひととき・勝手に起きた交流）は、
//   その場では流さず、1日の終わりに「今日の二人」1枚にまとめる（場面の名前＋最後の1行。押すと全部読める）。
//   設定「日常の場面：その場で流す」なら今まで通り（engine の state.foldDaily）。
// =============================================================
export const FOLD_KINDS = new Set(['interlude', 'talk', 'sep']);
/** 場面の始まり：これから出る幕間・会話の行に印をつける。まとめない時は null */
export function foldBegin(state) {
  if (!state.foldDaily) return null;
  state._foldN = (state._foldN || 0) + 1; state._fold = state._foldN; return state._foldN;
}
export function foldEnd(state) { state._fold = null; }
/** やっぱりその場で見せる（選択が続いた・戦いになった など） */
export function unfold(state, id) { if (id) for (const e of state.log) if (e.fold === id) delete e.fold; }
/** 見出し「幕間 ―― 所属」→「幕間「所属」」／「交流 ―― A と B」→「交流「Bと」」 */
function sceneTitle(e, me) {
  const [k, rest = ''] = String(e?.text || '').split(' ―― ');
  if (k === '交流') { const who = rest.split(' と ').find((n) => n !== me.master.name) || rest; return `交流「${who}と」`; }
  return `${k}「${rest}」`;
}
/** 1日の終わり（章の終わりの前）・聖杯戦争の終わり：まとめた場面を1枚に */
export function todayCard(state, api) {
  const me = meOf(state); if (!me) return;
  const scenes = new Map();
  for (const e of state.log) {
    if (!e.fold || e.carded) continue;
    e.carded = true;
    if (!scenes.has(e.fold)) scenes.set(e.fold, []);
    if (e.kind !== 'sep') scenes.get(e.fold).push(e);
  }
  const list = [...scenes.values()].filter((xs) => xs.length);
  if (!list.length) return;
  const out = list.map((xs) => {
    const head = xs.find((x) => x.kind === 'interlude');
    const body = xs.filter((x) => x.kind !== 'interlude');
    const last = [...body].reverse().find((x) => !x.speaker) || body[body.length - 1];
    return { title: sceneTitle(head, me), last: last?.text || '', lines: body.map((x) => ({ t: x.text, sp: x.speaker || null })) };
  });
  api.log(state, 'today', '今日の二人', `${out.length}つの場面`, { factions: [me.id], lines: out.map((o) => `${o.title}　${o.last}`), scenes: out });
}
