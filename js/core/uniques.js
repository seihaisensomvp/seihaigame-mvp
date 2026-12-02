// =============================================================
// uniques.js — 英霊固有の仕組み（サーヴァントデータの「固有: ...」で有効になる）
//   ・英雄議事録：毎朝、英霊と周辺の「昨日までの客観的な情報」が載った朝刊が届く。
//       検閲（自陣営の記述を削る）／配布（民衆に・敵陣営に偽の記事を）ができる。
//   ・カメオ物販：魔力でカメオ／インタリオ（礼装）を作り出す。握手・サイン・撮影と一緒に「物販」して稼ぐ。
//   主人公の英霊が持っていれば決断として使える。AIの英霊は自動で使う。
// =============================================================
import { PPD } from '../data/rules.js';
import { registerDecision, TIME_DECISIONS } from './decisions.js';
import { frelAdd } from './bond.js';
import { track } from './drama.js';
import { giveItem } from './equipment.js';
import { labelFor } from './intel.js';
import { PROCURE, ITEMS } from '../data/equipment.js';
import { goodsBoost } from './live.js';

const S = (f) => `{{S:${f.id}}}`;
const has = (f, name) => !!f?.alive && (f.servant.uniques || []).some((u) => u.includes(name));
const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
const dist = (s, a, b) => { const q = [[a, 0]]; const seen = new Set([a]); while (q.length) { const [x, d] = q.shift(); if (x === b) return d; for (const n of s.map.byId[x].neighbors) if (!seen.has(n)) { seen.add(n); q.push([n, d + 1]); } } return 99; };
const damp = (s, tid, who, mul, slots) => { s.intelDamp ||= {}; const d = (s.intelDamp[tid] ||= { by: {} }); const v = { mul, until: s.phaseIndex + slots }; if (who === 'all') d.all = v; else d.by[who] = v; };

export const ACTA = {
  radius: 2, trackSlots: 2,            // 載るのは2区画以内の陣営。居場所は2時間帯のあいだ分かる
  censor: { mul: 0.5, slots: PPD },    // 検閲：1日、敵が自分の手がかりを得にくい
  plant: { mul: 0.25, slots: PPD * 2, cut: 0.15 }, // 偽の記事：その陣営は2日間ほとんど手がかりを得られず、追跡も切れる
  people: { frel: 3, money: 0 },       // 民衆に配る：全マスターとの友好度＋（ただし居場所が知れ渡る）
  aiCensor: 0.7,
};
// 金銭に恵まれた英霊（固有: パトロン／黄金律・皇帝特権などのスキル）
export const RICH = {
  skill: /黄金律|皇帝特権|財宝|富/, chance: 0.5,
  gift: [5000, 12000],            // 下賜：1ランクあたり
  snackFood: ['ジェラート', 'ホットドッグ', '高級チョコレート', 'たこ焼き', '屋台の焼き鳥', 'メロンパン', 'タピオカミルクティー'],
  talk: {
    下賜: ['「受け取れ。軍資金だ。……遠慮するな、私の後援者は気前がいい」', '「ほら、小遣いだ。主たる者、懐が寒くては格好がつかんだろう」'],
    買い物: ['「通りすがりに良いものを見つけてな。お前に買ってきた」', '「土産だ。役に立つかは知らんが、私の目に狂いはない」'],
    買い食い: ['「{food}とやら、なかなかの美味だった。……ん？ お前の分？ ない」', '「{food}を食べてきた。現代の食は侮れんな」'],
  },
};
export const isRich = (f) => !!f?.alive && ((f.servant.uniques || []).some((u) => /パトロン|財/.test(u)) || (f.servant.skills || []).some((k) => RICH.skill.test(k.name)));
const richRank = (f) => Math.max(3, ...(f.servant.skills || []).filter((k) => RICH.skill.test(k.name)).map((k) => k.value || 0), (f.servant.uniques || []).some((u) => /パトロン/.test(u)) ? 5 : 0);
/** 毎朝：金銭に恵まれた英霊が、主に下賜したり、買い物をしてきたり、勝手に買い食いしたり */
export function richMorning(state, api) {
  for (const f of state.factions) {
    if (!isRich(f) || !f.masterAlive || f.hidden || !state.rng.chance(RICH.chance)) continue;
    const r = richRank(f);
    const kind = state.rng.weighted([['下賜', 3], ['買い物', 2], ['買い食い', 2]], ([, w]) => w)[0];
    const own = f.servant.dialogueParts?.共通?.[kind];
    const line = (t, v = {}) => `${S(f)}：${String(t).replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m)}`;
    if (kind === '下賜') {
      const amt = state.rng.int(RICH.gift[0] / 1000, RICH.gift[1] / 1000) * 1000 * r;
      f.money = (f.money || 0) + amt;
      if (f.id === state.playerId) { api.log(state, 'narr', `${S(f)}が、${f.master.name}に分厚い封筒を差し出した。中には${amt.toLocaleString('ja-JP')}円。――英霊の財力からの「軍資金」らしい。`, `下賜：所持金+${amt.toLocaleString('ja-JP')}円（英霊の財力）`, { factions: [f.id] }); api.log(state, 'speech', line(own?.length ? state.rng.pick(own) : state.rng.pick(RICH.talk.下賜)), '', { factions: [f.id] }); }
    } else if (kind === '買い物') {
      const id = state.rng.pick(PROCURE.filter((x) => ITEMS[x]));
      giveItem(state, f, id);
      if (f.id === state.playerId) { api.log(state, 'narr', `${S(f)}が、どこからか${ITEMS[id].name}を買ってきた。持ち物に加わった。`, `英霊の買い物：${ITEMS[id].name}を手に入れた`, { factions: [f.id] }); api.log(state, 'speech', line(own?.length ? state.rng.pick(own) : state.rng.pick(RICH.talk.買い物)), '', { factions: [f.id] }); }
    } else {
      const food = state.rng.pick(RICH.snackFood);
      if (f.id === state.playerId) {
        api.log(state, 'narr', `${S(f)}が、${food}の包みを抱えて戻ってきた。勝手に買い食いしてきたらしい。`, `英霊の買い食い：${food}`, { factions: [f.id], flavor: true });
        api.log(state, 'speech', line(own?.length ? state.rng.pick(own) : state.rng.pick(RICH.talk.買い食い), { food }), '', { factions: [f.id], flavor: true });
        api.bondChange(state, f, 1, `${food}が美味かった`, api);
      }
      // 目立つ英霊は、買い食いで顔を見られることも
      if (state.rng.chance(0.15)) { const w = state.rng.pick(state.factions.filter((x) => x !== f && x.alive && !x.hidden)); if (w) track(state, w, f, 1); }
    }
  }
}

