// =============================================================
// equipment.js — 装備品（ID・レアリティ・タグ）と、作成・調達・使用の決断
//   f.gear = { 武器: uid|null, 防具: uid|null, 礼装: [uid, uid], bag: [uid…] }、f.items = { uid: { id } }
//   装備の効果は gearFx(f, key) で合計して、戦闘・魔力・生存などに効かせる。
// =============================================================
import { ITEMS, RARITY, SLOTS_EQ, BAG_MAX, RECIPES, PROCURE, EQ_TALK } from '../data/equipment.js';
import { ROLE_DETAIL } from '../data/roleDetail.js';
import { registerDecision, HOOKS, playerOf, hasSkill, TIME_DECISIONS } from './decisions.js';
import { isMagus } from './life.js';
import { PPD } from '../data/rules.js';
import * as GUIDE from './guide.js';
import * as MY from './mystic.js';
import { compSlots, compGearIds, compGearNote } from './compGear.js';
import { PARTNER_MOOD } from '../data/partner.js';

const r2 = (n) => Math.round(n * 100) / 100;
const S = (f) => `{{S:${f.id}}}`;
const nextSlot = (s) => (s.turn - 1) * PPD + (s.slotIdx || 0);
export const itemOf = (f, uid) => ITEMS[f.items?.[uid]?.id];
export const itemLabel = (id) => { const it = ITEMS[id]; return it ? `${it.name}〔${RARITY[it.rarity].label}〕` : id; };

// ---------- 持ち物の出し入れ ----------
function newUid(state) { state.itemSeq = (state.itemSeq || 0) + 1; return `I${state.itemSeq}`; }
export function giveItem(state, f, id, autoEquip = true) {
  if (!ITEMS[id]) return null;
  f.items ||= {}; f.gear ||= { 武器: null, 防具: null, 礼装: [], bag: [] };
  const uid = newUid(state); f.items[uid] = { id };
  const it = ITEMS[id];
  if (autoEquip && it.slot === '武器' && (!f.gear.武器 || rank(itemOf(f, f.gear.武器)) < rank(it))) { if (f.gear.武器) f.gear.bag.push(f.gear.武器); f.gear.武器 = uid; }
  else if (autoEquip && it.slot === '防具' && (!f.gear.防具 || rank(itemOf(f, f.gear.防具)) < rank(it))) { if (f.gear.防具) f.gear.bag.push(f.gear.防具); f.gear.防具 = uid; }
  else if (autoEquip && it.slot === '礼装' && f.gear.礼装.length < SLOTS_EQ.礼装) f.gear.礼装.push(uid);
  else f.gear.bag.push(uid);
  while (f.gear.bag.length > BAG_MAX) { const drop = f.gear.bag.shift(); delete f.items[drop]; }
  applyGear(f);
  if (state._api && !state._gearInit) GUIDE.itemHint(state, f, id, state._api); // 手に入れた時の使い方
  f.itemsEver ||= []; if (!f.itemsEver.includes(id)) f.itemsEver.push(id); // 図鑑用
  return uid;
}
const rank = (it) => (it ? Object.keys(RARITY).indexOf(it.rarity) : -1);
export const equippedIds = (f) => [f.gear?.武器, f.gear?.防具, ...(f.gear?.礼装 || [])].filter(Boolean);

/** 装備の効果の合計 */
export function gearFx(f, key) {
  let v = key === 'guard' ? 1 : 0;
  for (const uid of equippedIds(f)) {
    const x = itemOf(f, uid)?.fx?.[key];
    if (x === undefined) continue;
    v = key === 'guard' ? v * x : v + x;
  }
  return r2(v);
}
/** 練度・最大魔力・生存率に装備を反映（外した時も、元の値から計算し直す） */
export function applyGear(f) {
  const m = f.master; if (!m) return;
  m._profNoGear ||= { ...m.prof };
  const p = { ...m._profNoGear };
  for (const uid of equippedIds(f)) for (const [k, b] of Object.entries(itemOf(f, uid)?.fx?.prof || {})) p[k] = r2((p[k] || 1) + b);
  m.prof = p;
  const mm = gearFx(f, 'manaMax');
  f._manaMaxBase ??= f.manaMax;
  f.manaMax = f._manaMaxBase + mm;
  m._gearSurvive = gearFx(f, 'survive');
}

