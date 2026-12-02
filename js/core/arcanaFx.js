// =============================================================
// arcanaFx.js — 大アルカナの効果（実装計画 P3-2）
//   カードの抽選と対象は arcana.js。ここは、出たカードが展開に色を付ける処理。
//   ・arcanaSetup   … createGame の中（陣営・地図・聖杯の後、開幕のログの前）：強さ・友好度・同盟・聖杯・同行者
//   ・arcanaOpening … initWorld の後（因縁・縁者ができた後）：因縁（血縁・宿怨）・縁者・前兆の文
//   ・arcanaSlot    … 時間帯の終わり：霊脈の暴走・霊地が痩せる・一般人を狙う凶事
//   ・arcanaPolicy  … NPCの方針の重み（11 正義）
//   乱数は、そのカードが出ている時だけ引く（出ていない周回の展開は変わらない）。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { arcanaCard, hasArcana } from './arcana.js';
import { ARCANA_FX as FX, ARCANA_FX_TALK as T } from '../data/arcana.js';
import { frelAdd, frelGet, createPact, pairKey } from './bond.js';
import { arcanaPartner } from './partner.js';
import { TIES } from '../data/world.js';
import { LEYLINE_ORDER, PACT, DISTURB } from '../data/rules.js';

const byId = (state, id) => state.factions.find((f) => f.id === id);
const meOf = (state) => byId(state, state.playerId);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const ok = (f) => f && f.alive && f.masterAlive && !f.retired;
/** 互いの存在を知っている（交渉できる）ことにする */
function acquaint(state, a, b) {
  for (const [x, y] of [[a, b], [b, a]]) {
    (state.disclosed[x.id] ||= {})[y.id] = true;
    if (state.intel?.[x.id]?.[y.id]) state.intel[x.id][y.id].contacted = true;
  }
}
/** 友好度を「少なくとも v」「多くても v」にそろえる */
const frelAtLeast = (state, a, b, v) => { const d = v - frelGet(state, a, b); if (d > 0) frelAdd(state, a, b, d); };
const frelAtMost = (state, a, b, v) => { const d = v - frelGet(state, a, b); if (d < 0) frelAdd(state, a, b, d); };

