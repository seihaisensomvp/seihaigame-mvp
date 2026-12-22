// =============================================================
// personaPlan.js — 生い立ちのかけら（段階C）の判定と組み立て（設計：docs/PERSONA_DESIGN.md 第1〜4節）
//   1) 主人公の芯を読む（願いの組・隠れた願い・運命・年齢・種族・体の状態・縁者 …）
//   2) 組の型を、外す条件（ブラックリスト）・★の条件（ホワイトリスト）で振り分ける（外した理由も残す）
//   3) 受け皿3段：組の型 → 運命 → 汎用。かけらが全く出ない主人公はいない
//   4) かけら4つ：①組の型 ②運命（組をまたいでよい）③隠れた願いの組の型 ④組の型
//   5) 静かな夜に、1日1つまで出す（OK をもらった文だけ。仮文は画面に出さない）
//   物語専用の乱数だけを使う（戦い・絆などのゲームの数値は動かさない）。
// =============================================================
import { RNG } from './rng.js';
import { TYPES, TYPE_BY_ID, FATE_TYPES } from '../data/persona/types.js';
import { fragmentsOf, FRAG_BRIDGE } from '../data/persona/fragments.js';
import { KEEPSAKES, SOFT_KEEPS, ORIGIN_IN_4, NO_ORIGIN_IN_2 } from '../data/persona/keepsake.js';
import { wishGroup, hiddenGroupOf, oncePerDay } from './persona.js';
import { coreOf, speechOf, bodyOf, core2Of } from './masterSheet.js';
import { isBerserkServant } from './dialogue.js';

const S = (f) => `{{S:${f.id}}}`;
export const FRAG = { chance: 1, slot: '夜', lastDay: 4 }; // 静かな夜（自分の戦いが無かった夜）は必ず出す（作者 OK 12-22。前は6割）。④は第4日以降か、本性の場面の後

/** 主人公の芯（判定に使う事実）。プレイヤーには見せない */
export function personaFacts(state, f) {
  const m = f.master;
  const B = m.sheet?.big5 || {};
  const g = (k) => B[k] ?? 3;
  const kin = (state.kin || []).filter((k) => k.fid === f.id).map((k) => k.rel);
  return {
    group: wishGroup(m), hidden: hiddenGroupOf(m), wish: String(m.wish || ''),
    fate: m.sheet?.fate?.type || null, fateDetail: String(m.sheet?.fate?.detail || '').replace(/[（）()\s]/g, ''),
    age: m.age || null, race: m.race || '人間', body: bodyOf(m),
    noble: (m.affilTags || []).includes('名門魔術家'), head: /当主/.test(m.role || ''), rich: (m.sheet?.params?.金 ?? 3) >= 4, // 能力の目盛りは E:1〜A:5（B以上）
    desires: m.sheet?.desires || [], archetypes: m.sheet?.archetypes || [], kin,
    roles: [m.role, m.dailyLife, m.affiliation, ...(m.sheet?.extraRoles || [])].filter(Boolean).join('・'),
    foreign: !!m.birthplace && !/^(日本|不明|この街)/.test(String(m.birthplace)), magus: !!(m.crest || m.familyMagic),
    core: coreOf(m), core2: core2Of(m), speech: speechOf(m),
    agree: g('協調性'), neuro: g('神経症傾向'), extra: g('外向性'), consc: g('誠実性'), open: g('開放性'),
  };
}