// ---------- 最初の持ち物 ----------
function startingItems(f) {
  const m = f.master; const sh = m.sheet; const out = [];
  const pk = (n) => sh?.perks?.[n] || 0; const pr = (k) => sh?.params?.[k] ?? 3; const role = (r) => (sh?.extraRoles || []).includes(r);
  if (pk('銃火器') || m.role === '傭兵' || role('軍人')) out.push('pistol');
  if (role('軍人') || m.role === '傭兵') out.push('bulletVest');
  if (pk('武器術')) out.push(/道場|剣|武道/.test(m.dailyLife || '') ? 'bokken' : 'pipe'); // 道場の人は木刀
  // 追加ロールの詳細の品（黒鍵は、教会の代行者が得物に選んだ時だけ）
  for (const [r, k] of Object.entries(m.roleDetail || {})) out.push(...(ROLE_DETAIL[r]?.[k]?.items || []));
  if (pk('医術')) out.push('medkit', 'medkit');
  if (pk('工作')) out.push('smokeBomb');
  if (isMagus(m)) out.push('jewel');
  if (isMagus(m) && (pr('金') >= 4 || m.role === '名門の当主' || m.role === '土地の管理者')) out.push('wardCoat', 'jewel');
  if (pr('金') >= 4.5) out.push('manaRing');
  if (pk('情報処理') || pk('学識')) out.push('familiarCatalyst');
  // 戦う人の得物：選んだ武器だけを持つ（ほかの武器は持たない）
  if (m.weapon && ITEMS[m.weapon]) { for (let i = out.length - 1; i >= 0; i--) if (ITEMS[out[i]]?.slot === '武器') out.splice(i, 1); out.unshift(m.weapon); }
  if (!out.length) out.push('luckyCharm');
  if (pr('運') >= 4) out.push('luckyCharm');
  return out;
}
export function initGear(state, api) {
  state._gearInit = true;
  for (const f of state.factions) {
    f.items = {}; f.gear = { 武器: null, 防具: null, 礼装: [], bag: [] };
    if (!f.masterAlive || /^（/.test(f.master.name)) continue;
    for (const id of startingItems(f)) giveItem(state, f, id);
    for (const id of f.master.carryItems || []) giveItem(state, f, id); // 前の聖杯戦争から持ち越した品
    // 相棒の同行者が最初から持っている品（気質しだい。data/partner.js PARTNER_MOOD.item）
    const pid = PARTNER_MOOD[f.companion?.data?.partner?.mood]?.item;
    if (pid && ITEMS[pid]) {
      const uid = giveItem(state, f, pid, false); f.gear.bag = f.gear.bag.filter((x) => x !== uid);
      (f.companion.gear ||= { 武器: null, 防具: null, 礼装: null })[ITEMS[pid].slot] = uid;
    }
  }
  state._gearInit = false;
  const me = playerOf(state);
  state._api = api;
  if (me?.masterAlive) for (const u of [...equippedIds(me), ...me.gear.bag]) GUIDE.itemHint(state, me, me.items[u].id, api);
  if (me?.masterAlive) api.log(state, 'status', `【持ち物】${me.master.name}：${[...equippedIds(me), ...me.gear.bag].map((u) => itemLabel(me.items[u].id)).join('、') || 'なし'}`, '装備は情報タブの「陣営」で確認できる。決断「装備を整える」「道具を使う」で入れ替え・使用', { factions: [me.id] });
}

// ---------- 作り手の判定 ----------
export const isCasterLike = (f) => f.servant.class === 'キャスター' || hasSkill(f.servant, '道具作成');
export const isSmith = (f) => hasSkill(f.servant, '鍛冶') || hasSkill(f.servant, '武具作成') || (f.servant.originTags || []).some((t) => /刀工|鍛冶/.test(t)) || (hasSkill(f.servant, '道具作成') && f.servant.class !== 'キャスター');
const canMasterCraft = (f) => MY.craftPlus(f.master) > 0 || (isMagus(f.master) && f.master.prof.magic >= 3) || (f.master.sheet?.perks?.工作 || 0) >= 3;
function recipesFor(f, who) {
  const tags = [];
  if (who === 'master') { if (isMagus(f.master) && f.master.prof.magic >= 3) tags.push('magus'); if ((f.master.sheet?.perks?.工作 || 0) >= 3) tags.push('crafter'); }
  if (who === 'servant') { if (isCasterLike(f)) tags.push('caster'); }
  if (who === 'smith') { if (isSmith(f)) tags.push('smith'); }
  return RECIPES.filter((r) => r.by.some((b) => tags.includes(b)));
}
function craft(state, f, recipeId, who, api) {
  const r = RECIPES.find((x) => x.id === recipeId); if (!r) return;
  f.mana = r2(Math.max(0, f.mana - r.mana));
  // 出来：マスターは魔術・工作、英霊は宝具ランクと魔力で。会心ならもう一つ
  const skill = who === 'master' ? Math.max(f.master.prof.magic, (f.master.sheet?.perks?.工作 || 0)) + MY.craftPlus(f.master) : (f.servant.stats?.mag || 3); // 錬金術は腕が上がる
  const great = state.rng.chance(Math.min(0.5, 0.08 + skill * 0.06));
  giveItem(state, f, recipeId);
  if (great && ITEMS[recipeId].slot === '道具') giveItem(state, f, recipeId);
  const list = who === 'master' ? EQ_TALK.craftMaster : who === 'smith' ? EQ_TALK.forge : EQ_TALK.craftServant;
  api.emit(state, list, {}, { ...api.varsOf(state, f, null, state.map.byId[f.location]), item: itemLabel(recipeId), great: great ? EQ_TALK.great : '' }, 'growth', `作成：${itemLabel(recipeId)}（魔力−${r.mana}${great ? '・会心でもう一つ' : ''}）`, { factions: [f.id] });
}