/** 開幕の前（ログを出す前）に当てる効果 */
export function arcanaSetup(state, rng) {
  if (!state.arcana) return;
  const me = meOf(state);
  state.arcanaFx = {};
  // 0 愚者：不完全な聖杯（願いへの影響は P5）／15 悪魔：汚染された聖杯
  if (hasArcana(state, 'fool')) state.grail.incomplete = true;
  if (hasArcana(state, 'devil')) state.grail.contaminated = true;
  // 7 戦車：1陣営が初めから強く、ほかの陣営から敵視される
  const ch = arcanaCard(state, 'chariot'); const cf = ch && byId(state, ch.target);
  if (cf) {
    cf.sMaxHp = Math.round(cf.sMaxHp * FX.chariot.hpMul); cf.sHp = cf.sMaxHp;
    cf.sc = { ...cf.sc, power: { ...cf.sc.power, value: Math.round(cf.sc.power.value * FX.chariot.powerMul * 100) / 100 } };
    for (const o of state.factions) if (o !== cf) frelAdd(state, cf, o, FX.chariot.frel);
  }
  // 12 吊るされた男：2つの陣営が初めから固い同盟（裏切りにくい）
  const hg = arcanaCard(state, 'hanged');
  if (hg?.target) {
    const [a, b] = hg.target.map((id) => byId(state, id));
    frelAtLeast(state, a, b, FX.hanged.frel);
    createPact(state, a, b, '同盟', PACT.turns.同盟);
    state.pacts[pairKey(a.id, b.id)].bound = true;
    acquaint(state, a, b);
  }
  // 18 月：主人公と激しく敵対（友好度。因縁は arcanaOpening で）
  const mo = arcanaCard(state, 'moon'); const mf = mo && byId(state, mo.target);
  if (mf && me) {
    frelAtMost(state, me, mf, FX.moon.frel);
    for (const [x, y] of [[me, mf], [mf, me]]) { const r = (x.fix ||= {})[y.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.max(r.m, TIES.types.find((t) => t.key === FX.moon.tie).fix); r.why = `因縁：${FX.moon.tie}`; }
  }
  // 19 太陽：主人公と初めから同盟
  const su = arcanaCard(state, 'sun'); const sf = su && byId(state, su.target);
  if (sf && me?.masterAlive) {
    frelAtLeast(state, me, sf, FX.sun.frel);
    createPact(state, me, sf, '同盟', PACT.turns.同盟);
    acquaint(state, me, sf);
  }
  // 1 魔術師：1陣営のマスターが魔術協会の精鋭（練度・最大魔力・使い魔。協会の資料は arcanaOpening で）
  const mg = arcanaCard(state, 'magician'); const mgf = mg && byId(state, mg.target);
  if (mgf?.masterAlive) {
    for (const p of [mgf.master.prof, mgf.master._profNoGear].filter(Boolean)) p.magic = Math.min(FX.magician.magicMax, (p.magic || 0) + FX.magician.magic);
    mgf.manaMax += FX.magician.mana; mgf.mana += FX.magician.mana; mgf.arcanaFam = FX.magician.fam;
  }
  // 4 皇帝：1陣営が土地の古い家（霊地を2つ・拠点の陣地・ほかの陣営から疎まれる。毎朝の噂は arcanaSlot で）
  const em = arcanaCard(state, 'emperor'); const emf = em && byId(state, em.target);
  if (emf) {
    const homes = new Set(state.factions.map((f) => f.home));
    const dist = (a) => (state.map.byId[emf.home]?.neighbors.includes(a.id) ? 1 : 2);
    const ley = state.map.areas.filter((a) => a.leyline && a.leyline !== '通常' && !a.owner && !homes.has(a.id)).sort((x, y) => dist(x) - dist(y));
    for (const a of ley.slice(0, FX.emperor.leylines)) a.owner = emf.id;
    emf.fort = Math.max(emf.fort || 0, FX.emperor.fort); emf.workshop = true;
    for (const o of state.factions) if (o !== emf) frelAdd(state, o, emf, FX.emperor.frel);
  }
  // 6 恋人：主人公に同行者
  if (hasArcana(state, 'lovers')) state.arcanaFx.loversPartner = !!arcanaPartner(state, rng, FX.lovers.romanceChance);
  // 8 力：霊脈が暴走する日
  const st = arcanaCard(state, 'strength');
  if (st?.target) state.arcanaFx.strength = { day: rng.int(FX.strength.dayMin, FX.strength.dayMax), area: st.target, done: false };
}

/** 因縁・縁者ができた後：大アルカナの因縁と縁者、開幕の前兆の文 */
export function arcanaOpening(state, api) {
  if (!state.arcana) return;
  const me = meOf(state); if (!me) return;
  const rng = state.rng;
  // 17 星：1陣営のマスターが主人公の親族（因縁「血縁」）／18 月：因縁「宿怨」（主人公は初めから知っている）
  const tie = (cardId, known) => {
    const c = arcanaCard(state, cardId); const o = c && byId(state, c.target); if (!o) return;
    const ty = TIES.types.find((t) => t.key === FX[cardId].tie);
    state.ties.push({ a: me.id, b: o.id, key: ty.key, known, arcana: cardId });
    if (cardId === 'star') {
      frelAdd(state, me, o, ty.frel);
      for (const [x, y] of [[me, o], [o, me]]) { const r = (x.fix ||= {})[y.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.max(r.m, ty.fix); r.why = `因縁：${ty.key}`; }
    }
  };
  if (hasArcana(state, 'star')) tie('star', rng.chance(FX.star.knownChance));
  if (hasArcana(state, 'moon')) tie('moon', true);
  // 16 塔：主人公の縁者が狙われる（縁者がいなければ、一人できる）
  if (hasArcana(state, 'tower') && me.masterAlive && !state.kin.some((k) => k.fid === me.id)) {
    const sur = String(me.master.name).split(/[ 　・]/)[0];
    const rel = rng.pick(['妹', '弟', '母', '祖母']);
    const given = rng.pick(['結衣', '葵', '紬', '小春', '湊', '蓮', '千代', '静江']);
    state.kin.push({ id: `K${state.kin.length + 1}`, fid: me.id, name: /^[぀-ヿ一-鿿]+$/.test(sur) ? `${sur} ${given}` : given, rel, area: me.home, status: '平穏', arcana: 'tower' });
  }
  // 前兆の文（主人公が感じ取ること。数字は detail だけ）
  const Am = me.master.name;
  if (hasArcana(state, 'fool')) api.log(state, 'narr', T.fool, '大アルカナ：0 愚者（不完全な聖杯）', { factions: [me.id], flavor: true });
  if (hasArcana(state, 'devil')) api.log(state, 'narr', fill(T.devil, { Am }), '大アルカナ：XV 悪魔（汚染された聖杯）', { factions: [me.id], flavor: true });
  const ch = arcanaCard(state, 'chariot'); const cf = ch && byId(state, ch.target);
  if (cf) api.log(state, 'narr', fill(T.chariot, { cls: cf.servant.class }), `大アルカナ：VII 戦車（霊基×${FX.chariot.hpMul}・強さ重み×${FX.chariot.powerMul}・ほかの陣営との友好度${FX.chariot.frel}）`, { factions: [me.id] });
  const mg = arcanaCard(state, 'magician'); const mgf = mg && byId(state, mg.target);
  if (mgf) {
    api.log(state, 'narr', T.magician, `大アルカナ：I 魔術師（${mgf.master.name}：魔術+${FX.magician.magic}・最大魔力+${FX.magician.mana}・使い魔+${FX.magician.fam}・協会の資料）`, { factions: [me.id], flavor: true });
    for (const t of state.rng.shuffle(state.factions.filter((x) => x !== mgf && x.alive && !x.hidden)).slice(0, FX.magician.files)) api.intelEvent(state, mgf, t, 'exchange', { amount: FX.magician.filesAmount }); // 協会の資料
  }
  const em = arcanaCard(state, 'emperor'); const emf = em && byId(state, em.target);
  if (emf) api.log(state, 'narr', T.emperor, `大アルカナ：IV 皇帝（${emf.master.name}：霊地${state.map.areas.filter((a) => a.owner === emf.id).length}つ・陣地・毎朝の噂・ほかの陣営から友好度${FX.emperor.frel}）`, { factions: [me.id], flavor: true });
  const su = arcanaCard(state, 'sun'); const sf = su && byId(state, su.target);
  if (sf && me.masterAlive) api.log(state, 'narr', fill(T.sun, { B: api.S(sf), Bm: sf.master.name }), `大アルカナ：XIX 太陽（初めから同盟・友好度${frelGet(state, me, sf)}）`, { factions: [me.id], important: true });
}

/** 時間帯の終わり */
export function arcanaSlot(state, SL, api) {
  if (!state.arcana || state.over) return;
  const me = meOf(state);
  // 8 力：霊脈の暴走（前の日の朝に前兆、当日に暴走）
  const st = state.arcanaFx?.strength;
  if (st && !st.done) {
    const a = state.map.byId[st.area];
    if (SL.key === '朝' && state.turn === st.day - 1) api.log(state, 'narr', fill(T.strengthOmen, { loc: a.name }), `大アルカナ：VIII 力（第${st.day}日の${FX.strength.slot}に暴走）`, { area: a.id });
    if (SL.key === FX.strength.slot && state.turn === st.day) {
      st.done = true;
      const before = a.leyline;
      a.disturbance = Math.min(DISTURB.max, FX.strength.disturb);
      a.leyline = '通常';
      api.log(state, 'climax', fill(T.strengthBurst, { loc: a.name }), `大アルカナ：VIII 力 ／ 騒乱度${a.disturbance}・霊地 ${before}→通常（霊脈が焼き切れた）`, { area: a.id, important: true });
      for (const f of state.factions.filter((x) => x.location === a.id && (x.alive || x.masterAlive))) {
        const ds = f.alive ? Math.round(f.sMaxHp * FX.strength.sHpFrac) : 0; const dm = f.masterAlive ? Math.round(f.mMaxHp * FX.strength.mHpFrac) : 0;
        if (f.alive) f.sHp = Math.max(1, f.sHp - ds);
        if (f.masterAlive) f.mHp = Math.max(1, f.mHp - dm);
        api.log(state, 'narr', fill(T.strengthHit, { A: api.S(f) }), `霊脈の暴走：霊基-${ds}（${f.sHp}/${f.sMaxHp}）・マスター-${dm}（${f.mHp}/${f.mMaxHp}）`, { factions: [f.id], area: a.id });
      }
    }
  }
  // 4 皇帝：毎朝、土地の家の情報網に噂が集まる（1陣営の手がかり）
  const em = arcanaCard(state, 'emperor'); const emf = em && byId(state, em.target);
  if (emf && ok(emf) && SL.key === '朝') { const t = state.rng.pick(state.factions.filter((x) => x !== emf && x.alive && !x.hidden)); if (t) api.intelEvent(state, emf, t, 'rumor', { amount: FX.emperor.rumor }); }
  // 14 節制：毎朝、どこか1か所の霊地が1段階弱まる
  if (hasArcana(state, 'temperance') && SL.key === '朝' && state.turn >= FX.temperance.fromDay) {
    const pool = state.map.areas.filter((a) => a.leyline && a.leyline !== '通常');
    const a = state.rng.pick(pool);
    if (a) {
      const before = a.leyline; a.leyline = LEYLINE_ORDER[Math.max(0, LEYLINE_ORDER.indexOf(before) - 1)];
      if (me?.masterAlive) api.log(state, 'narr', fill(T.temperance, { loc: a.name }), `大アルカナ：XIV 節制 ／ 霊地 ${before}→${a.leyline}`, { factions: [me.id], area: a.id, flavor: true });
    }
  }
  // 13 死神：1陣営が夜ごとに一般人を狙う（魂喰い）。騒乱度が上がり、監督役に睨まれる
  const de = arcanaCard(state, 'death'); const df = de && byId(state, de.target);
  if (df && SL.key === '夜' && ok(df) && !df.hidden && state.turn >= FX.death.fromDay && state.rng.chance(FX.death.chance)) {
    const a = state.map.byId[df.location];
    a.disturbance = Math.min(DISTURB.max, Math.round(((a.disturbance || 0) + FX.death.disturb) * 100) / 100);
    df.mana = Math.min(df.manaMax, df.mana + FX.death.mana);
    state.arcanaFx.deathCount = (state.arcanaFx.deathCount || 0) + 1;
    api.log(state, 'narr', fill(T.deathRumor, { loc: a.name }), `大アルカナ：XIII 死神（${df.master.name}の魂喰い ${state.arcanaFx.deathCount}回目・魔力+${FX.death.mana}・騒乱度${a.disturbance}）`, { area: a.id });
    const o = state.overseer;
    if (o && !o.dead) {
      o.warnings[df.id] = (o.warnings[df.id] || 0) + 1; // 警告が重なると、中立の監督役は討伐令を出す
      if (!state.arcanaFx.deathNotice) { state.arcanaFx.deathNotice = true; api.log(state, 'overseer', fill(T.deathOverseer, { O: o.name }), `監督役の警告（${df.servant.class}陣営 ${o.warnings[df.id]}回目）`, {}); }
    }
  }
}

/** NPCの方針の重み（decidePolicy の最後に掛ける） */
export function arcanaPolicy(state, f, base) {
  if (!state.arcana || f.id === state.playerId) return;
  const ju = arcanaCard(state, 'justice');
  if (ju?.target === f.id) for (const [k, m] of Object.entries(FX.justice.policyMul)) if (base[k]) base[k] *= m;
}
