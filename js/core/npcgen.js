// =============================================================
// npcgen.js — NPCのマスターをランダムに作る（キャラメイクのダイスを使い回す）
//   ・主人公以外のマスターを、毎回ちがう人物に入れ替える（開発版のマスターを使うオプションもある）
//   ・相棒の英霊も、登録されている英霊（自作の英霊を含む）からランダムに選ぶ
//   ・触媒召喚の触媒は、もとの開発版マスターの設定を引き継ぐ（その英霊を呼んだ触媒）
//   シードから決まるので、同じシードなら同じ顔ぶれになる。
// =============================================================
import { RNG } from './rng.js';
import { newSheet, rollBirth, rollName, familyOf, rollCircuits, rollParams, rollRole, rollMagic, rollExtraRole, rollSkills, rollFate, rollInner, draftLook, draftWish, draftMemo, toMasterText } from './charmake.js';
import { parseSettings } from './parser.js';
import { RACES } from '../data/race.js';

const isNone = (v) => !v || /^(なし|無し|none|-)$/i.test(String(v));

/**
 * 1回の聖杯戦争に参加する英霊の数を size にする（主人公の陣営を含む）。
 * 主人公のマスターと、必ず出したい英霊（前の英霊など）のマスターは残し、ほかはシードから選ぶ。英霊のいないマスターはそのまま。
 */
export function limitWarSize(data, seed, size, playerMasterId, keepServants = [], playerServantId = null) {
  if (!size || size === 'すべて') return data;
  const n = Number(size); if (!n) return data;
  const rng = new RNG(`warsize::${seed}`);
  const pm = playerMasterId || data.masters.find((m) => !isNone(m.servantId))?.id;
  const withSv = data.masters.filter((m) => m.id !== pm && !isNone(m.servantId));
  if (withSv.length + 1 <= n) return data;
  const must = withSv.filter((m) => keepServants.includes(m.servantId));
  let rest = rng.shuffle(withSv.filter((m) => !must.includes(m)));
  // 7騎以下の時は、クラスが被らないように選ぶ（被らない組み合わせが足りない時だけ、被りを許して埋める）
  if (n <= 7) {
    const clsOf = (sid) => data.servants.find((s) => s.id === sid)?.class || '';
    const used = new Set([clsOf(playerServantId || data.masters.find((m) => m.id === pm)?.servantId), ...must.map((m) => clsOf(m.servantId))]);
    const uniq = []; const dup = [];
    for (const m of rest) { const c = clsOf(m.servantId); if (c && !used.has(c)) { used.add(c); uniq.push(m); } else dup.push(m); }
    rest = [...uniq, ...dup];
  }
  const keep = new Set([pm, ...[...must, ...rest].slice(0, n - 1).map((m) => m.id)]);
  data.masters = data.masters.filter((m) => keep.has(m.id) || (m.id !== pm && isNone(m.servantId)));
  data.companions = (data.companions || []).filter((c) => data.masters.some((m) => m.id === c.masterId));
  return data;
}

/** 1人分のマスターを作って、[マスター] のテキストで返す */
export function randomMasterText(seed, idx, servantId, summon, opt = {}) {
  const cs = newSheet(`${seed}::npc${idx}`);
  if (cs.rng.chance(RACES.ホムンクルス.npcChance)) cs.d.race = 'ホムンクルス'; // まれに、造られた命のマスター
  rollBirth(cs);
  if (cs.d.gender === 'その他' && cs.rng.chance(0.5)) cs.d.gender = cs.rng.pick(['男', '女']);
  if (opt.femaleChance && cs.d.gender === '男' && new RNG(`${seed}::empress${idx}`).chance(opt.femaleChance)) cs.d.gender = '女'; // 大アルカナ「3 女帝」：女性のマスターが多い（専用の乱数）
  cs.d.name = rollName(cs, cs.rng.chance(0.3) ? '出身地' : '日本');
  { // ハーフの名前（1割）・姓を重ねない（作者 12-21）。ほかのダイスがずれないよう、名前だけの乱数で振り直す
    const nr = new RNG(`${seed}::name${idx}`); const used = opt.usedFamilies;
    if (nr.chance(0.1)) cs.d.name = rollName({ d: cs.d, rng: nr }, 'ハーフ');
    for (let k = 0; used && used.has(familyOf(cs.d.name)) && k < 12; k++) cs.d.name = rollName({ d: cs.d, rng: nr }, nr.chance(0.3) ? '出身地' : '日本');
    used?.add(familyOf(cs.d.name));
  }
  rollCircuits(cs); rollParams(cs); rollRole(cs, { magic: false });
  if (cs.d.role === '非魔術師') cs.d.role = '魔術使い'; // 非魔術師はマスターとしては不利すぎるので、NPCは「魔術使い」以上に（巻き込まれは主人公だけの楽しみ）
  rollMagic(cs);
  rollExtraRole(cs); cs.d.extraRoles = [cs.d.rolledRole];
  rollSkills(cs); rollFate(cs); rollInner(cs);
  cs.d.appearance = draftLook(cs); cs.d.wish = draftWish(cs); cs.d.memo = draftMemo(cs);
  cs.d.id = `npc${idx}_${String(seed).replace(/[^0-9A-Za-z]/g, '').slice(0, 8).toLowerCase()}`;
  cs.d.servantId = servantId;
  let text = toMasterText(cs);
  if (summon?.type) text += `\n召喚: ${summon.type}`;
  if (summon?.catalyst) text += `\n触媒: ${summon.catalyst}`;
  // 非魔術師はマスターとしては不利すぎるので、NPCは「魔術使い」以上に寄せる（巻き込まれは主人公だけの楽しみ）
  return text.replace(/^役割: 非魔術師$/m, '役割: 魔術使い').replace(/^魔術系統: なし.*$/m, '魔術系統: 魔術使い').replace(/（眠っている）/, '').replace(/^召喚: .*\n(召喚: )/m, '$1');
}