/** 1つの条件（中は全部に当たる）。当たらなかった時は null、当たった時は理由の文 */
export function test(c, F) {
  const why = [];
  const has = (arr, v) => arr.some((x) => String(v || '').includes(x));
  if (c.wishHas) { if (!has(c.wishHas, F.wish)) return null; why.push(`願いの文に「${c.wishHas.find((x) => F.wish.includes(x))}」`); }
  if (c.fate) { if (!F.fate || !c.fate.includes(F.fate)) return null; why.push(`運命「${F.fate}」`); }
  if (c.fateDetail) { if (!new RegExp(c.fateDetail).test(F.fateDetail)) return null; why.push(`運命の細目「${F.fateDetail}」`); }
  if (c.kin) { const k = c.kin.find((x) => F.kin.includes(x)); if (!k) return null; why.push(`縁者に${k}`); }
  if (c.noble) { if (!F.noble) return null; why.push('名門魔術家'); }
  if (c.head) { if (!F.head) return null; why.push('名門の当主'); }
  if (c.rich) { if (!F.rich) return null; why.push('お金持ち'); }
  if (c.ageMax != null) { if (!F.age || F.age > c.ageMax) return null; why.push(`${F.age}歳`); }
  if (c.ageMin != null) { if (!F.age || F.age < c.ageMin) return null; why.push(`${F.age}歳`); }
  if (c.race) { if (!c.race.includes(F.race)) return null; why.push(`種族「${F.race}」`); }
  if (c.body) { if (!c.body.includes(F.body)) return null; why.push(`体の状態「${F.body}」`); }
  if (c.desire) { const d = c.desire.find((x) => F.desires.includes(x)); if (!d) return null; why.push(`求めるもの「${d}」`); }
  if (c.archetype) { const a = c.archetype.find((x) => F.archetypes.includes(x)); if (!a) return null; why.push(`類型「${a}」`); }
  if (c.core) { if (!c.core.includes(F.core)) return null; why.push(`本性「${F.core}」`); }
  if (c.agreeMax != null) { if (F.agree > c.agreeMax) return null; why.push(`協調性${F.agree}`); }
  if (c.neuroMin != null) { if (F.neuro < c.neuroMin) return null; why.push(`神経症傾向${F.neuro}`); }
  if (c.temp) { if (tempOf(F) !== c.temp) return null; why.push(`温度「${c.temp}」`); }
  return why.join('・') || '（条件なし）';
}
const anyOf = (list, F) => { for (const c of list || []) { const w = test(c, F); if (w) return w; } return null; };

/** 文の温度：冷たい（本性が冷え切る・昂る、または協調性が低い）／ 温かい */
export const tempOf = (F) => (['冷え切る', '昂る'].includes(F.core) || F.agree <= 2 ? 'cold' : 'warm');

/** 型を使えるか。{ ok, why }（外した理由・★で使えた理由） */
export function judgeType(t, F) {
  if (t.kind === 'star') { const w = anyOf(t.require, F); if (!w) return { ok: false, why: '★の条件に合わない' }; const x = anyOf(t.exclude, F); return x ? { ok: false, why: `外す：${x}` } : { ok: true, why: `★${w}` }; }
  const x = anyOf(t.exclude, F);
  return x ? { ok: false, why: `外す：${x}` } : { ok: true, why: '' };
}
const fateHit = (t, F) => t.fates.some((x) => x === F.fate || x === `${F.fate}（${F.fateDetail}）` || (F.fateDetail && x.startsWith(F.fate) && x.includes(F.fateDetail)));

/** 組の型を振り分けて、1つ選ぶ（運命が合う型は3倍選ばれやすい） */
function chooseType(group, F, rng, avoid = null) {
  const judged = TYPES.filter((t) => t.group === group).map((t) => ({ t, ...judgeType(t, F) }));
  const ok = judged.filter((j) => j.ok && j.t.id !== avoid);
  if (!ok.length) return { judged, pick: null };
  const pick = rng.weighted(ok, (j) => (fateHit(j.t, F) ? 3 : 1)).t;
  return { judged, pick };
}

/** 年齢・種族で外すかけら（子どもの頃・今の暮らしの物・大人の物） */
export function fragBlocked(fr, F) {
  const old = (F.age || 0) >= 100 || !['人間'].includes(F.race) && (F.age || 0) >= 60;
  if (F.race === 'ホムンクルス' && fr.tags.includes('childhood')) return '造られた生命（子どもの頃が無い）';
  if (F.keep && /磨/.test(fr.text || '') && SOFT_KEEPS.includes(F.keep)) return `思い出の品「${F.keep}」は磨けない`;
  if (old && (fr.tags.includes('childhood') || fr.tags.includes('modern'))) return `年齢・種族（${F.age || '?'}歳・${F.race}）`;
  if (F.age && F.age < 20 && fr.tags.includes('adult')) return `年齢（${F.age}歳）`;
  if (F.foreign && fr.tags.includes('japan')) return '外国の出身（日本の暮らしの物）';
  return null;
}