export const CAMEO = { mana: 12, sell: [8000, 22000], famous: 1.4, leak: 0.4 };

// =============================================================
// 毎朝：英雄議事録が届く
// =============================================================
export function morning(state, api) {
  for (const f of state.factions) {
    if (!has(f, '議事録') || f.hidden) continue;
    const near = state.factions.filter((o) => o !== f && o.alive && !o.hidden && dist(state, f.location, o.location) <= ACTA.radius);
    for (const o of near) track(state, f, o, ACTA.trackSlots);
    if (f.id !== state.playerId) { damp(state, f.id, 'all', ACTA.aiCensor, PPD); continue; } // AIは毎朝こっそり検閲する
    if (!f.masterAlive) continue;
    const no = (f.actaNo = (f.actaNo || 0) + 1);
    const lines = [];
    const ch = (state.chapters || []).slice(-1)[0];
    if (ch) for (const p of ch.points.slice(0, 3)) lines.push(`【昨日の出来事】${p}`);
    const sorted = [...near].sort((a, b) => dist(state, f.location, a.location) - dist(state, f.location, b.location));
    for (const o of sorted.slice(0, 4)) lines.push(`【周辺の動向】${S(o)}の陣営を${state.map.byId[o.location].name}で確認（${dist(state, f.location, o.location) === 0 ? '同じ場所' : `${dist(state, f.location, o.location)}区画先`}）`);
    if (sorted.length > 4) lines.push(`【周辺の動向】ほかに${sorted.length - 4}陣営の気配（居場所は分かる）`);
    if (!near.length) lines.push('【周辺の動向】2区画以内に、他の陣営の姿はない');
    const n = state.factions.filter((o) => o.alive && !o.hidden).length;
    lines.push(`【戦況】残る英霊は${n}騎。本紙の主役は、今日も輝いている（${S(f)}談）`);
    api.log(state, 'acta', `英雄議事録（アクタ・ディウルナ） 第${no}号`, '毎朝、英霊とその周辺の昨日までの客観的な情報が届く（2区画以内の陣営の居場所が2時間帯分かる）／ 決断「議事録を検閲・配布する」', { factions: [f.id], lines });
  }
}

