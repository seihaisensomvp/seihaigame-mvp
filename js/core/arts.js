// =============================================================
// arts.js — マスターの戦闘術（流派）。表は data/arts.js（DESIGN.md 77節）
//   m.art = { name, lv }（lv は 0〜3：初伝・中伝・奥伝・皆伝）
//   data だけを import する（drama.js / engine.js / equipment.js は import しない：循環を避ける）
// =============================================================
import { ART_APT, ART_XP, ART_GROW_TALK, ARTS, ART_LV, ART_FIT, ART_FROM_SKILL, ART_LV_BY_RANK, ART_TEACH, ART_TALK, MYSTERY } from '../data/arts.js';
import { ITEMS } from '../data/equipment.js';

const r2 = (n) => Math.round(n * 100) / 100;
const clampLv = (n) => Math.max(0, Math.min(ART_LV.names.length - 1, n));

/** 設定テキスト「八極拳（奥伝）」「剣術 3」→ { name, lv } */
export function parseArt(text) {
  const t = String(text || '').trim(); if (!t || /^なし/.test(t)) return null;
  const name = Object.keys(ARTS).find((k) => t.includes(k)); if (!name) return null;
  const byName = ART_LV.names.findIndex((n) => t.includes(n));
  const num = t.match(/[1-4１-４]/);
  const lv = byName >= 0 ? byName : num ? '1234１２３４'.indexOf(num[0]) % 4 : 1;
  return { name, lv: clampLv(lv) };
}
export const artLabel = (a) => (a ? `${a.name}（${ART_LV.names[a.lv]}）` : '');

/** 流派の表と段位の倍率 */
function A(m) { const a = m?.art; const D = a && ARTS[a.name]; return D ? { a, D, mul: ART_LV.mul[a.lv] } : null; }
/** いま持っている武器のタグ（なければ「素手」） */
function weaponTags(f) { const u = f?.gear?.武器; const it = u && ITEMS[f.items?.[u]?.id]; return it ? it.tags : ['素手']; }
/** 得物が流派に合うか：1.3（合う）／0.7（合わない） */
export function artFit(f) {
  const x = A(f.master); if (!x) return 1;
  const tags = weaponTags(f);
  return x.D.weapon.some((w) => tags.includes(w)) ? ART_FIT.match : ART_FIT.mismatch;
}
/** 戦闘力に足す値（得物の合う・合わないを含む）。f を渡さなければ得物は見ない */
export function artPow(m, f = null) { const x = A(m); return x ? r2(x.D.pow * x.mul * (f ? artFit(f) : 1)) : 0; }
/** 受けるダメージの倍率（1 − (1 − guard)×段位） */
export function artGuard(m) { const x = A(m); return x ? r2(1 - (1 - x.D.guard) * x.mul) : 1; }
export function artSpirit(m) { const x = A(m); return x ? r2(x.D.spirit * x.mul) : 0; }
export function artCounter(m) { const x = A(m); return x ? r2(x.D.counter * x.mul) : 0; }
export function artBreak(m) { const x = A(m); return x ? r2(x.D.brk * x.mul) : 0; }
export function artEvade(m) { const x = A(m); return x ? r2(x.D.evade * x.mul) : 0; }
/** 間合い：マスター戦の先手の取りやすさ（得物が合う時だけ） */
export function artReach(f) { const x = A(f.master); return x && artFit(f) > 1 ? ART_FIT.reach[x.D.reach] || 0 : 0; }

/**
 * 技に宿る神秘（MYSTERY）：英霊への通り具合（atk）と、英霊の攻撃への守り（def）
 *   notes は内訳（[名前, 値]）
 */
export function techMystery(m) {
  const p = m?.prof || {}; const M = MYSTERY; const x = A(m);
  const atk = []; const def = [];
  if (x) {
    const a = M.atk.artLv[x.a.lv] + x.D.spirit * x.mul;
    if (a > 0) atk.push([`${x.a.name}（${ART_LV.names[x.a.lv]}）${x.a.lv >= M.masteryLv ? 'の技に宿る神秘' : 'の気'}`, r2(a)]);
    if (M.def.artLv[x.a.lv]) def.push([`${x.a.name}の守り`, M.def.artLv[x.a.lv]]);
  }
  if ((p.body || 0) > M.atk.bodyFrom) atk.push(['人の域を超えた体術', r2((p.body - M.atk.bodyFrom) * M.atk.perBody)]);
  const lo = Math.min(p.magic || 0, p.body || 0);
  if (lo >= M.atk.synergyFrom) atk.push(['強化の魔術を乗せた技', r2(M.atk.synergyBase + (lo - M.atk.synergyFrom) * M.atk.perSynergy)]);
  if ((p.magic || 0) > M.def.magicFrom) def.push(['防御の魔術', r2((p.magic - M.def.magicFrom) * M.def.perMagic)]);
  if ((p.body || 0) > M.def.bodyFrom) def.push(['見切り', r2((p.body - M.def.bodyFrom) * M.def.perBody)]);
  const sum = (l) => r2(l.reduce((s, [, v]) => s + v, 0));
  return { atk: sum(atk), def: r2(Math.min(M.def.cap, sum(def))), atkNotes: atk, defNotes: def };
}