/** かけら4つの計画（1回の聖杯戦争で1度だけ作って、state に覚えておく） */
/** 運命のかけらの型の名前（空白・勝利/敗北は、キャラシートの中身ごとに文を分ける。作者 OK 12-20） */
export function fateFragId(F) {
  const d = F.fateDetail || '';
  if (F.fate === '空白') { if (d.includes('記憶喪失')) return 'fate_空白_記憶喪失'; if (d.includes('地獄を見た')) return 'fate_空白_地獄を見た'; }
  if (F.fate === '勝利/敗北' && d.includes('聖杯戦争')) { if (d.includes('勝利した')) return 'fate_勝利/敗北_勝利した'; if (d.includes('敗北した')) return 'fate_勝利/敗北_敗北した'; }
  if (F.fate === '勝利/敗北' && /勝利した/.test(d)) return 'fate_勝利/敗北_ほか勝利'; // 聖杯戦争ではない勝負（作者 OK 12-22）
  if (F.fate === '勝利/敗北' && /敗北した/.test(d)) return 'fate_勝利/敗北_ほか敗北';
  return `fate_${F.fate}`;
}

export function planPersona(state, f, { fresh = false } = {}) {
  const P = (state._persona ||= { used: [] });
  if (P.plan && !fresh && P.plan.fid === f.id) return P.plan;
  const F = personaFacts(state, f);
  const rng = new RNG(`persona::${state.seed ?? ''}::${f.id}`); // 物語専用の乱数
  const plan = { fid: f.id, facts: F, tier: null, main: null, judged: [], slots: [], hiddenJudged: [] };
  // 思い出の品（キャラシートから1つ。かけら・段階Bの文で繰り返し出す）
  const row = KEEPSAKES.find((r) => r.test(F)); plan.keepFrom = row.when;
  plan.keep = row.items[Math.floor(new RNG(`keep::${state.seed ?? ''}::${f.id}`).float() * row.items.length)];
  // 受け皿1段目：組の型
  let main = null;
  if (F.group) { const c = chooseType(F.group, F, rng); plan.judged = c.judged; if (c.pick) { main = c.pick.id; plan.tier = '組の型'; } }
  // 受け皿2段目：運命
  if (!main && F.fate && FATE_TYPES[F.fate] && !fragmentsOf(fateFragId(F))[0].draft) { main = fateFragId(F); plan.tier = '運命'; }
  // 受け皿3段目：汎用
  if (!main) { main = F.group === '無い' || !F.wish.trim() ? 'generic_none' : 'generic_wish'; plan.tier = '汎用'; }
  plan.main = main;
  const frag = (id, n, source) => { const fr = fragmentsOf(id)[n]; return { source, id, n, text: fr.text, mute: fr.mute || null, draft: !!fr.draft, tags: fr.tags, blocked: fragBlocked(fr, F) }; };
  // ② 運命のかけら（組をまたいで借りてよい）
  let s2 = null;
  if (F.fate && FATE_TYPES[F.fate] && plan.tier === '組の型') {
    const b = FATE_TYPES[F.fate].borrow && TYPE_BY_ID[FATE_TYPES[F.fate].borrow];
    if (b && b.id !== main && judgeType(b, F).ok) s2 = frag(b.id, 1, `運命「${F.fate}」から借りた型`);
    else s2 = frag(fateFragId(F), 1, `運命「${F.fate}」`);
  }
  if (s2?.draft) s2 = null; // 文の無い運命（細目の書かれていない「勝利/敗北」など）は、組の型の②で埋める
  // 思い出の品の由来が②と④で食い違う時は、②も組の型にそろえる（B3）
  if (s2 && ORIGIN_IN_4.includes(main) && s2.text.includes('{keep}') && !NO_ORIGIN_IN_2.includes(s2.id)) s2 = null;
  // ③ 隠れた願いの組の型
  let s3 = null;
  if (F.hidden) { const c = chooseType(F.hidden, F, rng, main); plan.hiddenJudged = c.judged; if (c.pick) s3 = frag(c.pick.id, 2, `隠れた願い「${F.hidden}」の型`); }
  plan.slots = [frag(main, 0, plan.tier), s2 || frag(main, 1, plan.tier), s3 || frag(main, 2, plan.tier), frag(main, 3, plan.tier)];
  // 品と動作の食い違いを防ぐ（総点検 12-22）：買う・磨く・身につけるなどの文には、同じ行の固い品を選び直す。無ければ「磨く」文だけ外す
  if (SOFT_KEEPS.includes(plan.keep) && plan.slots.some((x) => x.tags.includes('solid')) ) plan.keep = row.items.find((x) => !SOFT_KEEPS.includes(x)) || plan.keep;
  for (const x of plan.slots) x.blocked = fragBlocked(x, { ...F, keep: plan.keep });
  P.plan = plan;
  return plan;
}