// ---------- 決断 ----------
const servantBusy = (s, f) => f.svBusySlot === nextSlot(s);
registerDecision({ key: '装備を整える', cat: '装備', desc: '道具袋の品を装備する／装備を外す（時間を使わない）',
  cond: (s, f) => (!f.masterAlive ? { ok: false, hidden: true } : equipOptions(f).length ? { ok: true } : { ok: false, reason: '入れ替えられるものがない' }),
  choose: (s, f) => equipOptions(f),
  run: (s, f, api, key) => {
    const [act, uid] = key.split(':'); const it = itemOf(f, uid); if (!it) return;
    const g = f.gear;
    if (act === 'off') { for (const k of ['武器', '防具']) if (g[k] === uid) g[k] = null; g.礼装 = g.礼装.filter((x) => x !== uid); g.bag.push(uid); }
    else {
      g.bag = g.bag.filter((x) => x !== uid);
      if (it.slot === '礼装') { if (g.礼装.length >= SLOTS_EQ.礼装) g.bag.push(g.礼装.shift()); g.礼装.push(uid); }
      else { if (g[it.slot]) g.bag.push(g[it.slot]); g[it.slot] = uid; }
    }
    applyGear(f);
    api.log(s, 'decision-done', `${f.master.name}は${it.name}を${act === 'off' ? '外した' : '身につけた'}。`, it.desc, { factions: [f.id] });
  } }, '仕事を休む');
function equipOptions(f) {
  const out = [];
  for (const uid of f.gear?.bag || []) { const it = itemOf(f, uid); if (it && it.slot !== '道具') out.push({ key: `on:${uid}`, label: `${itemLabel(f.items[uid].id)}を装備`, desc: `${it.slot}：${it.desc}` }); }
  for (const uid of equippedIds(f)) out.push({ key: `off:${uid}`, label: `${itemLabel(f.items[uid].id)}を外す`, desc: itemOf(f, uid).slot });
  return out;
}
// ---------- 同行者との装備の受け渡し（時間を使わない。DESIGN.md 74節） ----------
/** 同行者が同じ場所にいて、受け渡しができるか（できなければ理由） */
function compHandoff(f) {
  const c = f.companion;
  if (!f.masterAlive || !c) return { ok: false, hidden: true };
  if (c.injured > 0) return { ok: false, reason: `${c.data.name}は負傷している` };
  if (f.split?.companion === 'servant') return { ok: false, reason: `${c.data.name}は英霊と別行動中` };
  return { ok: true };
}
const compGearOf = (f) => (f.companion.gear ||= { 武器: null, 防具: null, 礼装: null });
function giveOptions(f) {
  if (!f.companion) return [];
  const cg = compGearOf(f);
  return [...equippedIds(f), ...(f.gear?.bag || [])].filter((u, i, a) => a.indexOf(u) === i).filter((u) => compSlots.includes(itemOf(f, u)?.slot)).map((u) => {
    const it = itemOf(f, u); const cur = cg[it.slot] ? itemOf(f, cg[it.slot]) : null;
    return { key: u, label: `${itemLabel(f.items[u].id)}を渡す${equippedIds(f).includes(u) ? '（装備中）' : ''}`, desc: `${it.slot}：${compGearNote(f.items[u].id)}${cur ? `（今の${cur.name}は道具袋に戻る）` : ''}` };
  });
}
registerDecision({ key: '同行者に装備を渡す', cat: '装備', desc: '武器・防具・礼装を同行者に持たせる（1つずつ。時間を使わない）。見張り・狙われた時の被弾・推理などが少し変わる',
  cond: (s, f) => { const h = compHandoff(f); if (!h.ok) return h; return giveOptions(f).length ? { ok: true } : { ok: false, reason: '渡せる武器・防具・礼装がない' }; },
  choose: (s, f) => giveOptions(f),
  run: (s, f, api, uid) => {
    const it = itemOf(f, uid); if (!it || !compHandoff(f).ok) return;
    const g = f.gear; const cg = compGearOf(f); const c = f.companion.data;
    for (const k of ['武器', '防具']) if (g[k] === uid) g[k] = null;
    g.礼装 = g.礼装.filter((x) => x !== uid); g.bag = g.bag.filter((x) => x !== uid);
    if (cg[it.slot]) g.bag.push(cg[it.slot]); // 前に渡していた品は、主の道具袋へ
    cg[it.slot] = uid;
    applyGear(f);
    api.emit(s, EQ_TALK.giveComp, {}, { Am: f.master.name, C: c.name, item: it.name }, 'decision-done', `同行者の${it.slot}：${itemLabel(f.items[uid].id)}（${compGearNote(f.items[uid].id)}）`, { factions: [f.id] });
  } }, '仕事を休む');