// =============================================================
// 決断：議事録を検閲・配布する
// =============================================================
registerDecision({ key: '議事録を検閲・配布する', cat: '情報', desc: '英雄議事録（アクタ・ディウルナ）に手を入れる。自陣営の記述を検閲して手がかりを守る／複製を民衆に配って人気を得る／偽の記事を敵陣営に送りつけて追跡を断つ（1日1回・時間を使わない）',
  cond: (s, f) => {
    if (!f.masterAlive || !has(f, '議事録')) return { ok: false, hidden: true };
    return f.actaDay === s.turn ? { ok: false, reason: '今日の号には、もう手を入れた' } : { ok: true };
  },
  choose: (s, f) => [
    { key: 'censor', label: '検閲する（自陣営の記述を削る）', desc: `1日、敵がこちらの手がかりを得にくくなる（×${ACTA.censor.mul}）` },
    { key: 'people', label: '民衆に配る', desc: `全マスターとの友好度+${ACTA.people.frel}。ただし居場所が知れ渡る` },
    ...s.factions.filter((o) => o !== f && o.alive && !o.hidden && o.masterAlive).map((o) => ({ key: `plant:${o.id}`, label: `偽の記事を${o.master.name}の陣営に送りつける`, desc: `2日間、その陣営はこちらの手がかりをほとんど得られず、追跡も切れる（${labelFor(s, f.id, o)}）` })),
  ],
  run: (s, f, api, key) => {
    f.actaDay = s.turn;
    if (key === 'censor') {
      damp(s, f.id, 'all', ACTA.censor.mul, ACTA.censor.slots);
      api.log(s, 'decision-done', `${S(f)}は議事録を読み、戦略に関わる記述を黒く塗りつぶした。「スターにも、秘密のひとつやふたつは必要だろう？」`, `検閲：1日、敵の手がかり×${ACTA.censor.mul}`, { factions: [f.id] });
    } else if (key === 'people') {
      for (const o of s.factions) if (o !== f && o.masterAlive && !o.hidden) { frelAdd(s, f, o, ACTA.people.frel); track(s, o, f, 1); }
      api.log(s, 'decision-done', `議事録の複製が、街じゅうにばら撒かれた。一面を飾るのは、もちろん${S(f)}だ。――人々は噂し、陣営たちは目を光らせる。`, `配布（民衆）：全マスターとの友好度+${ACTA.people.frel}／居場所が1時間帯知られる`, { factions: [f.id] });
    } else if (String(key).startsWith('plant:')) {
      const o = s.factions.find((x) => x.id === key.slice(6)); if (!o) return;
      damp(s, f.id, o.id, ACTA.plant.mul, ACTA.plant.slots);
      if (s.track?.[o.id]) delete s.track[o.id][f.id];
      const r = s.intel[o.id]?.[f.id]; if (r && !r.revealed) r.points = Math.max(0, Math.round(r.points * (1 - ACTA.plant.cut) * 100) / 100);
      api.log(s, 'decision-done', `${o.master.name}の陣営の周辺に、偽の記事を載せた議事録が「出現」した。――彼らは今ごろ、見当違いの場所を探しているだろう。`, `偽の記事：${o.master.name}の陣営は2日間こちらの手がかり×${ACTA.plant.mul}・追跡が切れた・推理が少し後退`, { factions: [f.id] });
    }
  } });