/** 描写の文（流派ごとの台詞があればそれ） */
export function artLines(kind, m) { const T = ART_TALK[kind]; return (m?.art && T[m.art.name]) || T.default; }

/** キャラメイク：パーク「武器術」の元のスキル → 流派（なければ null）。pickFist は格闘術の流派を選ぶ関数 */
export function artFromSkills(skills, pickFist) {
  let best = null;
  for (const { name, rank } of skills) {
    const key = Object.keys(ART_FROM_SKILL).find((k) => name.startsWith(k));
    if (!key) continue;
    const v = ART_FROM_SKILL[key]; const art = Array.isArray(v) ? pickFist(v) : v;
    const lv = ART_LV_BY_RANK.find(([at]) => rank >= at)[1];
    if (!best || lv > best.lv) best = { name: art, lv };
  }
  return best;
}

/** 英霊が教えられる流派（出典の地域 → クラス） */
export function teachableArts(sv) {
  const tags = sv.originTags || [];
  for (const [keys, arts] of ART_TEACH.origin) if (tags.some((t) => keys.some((k) => t.includes(k)))) return arts;
  return ART_TEACH.cls[sv.class] || [];
}
/**
 * 修行のあと（指導「武術」のある英霊）：流派を身につける・段位が上がる
 *   emit(list, vars, detail) はログを出す関数（drama.js が渡す）
 */
export function trainArt(state, f, emit) {
  const m = f.master;
  if (m.art && ARTS[m.art.name]) {
    if (m.art.lv >= ART_LV.names.length - 1 || m.art.lv >= artCap(m) || !state.rng.chance(ART_TEACH.lvUp * (ART_TEACH.lvUpMul[m.art.lv] ?? 0.3))) return null;
    const before = artLabel(m.art); m.art = { ...m.art, lv: m.art.lv + 1 };
    emit(ART_TALK.lvUp, { lv: ART_LV.names[m.art.lv], art: m.art.name }, `【戦闘術】${before}→${artLabel(m.art)}`);
    return m.art;
  }
  const cands = teachableArts(f.servant); if (!cands.length || !state.rng.chance(ART_TEACH.learn)) return null;
  m.art = { name: state.rng.pick(cands), lv: 0 };
  emit(ART_TALK.learn, { art: m.art.name }, `【戦闘術】${artLabel(m.art)}を身につけた：${ARTS[m.art.name].note}`);
  return m.art;
}