/**
 * data（buildData の結果）の、主人公以外のマスターをランダムな人物に入れ替える。
 * playerMasterId：主人公のマスター（入れ替えない）／keepServants：必ず出したい英霊（前の英霊との再会など）
 */
export function randomizeNpcMasters(data, seed, playerMasterId, keepServants = [], excludeIds = [], opt = {}) {
  const rng = new RNG(`npcgen::${seed}`);
  const pm = playerMasterId || data.masters.find((m) => !isNone(m.servantId))?.id;
  const player = data.masters.find((m) => m.id === pm);
  const slots = data.masters.filter((m) => m.id !== pm && !isNone(m.servantId)); // 英霊のいるNPCマスター
  const nonePlayers = data.masters.filter((m) => m.id !== pm && isNone(m.servantId)); // 英霊のいない（脱落）マスターはそのまま
  // 英霊の割り当て：主人公の英霊以外から、ランダムに（必ず出したい英霊を先に）
  const taken = new Set([player?.servantId, ...excludeIds].filter(Boolean)); // 主人公の英霊（組み合わせで選んだ英霊も）はNPCに渡さない
  const pool = rng.shuffle(data.servants.filter((s) => s.status !== 'はぐれ' && !taken.has(s.id)).map((s) => s.id));
  const must = keepServants.filter((id) => pool.includes(id));
  let order = [...must, ...pool.filter((id) => !must.includes(id))];
  // まだ出ていないクラスの英霊から先に割り当てる（参加7騎でクラスが被らないように）
  const clsOf = (sid) => data.servants.find((s) => s.id === sid)?.class || '';
  const usedCls = new Set([clsOf(excludeIds[0] || player?.servantId), ...must.map(clsOf)].filter(Boolean));
  const first = []; const later = [];
  for (const id of order.filter((x) => !must.includes(x))) { const c = clsOf(id); if (c && !usedCls.has(c)) { usedCls.add(c); first.push(id); } else later.push(id); }
  order = [...must, ...first, ...later];
  // もとのマスターの触媒（その英霊を呼んだ聖遺物）を英霊ごとに覚えておく
  const catalystOf = Object.fromEntries(data.masters.filter((m) => m.servantId && m.catalyst).map((m) => [m.servantId, m.catalyst]));
  const usedFamilies = new Set([player, ...nonePlayers].filter(Boolean).map((m) => familyOf(m.name))); // 姓を重ねない（主人公・残すマスターと）
  const fresh = slots.map((m, i) => {
    const sid = order[i]; if (!sid) return null;
    const cat = catalystOf[sid];
    const summon = cat && rng.chance(0.6) ? { type: '触媒召喚', catalyst: cat } : { type: rng.chance(0.75) ? '縁召喚' : '偶発召喚' };
    const r = parseSettings(randomMasterText(seed, i, sid, summon, { ...opt, usedFamilies }), 'master');
    return r.masters[0] || null;
  }).filter(Boolean);
  const ids = new Set([pm, ...fresh.map((m) => m.id), ...nonePlayers.map((m) => m.id)]);
  data.masters = [player, ...fresh, ...nonePlayers].filter(Boolean);
  data.companions = (data.companions || []).filter((c) => ids.has(c.masterId)); // 入れ替えたマスターの同行者は外す
  return data;
}