// =============================================================
// 決断：カメオを作らせる／物販をする
// =============================================================
registerDecision({ key: 'カメオを作らせる', cat: '装備', desc: `英霊が魔力でカメオ／インタリオ（自分の肖像を刻んだ礼装）を作り出す。身に着けると低ランクの対魔力と幸運が宿る（魔力${CAMEO.mana}・1日1回）`,
  cond: (s, f) => {
    if (!f.masterAlive || !has(f, 'カメオ')) return { ok: false, hidden: true };
    if (f.cameoDay === s.turn) return { ok: false, reason: '今日はもう作った' };
    return f.mana >= CAMEO.mana ? { ok: true } : { ok: false, reason: '魔力が足りない' };
  },
  choose: () => [{ key: 'cameo', label: 'カメオ（浮き彫り）', desc: '対魔力・幸運（生存と撤退）' }, { key: 'intaglio', label: 'インタリオ（沈み彫りの印章）', desc: '対魔力・策謀' }],
  run: (s, f, api, key) => {
    f.cameoDay = s.turn; f.mana -= CAMEO.mana;
    giveItem(s, f, key);
    api.log(s, 'decision-done', `${S(f)}が掌に星光を集めると、小さな貴石が生まれた。刻まれているのは、もちろん本人の横顔だ。「持っておけ。……ステイタスだぞ？」`, `${key === 'cameo' ? 'カメオ' : 'インタリオ'}を手に入れた（礼装）／ 魔力−${CAMEO.mana}`, { factions: [f.id] });
  } });

TIME_DECISIONS.add('物販をする');
registerDecision({ key: '物販をする', cat: '生活', desc: '英霊がカメオ・握手・サイン・撮影を「物販」する。人の多い場所ほど売れ、所持金が増える。敵味方関係なく売るので、顔が知られ手がかりが漏れることも（時間を使う）',
  cond: (s, f) => {
    if (!f.masterAlive || !has(f, 'カメオ')) return { ok: false, hidden: true };
    return f.sellDay === s.turn ? { ok: false, reason: '今日はもう店じまいだ' } : { ok: true };
  },
  // ライブの後は、お金か魔力かを選べる（live.js）
  choose: (s, f) => { const g = goodsBoost(s, f); return [{ key: 'money', label: 'お金を集める', desc: g ? `ライブの後なので、よく売れる（売上×${g.money}）` : '所持金が増える' }, ...(g ? [{ key: 'mana', label: '魔力を集める', desc: `代金の代わりに、ファンの熱を魔力で受け取る（魔力+${g.mana}前後）` }] : [])]; },
  run: (s, f, api, key) => {
    f.sellDay = s.turn;
    const g = goodsBoost(s, f);
    if (g) { api.log(s, 'narr', g.text, `ライブの後の物販（話題度${Math.round(f.live.buzz)}）`, { factions: [f.id] }); if (g.line?.length) api.log(s, 'speech', `${S(f)}：${s.rng.pick(g.line)}`, '', { factions: [f.id] }); }
    if (g && key === 'mana') {
      const before = f.mana; f.mana = Math.min(f.manaMax, f.mana + g.mana);
      api.bondChange(s, f, 2, '物販を任せてもらえた', api);
      api.log(s, 'decision-done', g.manaText, `物販（魔力で受け取る）：魔力+${Math.round(f.mana - before)}`, { factions: [f.id] });
      return;
    }
    const area = s.map.byId[f.location];
    const crowd = area.tags.includes('市街地') || area.tags.includes('路地') ? CAMEO.famous : 1;
    const fame = { 極: 1.3, 高: 1.15, 中: 1, 低: 0.85 }[f.servant.fame] || 1;
    const amt = Math.round(s.rng.int(CAMEO.sell[0] / 1000, CAMEO.sell[1] / 1000) * 1000 * crowd * fame * (g?.money || 1) / 1000) * 1000;
    f.money = (f.money || 0) + amt;
    api.bondChange(s, f, 2, '物販を任せてもらえた', api);
    const lines = [`${area.name}の一角に、即席の売り場が立った。${S(f)}のカメオと握手とサインと撮影――行列は途切れない。`];
    // 敵味方関係なく売る：近くの陣営に顔が知られる
    const near = s.factions.find((o) => o !== f && o.alive && !o.hidden && o.masterAlive && dist(s, o.location, f.location) <= 1);
    const buyer = near && s.rng.chance(CAMEO.leak) ? near : null;
    if (buyer) {
      api.intelEvent(s, buyer, f, 'contact', { amount: 0.8, inPerson: true }); frelAdd(s, f, buyer, 3);
      lines.push(`列の中に、${buyer.master.name}の姿があった。「……サイン、いるか？」――敵でも客は客だ。`);
    }
    api.log(s, 'decision-done', lines.join(''), `物販：所持金+${amt.toLocaleString('ja-JP')}円${crowd > 1 ? '（人通りの多い場所）' : ''}${buyer ? `／ ${buyer.master.name}の陣営に顔が知られた` : ''}`, { factions: [f.id] });
  } });