registerDecision({ key: '同行者から装備を受け取る', cat: '装備', desc: '同行者に持たせた品を返してもらう（時間を使わない）。空いている枠があれば、そのまま身につける',
  cond: (s, f) => { const h = compHandoff(f); if (!h.ok) return h.hidden ? h : compGearIds(f).length ? h : { ok: false, hidden: true }; return compGearIds(f).length ? { ok: true } : { ok: false, reason: '同行者は何も預かっていない' }; },
  choose: (s, f) => compGearIds(f).map((u) => ({ key: u, label: `${itemLabel(f.items[u].id)}を受け取る`, desc: `${itemOf(f, u).slot}：${itemOf(f, u).desc}` })),
  run: (s, f, api, uid) => {
    const it = itemOf(f, uid); const cg = compGearOf(f); if (!it || cg[it.slot] !== uid || !compHandoff(f).ok) return;
    cg[it.slot] = null;
    const g = f.gear;
    if (it.slot === '礼装' && g.礼装.length < SLOTS_EQ.礼装) g.礼装.push(uid);
    else if (it.slot !== '礼装' && !g[it.slot]) g[it.slot] = uid;
    else g.bag.push(uid);
    applyGear(f);
    api.emit(s, EQ_TALK.takeComp, {}, { Am: f.master.name, C: f.companion.data.name, item: it.name }, 'decision-done', `${itemLabel(f.items[uid].id)}を受け取った（${equippedIds(f).includes(uid) ? '装備した' : '道具袋へ'}）`, { factions: [f.id] });
  } }, '仕事を休む');

registerDecision({ key: '道具を使う', cat: '装備', desc: '道具袋の消耗品を使う（魔力の補充・傷の手当て・発煙弾など。時間を使わない）',
  cond: (s, f) => (!f.masterAlive ? { ok: false, hidden: true } : useOptions(f).length ? { ok: true } : { ok: false, reason: '使える道具がない' }),
  choose: (s, f) => useOptions(f),
  run: (s, f, api, uid) => {
    const it = itemOf(f, uid); if (!it) return; const u = it.fx.use || {};
    const got = [];
    if (u.mana) { f.mana = Math.min(f.manaMax, f.mana + u.mana); got.push(`魔力+${u.mana}`); }
    if (u.svMana) { f.svMana = Math.min(f.svManaMax, f.svMana + u.svMana); got.push(`英霊の蓄え+${u.svMana}`); }
    if (u.heal) { f.mHp = Math.min(f.mMaxHp, f.mHp + u.heal); got.push(`生命+${u.heal}`); }
    if (u.svHeal && f.alive) { f.sHp = Math.min(f.sMaxHp, f.sHp + u.svHeal); got.push(`霊基+${u.svHeal}`); }
    if (u.smoke) { f.smokeReady = nextSlot(s) + PPD; got.push('次の戦い（1日以内）で退きやすい'); }
    f.gear.bag = f.gear.bag.filter((x) => x !== uid); delete f.items[uid];
    api.emit(s, EQ_TALK.use, {}, { Am: f.master.name, item: it.name }, 'decision-done', got.join('・'), { factions: [f.id] });
  } }, '仕事を休む');
const useOptions = (f) => (f.gear?.bag || []).filter((u) => itemOf(f, u)?.fx?.use).map((u) => ({ key: u, label: `${itemLabel(f.items[u].id)}を使う`, desc: itemOf(f, u).desc }));