// =============================================================
// 武術の素養と、戦いの中での成長（DESIGN.md 86節）
//   m.artApt：0〜3（なし・並・あり・天賦）／ m.artXp：経験（段位が上がる・開花すると 0 に戻る）
// =============================================================
/** 設定テキスト「武術の素養: あり」→ 0〜3（書いていなければ null） */
export function parseApt(text) {
  const t = String(text ?? '').trim(); if (!t) return null;
  const i = ART_APT.names.indexOf(t); if (i >= 0) return i;
  const n = Number(t); return Number.isFinite(n) ? Math.max(0, Math.min(3, Math.round(n))) : null;
}
/** キャラメイク：能力（1〜100）と、キャラの種（seed の hash）から素養を決める。流派を持っていれば「あり」以上 */
export function aptFromParams(params, hash, art) {
  const F = ART_APT.fromParams;
  const v = Object.entries(F.w).reduce((s, [k, w]) => s + (params?.[k] || 0) * w, 0) + ((hash % (F.jitter * 2 + 1)) - F.jitter);
  const apt = F.at.find(([at]) => v >= at)[1];
  return art ? Math.max(apt, art.lv >= 3 ? 3 : 2) : apt;
}
/** 素養が書かれていないマスター（開発版・設定テキスト）：体術と流派から決める */
export function ensureArtApt(m) {
  if (m.artApt != null) { if (m.art) m.artApt = Math.max(m.artApt, m.art.lv >= 3 ? 3 : m.art.lv >= 2 ? 2 : m.artApt); return m.artApt; }
  const body = m.prof?.body ?? 1;
  let apt = ART_APT.fromBody.find(([at]) => body >= at)[1];
  if (m.art) apt = Math.max(apt, m.art.lv >= 3 ? 3 : 2);
  m.artApt = apt; m.artXp ||= 0;
  return apt;
}
/** 戦いで伸ばせる段位の上限 */
export function artCap(m) { return ART_APT.cap[m.artApt ?? 0] ?? 1; }
/** 次の段位（または開花）までに要る経験。もう伸びないなら null */
export function artNeed(m) {
  const apt = m.artApt ?? 0;
  if (!m.art) return ART_APT.bloom[apt];
  if (m.art.lv >= artCap(m)) return null;
  return Math.round(ART_APT.lvNeed[m.art.lv] * ART_APT.aptMul[apt]);
}
/** 表示用：素養の名前と、伸びしろの言葉（数字は出さない） */
export function aptStatus(m) {
  const apt = m.artApt ?? 0; const need = artNeed(m); const xp = m.artXp || 0;
  let state = '';
  if (!m.art) state = need == null ? '（英霊に教われば身につく）' : xp >= need * ART_APT.hintAt ? '（開花が近い）' : '（まだ眠っている。戦いや修行で目覚める）';
  else if (need == null) state = m.art.lv >= ART_LV.names.length - 1 ? '（極めた）' : '（これ以上は伸びにくい）';
  else state = xp >= need * ART_APT.hintAt ? '（次の段位が近い）' : `（${ART_LV.names[artCap(m)]}まで伸ばせる）`;
  return { name: ART_APT.names[apt], note: ART_APT.note[apt], state, xp, need };
}
/** 開花する流派：英霊に教わっていればその英霊の流派、そうでなければ得物に合う流派 */
function bloomArt(state, f) {
  const taught = f.discipleOf === f.servant?.id ? teachableArts(f.servant) : [];
  if (taught.length) return state.rng.pick(taught);
  const tags = weaponTags(f);
  const fit = Object.keys(ARTS).filter((k) => ARTS[k].weapon.some((w) => tags.includes(w)));
  return state.rng.pick(fit.length ? fit : Object.keys(ARTS));
}
/**
 * 経験を足す（マスター戦・敵マスター狙い・介入・修行）。開花・段位が上がったら emit でログを出す
 *   emit(list, vars, detail) は drama.js が渡す
 */
export function gainArtXp(state, f, amount, why, emit) {
  const m = f?.master; if (!m || !f.masterAlive || amount <= 0) return null;
  if (m.artApt == null) ensureArtApt(m); // 遊んでいる間は素養を変えない（上達しても上限は素養のまま）
  const need = artNeed(m); if (need == null) return null;
  const before = m.artXp || 0;
  m.artXp = r2(before + amount);
  if (m.artXp >= need) {
    m.artXp = 0; m._artHint = false;
    if (!m.art) {
      m.art = { name: bloomArt(state, f), lv: 0 };
      emit(ART_GROW_TALK.bloom, { art: m.art.name }, `【戦闘術の開花】${artLabel(m.art)}を身につけた（素養：${ART_APT.names[m.artApt]}・きっかけ：${why}）：${ARTS[m.art.name].note}`);
      return 'bloom';
    }
    const b = artLabel(m.art); m.art = { ...m.art, lv: m.art.lv + 1 };
    emit(ART_GROW_TALK.lvUp, { art: m.art.name, lv: ART_LV.names[m.art.lv] }, `【戦闘術】${b}→${artLabel(m.art)}（素養：${ART_APT.names[m.artApt]}・きっかけ：${why}）`);
    return 'lvUp';
  }
  if (!m._artHint && before < need * ART_APT.hintAt && m.artXp >= need * ART_APT.hintAt) {
    m._artHint = true;
    emit(m.art ? ART_GROW_TALK.hintLv : ART_GROW_TALK.hintBloom, { art: m.art?.name || '' }, `武術の経験 ${m.artXp}/${need}（${why}）`);
    return 'hint';
  }
  return null;
}

export const ART_XP_INTERVENE = ART_XP.intervene;
export { ART_XP };

// ---------- 敵のマスターの武術を見抜く ----------
/** 観る側 obsId が、f のマスターの武術を見た（その時の流派と段位を覚える） */
export function seeArt(state, obsId, f) {
  if (!f?.master?.art || obsId === f.id) return;
  const box = ((state.artSeen ||= {})[obsId] ||= {});
  const label = artLabel(f.master.art); const fresh = box[f.id] !== label;
  box[f.id] = label;
  return fresh ? label : null; // 新しく分かった（段位が変わった）時だけ返す
}
/** 観る側が知っている、f のマスターの武術（知らなければ null） */
/** 流派の説明（短い） */
export const artNote = (m) => (m?.art && ARTS[m.art.name]?.note) || '';
export const artSeenOf = (state, obsId, fid) => state.artSeen?.[obsId]?.[fid] || null;