/** 文の差し込み */
export function fillFrag(state, f, text) {
  const k = (state.kin || []).find((x) => x.fid === f.id);
  const v = { who: f.master.name, servant: S(f), keep: planPersona(state, f).keep, wish: String(f.master.wish || '').replace(/[。．]$/, ''), kin: k?.name || '', home: state.map?.byId?.[f.home]?.name || '' };
  return text.replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
}

const textOf = (s, f) => (s.mute && isBerserkServant(f.servant) ? s.mute : s.text);
/** 時間帯の終わり：静かな夜に、かけらを1日1つまで出す */
export function fragmentSlot(state, SL, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f?.masterAlive || f.retired || state.over || state.pendingDecision) return;
  if (SL.key !== FRAG.slot || f.lastBattleAt === state.phaseIndex) return;
  const P = (state._persona ||= { used: [] });
  if (P.once?.day?.frag === state.turn) return; // 1日1つまで
  const plan = planPersona(state, f);
  // 英霊を失った後は、英霊が出てくるかけらを飛ばして、ひとりで読めるものだけ（再契約したら、飛ばした分に戻る・作者 OK 12-22）
  const done = (P.fragDone ||= []);
  const next = plan.slots.findIndex((x, i) => !done.includes(i) && (f.alive || !textOf(x, f).includes('{servant}'))); if (next < 0) return;
  if (next === 3 && state.turn < FRAG.lastDay && !Object.keys(state._nature || {}).some((k) => k !== 'sealPrev')) return; // ④は第4日以降か、本性の場面の後
  const rng = new RNG(`frag::${state.seed ?? ''}::${state.phaseIndex ?? 0}`);
  if (rng.float() >= FRAG.chance) return;
  const s = plan.slots[next];
  done.push(next); oncePerDay(state, 'frag');
  if (s.draft || s.blocked) return; // 仮文・年齢や種族で外したかけらは、画面に出さない（順番だけ進める）
  if (s.id === 'generic_wish' && next === 3 && !wishSpokenSafe(state, f)) return; // 汎用（願いあり）の④は、願いを打ち明けた後だけ（願いの無い人は待たない）
  const text = textOf(s, f); // 言葉を失った英霊（狂化など）の時は、英霊が喋らない書き分けの文
  const [bk, bridge] = bridgeOf(state, f, rng, text.includes('{servant}')); // つなぎの一文を、かけらと同じ段落の頭に置く（間に別の行が入らない）
  api.log(state, 'narr', fillFrag(state, f, bridge ? `${bridge}${text}` : text), `人物：生い立ちのかけら（${s.source}・${s.n + 1}・つなぎ：${bk}）`, { factions: [f.id], keep: true, card: `frag_${s.id}_${s.n + 1}` });
}
/** その日の様子：英霊が別行動 → 戦いがあった → 英霊と過ごした直後 → 静かな日 */
function bridgeOf(state, f, rng, withSv = false) { // withSv：英霊が出てくるかけら。「英霊が出ていってひとりになった」の後には続けない（12-22）
  const dayStart = (state.phaseIndex ?? 0) - (state.slotIdx || 0);
  const talked = state.log.slice(-12).some((e) => ['talk', 'interlude'].includes(e.kind) && (e.factions || []).includes(f.id));
  let k = f.alive && f.split ? 'away' : f.lastBattleAt != null && f.lastBattleAt >= dayStart ? 'battle' : talked && f.alive ? 'talk' : 'quiet';
  if (withSv && ['away', 'talk'].includes(k)) k = 'quiet';
  const mute = isBerserkServant(f.servant);
  const pool = FRAG_BRIDGE[k].map((x) => (typeof x === 'string' ? { text: x } : x)).filter((x) => !(mute && x.noMute));
  return [k, pool.length ? pool[Math.floor(rng.float() * pool.length)].text : null];
}
const wishSpokenSafe = (state) => !!state._wishSpoken; // 語り部（narrator.wishSpoken）が、願いを打ち明けたと見つけた後だけ（読み込みの順番の都合で、印だけを見る）