registerDecision({ key: '礼装を作る', cat: '作成', desc: 'マスターが礼装や道具を作る（魔力を使う）。マスターの行動なので、別行動中なら英霊はその間も動ける',
  cond: (s, f) => {
    if (!f.masterAlive || !canMasterCraft(f)) return { ok: false, hidden: true };
    return recipesFor(f, 'master').some((r) => f.mana >= r.mana) ? { ok: true } : { ok: false, reason: '魔力が足りない' };
  },
  choose: (s, f) => recipesFor(f, 'master').filter((r) => f.mana >= r.mana).map((r) => ({ key: r.id, label: `${itemLabel(r.id)}（${r.note}）`, desc: `魔力${r.mana}：${ITEMS[r.id].desc}` })),
  run: (s, f, api, id) => craft(s, f, id, 'master', api) }, '罠を仕掛ける');
registerDecision({ key: '英霊に道具を作らせる', cat: '作成', desc: 'キャスター（道具作成）の英霊が礼装を作る。英霊の行動なので次の時間帯は英霊が拠点を動かないが、マスターは他の決断ができる。別行動中に頼むと効率がいい',
  cond: (s, f) => {
    if (!f.alive || !f.masterAlive || !isCasterLike(f)) return { ok: false, hidden: true };
    if (servantBusy(s, f)) return { ok: false, reason: '英霊は手が離せない' };
    return recipesFor(f, 'servant').some((r) => f.mana >= r.mana) ? { ok: true } : { ok: false, reason: '魔力が足りない' };
  },
  choose: (s, f) => recipesFor(f, 'servant').filter((r) => f.mana >= r.mana).map((r) => ({ key: r.id, label: `${itemLabel(r.id)}（${r.note}）`, desc: `魔力${r.mana}：${ITEMS[r.id].desc}` })),
  run: (s, f, api, id) => { f.svBusySlot = nextSlot(s); craft(s, f, id, 'servant', api); } }, '罠を仕掛ける');
registerDecision({ key: '武器を鍛えてもらう', cat: '作成', desc: '鍛冶・武具作りの心得がある英霊に、マスターの武具を作ってもらう。英霊の行動（次の時間帯は英霊が拠点を動かない）',
  cond: (s, f) => {
    if (!f.alive || !f.masterAlive || !isSmith(f)) return { ok: false, hidden: true };
    if (servantBusy(s, f)) return { ok: false, reason: '英霊は手が離せない' };
    return recipesFor(f, 'smith').some((r) => f.mana >= r.mana) ? { ok: true } : { ok: false, reason: '魔力が足りない' };
  },
  choose: (s, f) => recipesFor(f, 'smith').filter((r) => f.mana >= r.mana).map((r) => ({ key: r.id, label: `${itemLabel(r.id)}（${r.note}）`, desc: `魔力${r.mana}：${ITEMS[r.id].desc}` })),
  run: (s, f, api, id) => { f.svBusySlot = nextSlot(s); craft(s, f, id, 'smith', api); } }, '罠を仕掛ける');
registerDecision({ key: '調達する', cat: '作成', desc: '伝手や財力を使って、武器・防具・道具を手に入れる（1日1回。財産や伝手が多いほど良い品が出やすい）',
  cond: (s, f) => {
    if (!f.masterAlive) return { ok: false, hidden: true };
    const money = f.master.sheet?.params?.金 ?? (['名門の当主', '土地の管理者', '傭兵'].includes(f.master.role) ? 4 : 3);
    if (money < 2.5 && !(f.master.sheet?.extraRoles || []).some((r) => ['商人', 'アウトロー', '軍人'].includes(r))) return { ok: false, hidden: true };
    if ((f.procuredDay || 0) === s.turn) return { ok: false, reason: '今日はもう手を回した' };
    return { ok: true };
  },
  run: (s, f, api) => {
    f.procuredDay = s.turn;
    const money = f.master.sheet?.params?.金 ?? 3;
    const pool = PROCURE.filter((id) => Object.keys(RARITY).indexOf(ITEMS[id].rarity) <= (money >= 4.5 ? 2 : money >= 3.5 ? 1 : 0) + 0);
    const id = s.rng.weighted(pool, (x) => RARITY[ITEMS[x].rarity].weight);
    giveItem(s, f, id);
    api.emit(s, EQ_TALK.procure, {}, { Am: f.master.name, item: itemLabel(id) }, 'decision-done', `調達：${itemLabel(id)}（財産${money >= 4.5 ? 'A' : money >= 3.5 ? 'B' : 'C'}）`, { factions: [f.id] });
  } }, '罠を仕掛ける');

// 時間を使う決断に加える（作る・調達はマスターの手が塞がる）
for (const k of ['礼装を作る', '調達する']) TIME_DECISIONS.add(k);
void HOOKS;
