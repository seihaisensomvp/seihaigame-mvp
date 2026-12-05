// =============================================================
// records.js（画面）— 図鑑（英霊・装備）・エンディング集・実績・スコアとランキング、指南タブ
//   遊ぶたびに引き継ぐ記録は、このブラウザの中（localStorage）に保存する。
// =============================================================
import { ITEMS, RARITY } from '../data/equipment.js';
import { ENDINGS } from '../data/drama.js';
import { THEORY, analysis } from '../core/guide.js';
import { labelFor } from '../core/intel.js';
import { DEX_TAG_NOTES } from '../data/dexTags.js';
import { ARCANA, ROMAN } from '../data/arcana.js';
import { ACTIVITY } from '../data/rules.js';

const KEY = 'seihai-records-v1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (r) => { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* 保存できない環境 */ } };
export const dexLevel = (id) => rec().dex[id] || 0;
const rec = () => { const r = load(); r.dex ||= {}; r.items ||= []; r.endings ||= []; r.ach ||= {}; r.scores ||= []; r.arcana ||= []; return r; };

// ---------- 英霊図鑑の番号 ----------
const CLASS_NO = { セイバー: 1, ランサー: 2, アーチャー: 3, ライダー: 4, キャスター: 5, バーサーカー: 6, アサシン: 7 };
export function dexNumbers(servants) {
  const byClass = {};
  for (const s of [...servants].sort((a, b) => a.id.localeCompare(b.id))) (byClass[CLASS_NO[s.class] || 8] ||= []).push(s);
  const out = {};
  for (const [no, list] of Object.entries(byClass)) list.forEach((s, i) => { out[s.id] = `No.${no}${String(i + 1).padStart(3, '0')}`; });
  return out;
}

// ---------- 実績 ----------
export const ACHIEVEMENTS = [
  { id: 'first_reveal', name: '慧眼', desc: '初めて敵の真名を看破した', check: (s, me) => Object.values(s.intel[me.id] || {}).some((r) => r.revealed) },
  { id: 'all_reveal', name: '全てを見通す者', desc: 'ひとつの聖杯戦争で、すべての敵の真名を看破した', check: (s, me) => s.factions.filter((o) => o !== me && !o.hidden).every((o) => s.intel[me.id]?.[o.id]?.revealed) },
  { id: 'win', name: '聖杯の主', desc: '聖杯戦争に勝利した', check: (s, me) => s.over && s.winner === me.id },
  { id: 'hard_win', name: '苦難の果ての聖杯', desc: '難易度「難しい」で勝利した', check: (s, me) => s.over && s.winner === me.id && s.config?.difficulty === '難しい' },
  { id: 'survive', name: '生還者', desc: '聖杯戦争を生き延びた', check: (s, me) => s.over && me.masterAlive },
  { id: 'bond', name: '主従の絆', desc: '英霊との絆が「絆」の段階に達した', check: (s, me) => me.bond >= 70 },
  { id: 'duel', name: '人の身で', desc: 'マスター戦に勝った', check: (s) => !!s.achFlags?.duelWin },
  { id: 'np', name: '真名解放', desc: '主の命令で宝具を解き放った', check: (s) => s.log.some((l) => /主の命令による真名解放/.test(l.detail || '')) },
  { id: 'guess', name: '読み通り', desc: '真名の推測を的中させた', check: (s) => s.log.some((l) => /推測的中/.test(l.detail || '')) },
  { id: 'disciple', name: '師弟', desc: '英霊に弟子入りした', check: (s, me) => !!me.discipleOf },
  { id: 'lover', name: '想いを告げて', desc: '恋人ができた', check: (s) => !!s.lover },
  { id: 'craft', name: '工房の主', desc: '礼装や道具を作った', check: (s) => s.log.some((l) => /^作成：/.test(l.detail || '')) },
  { id: 'treasure', name: '秘宝', desc: '秘宝・伝説の装備を手に入れた', check: (s, me) => (me.itemsEver || []).some((id) => ['SSR', 'EX'].includes(ITEMS[id]?.rarity)) },
  { id: 'overseer', name: '聖域を侵す', desc: '監督役を手にかけた', check: (s) => !!s.overseer?.dead },
];
const DIFF_MUL = { 簡単: 0.8, 普通: 1, 難しい: 1.3 };

/** 毎回の描画で呼ぶ：図鑑・装備・エンディング・実績を記録し、終わっていればスコアを付ける */
export function updateRecords(state, servants) {
  const me = state.factions.find((f) => f.id === state.playerId); if (!me) return null;
  const r = rec(); let changed = false;
  // 英霊図鑑：自分の英霊は全部、他は看破の段階まで
  for (const f of state.factions) {
    if (!f.servant || f.servant.class === '未契約') continue;
    const lv = f === me ? (me.selfKnown === false ? 2 : 3) : (state.intel[me.id]?.[f.id]?.revealed ? 3 : state.intel[me.id]?.[f.id]?.stage ?? 0);
    if (lv > (r.dex[f.servant.id] || 0)) { r.dex[f.servant.id] = lv; changed = true; }
  }
  for (const id of me.itemsEver || []) if (!r.items.includes(id)) { r.items.push(id); changed = true; }
  for (const l of state.log) if (l.kind === 'ending') { const m = l.text.match(/【(?:エンディング：)?([^】]+)】/); if (m && !r.endings.includes(m[1])) { r.endings.push(m[1]); changed = true; } }
  // 大アルカナ図鑑：結末の後にカードが明かされたら、その周回のカードを埋める
  if (state.arcana?.revealed) for (const c of state.arcana.cards) if (!r.arcana.includes(c.id)) { r.arcana.push(c.id); changed = true; }
  const newAch = [];
  for (const a of ACHIEVEMENTS) if (!r.ach[a.id] && a.check(state, me)) { r.ach[a.id] = Date.now(); newAch.push(a); changed = true; }
  // スコア（終わった時に一度だけ）
  let result = null;
  if (state.over && state.endingDone && !state._scored) {
    state._scored = true;
    const revealed = Object.values(state.intel[me.id] || {}).filter((x) => x.revealed).length;
    const achThis = ACHIEVEMENTS.filter((a) => a.check(state, me)).length;
    const parts = [['勝利', state.winner === me.id ? 1000 : 0], ['生還', me.masterAlive ? 300 : 0], ['看破', revealed * 80], ['撃破', (me.record?.kills || 0) * 150], ['絆', Math.max(0, Math.round(me.bond)) * 3], ['実績', achThis * 50], ['早さ', state.winner === me.id ? Math.max(0, 20 - state.turn) * 20 : 0]];
    const mul = DIFF_MUL[state.config?.difficulty] || 1;
    const total = Math.round(parts.reduce((a, [, v]) => a + v, 0) * mul);
    result = { total, parts, mul, name: me.master.name, servant: me.servant.name, days: state.turn, diff: state.config?.difficulty || '普通', at: Date.now(), win: state.winner === me.id };
    r.scores.push(result); r.scores.sort((a, b) => b.total - a.total); r.scores = r.scores.slice(0, 10);
    changed = true;
  }
  if (changed) save(r);
  return { newAch, result, servants };
}

// ---------- 記録タブ ----------
let dexFilter = '';
/** 図鑑の絞り込み（図鑑タグ）。同じタグをもう一度押すと解除 */
export function setDexFilter(tag) { dexFilter = dexFilter === tag ? '' : tag; }

export function recordsHtml(servants) {
  const r = rec(); const nos = dexNumbers(servants);
  // 絞り込みに使えるのは看破済みの英霊のタグだけ（未看破のタグはネタバレになる）
  const known = servants.filter((s) => (r.dex[s.id] || 0) >= 3);
  const tagCount = {};
  for (const s of known) for (const t of new Set(s.dexTags || [])) tagCount[t] = (tagCount[t] || 0) + 1;
  if (dexFilter && !tagCount[dexFilter]) dexFilter = '';
  const filterBar = Object.keys(tagCount).length ? `<div class="dex-filter" role="group" aria-label="図鑑タグで絞り込み"><button data-dextag="" class="${dexFilter ? '' : 'on'}">すべて</button>${Object.entries(tagCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja')).map(([t, n]) => `<button data-dextag="${esc(t)}" class="${dexFilter === t ? 'on' : ''}"${DEX_TAG_NOTES[t] ? ` title="${esc(DEX_TAG_NOTES[t])}"` : ''}>${esc(t)}<small>${n}</small></button>`).join('')}</div>` : '';
  const filterNote = dexFilter && DEX_TAG_NOTES[dexFilter] ? `<p class="hint dex-note"><b>${esc(dexFilter)}</b>：${esc(DEX_TAG_NOTES[dexFilter])}</p>` : '';
  const shown = dexFilter ? servants.filter((s) => (r.dex[s.id] || 0) >= 3 && (s.dexTags || []).includes(dexFilter)) : servants;
  const dex = [...shown].sort((a, b) => nos[a.id].localeCompare(nos[b.id])).map((s) => {
    const lv = r.dex[s.id] || 0;
    const name = lv >= 3 ? s.name : lv >= 1 ? `「${s.deduction?.alias || '？'}」` : '？？？';
    const info = lv >= 3 ? `${s.origin || ''}／宝具『${s.noblePhantasms?.[0]?.name || '？'}』` : lv >= 2 ? `パラメータ：${['str', 'end', 'agi', 'mag', 'luk'].map((k, i) => `${'筋耐敏魔幸'[i]}${s.statRanks?.[k] && s.statRanks[k] !== '-' ? s.statRanks[k] : '?'}`).join(' ')}` : lv >= 1 ? '遭遇した' : '未発見';
    return `<div class="dex-row lv${lv}"${lv >= 1 ? ` data-sv="${esc(s.id)}" role="button" tabindex="0" title="ステータスを見る"` : ''}><span class="dex-no">${nos[s.id]}</span><span class="dex-cls">${esc(lv >= 1 ? s.class : '？')}</span><b>${esc(name)}</b><small>${esc(info)}${lv >= 3 && s.dexTags?.length ? `<span class="dex-tags">${s.dexTags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}</small></div>`;
  }).join('');
  const items = Object.entries(ITEMS).map(([id, it]) => { const got = r.items.includes(id); return `<div class="dex-row ${got ? 'lv3' : 'lv0'}"><span class="dex-no" style="color:${RARITY[it.rarity].color}">${RARITY[it.rarity].label}</span><span class="dex-cls">${esc(it.slot)}</span><b>${esc(got ? it.name : '？？？')}</b><small>${esc(got ? it.desc : '')}</small></div>`; }).join('');
  const ends = Object.values(ENDINGS).map((e) => `<div class="dex-row ${r.endings.includes(e.title) ? 'lv3' : 'lv0'}"><b>${esc(r.endings.includes(e.title) ? e.title : '？？？')}</b></div>`).join('');
  const arc = ARCANA.map((c) => { const got = r.arcana.includes(c.id); return `<div class="dex-row ${got ? 'lv3' : 'lv0'}"><span class="dex-no">${ROMAN[c.no]}</span><span class="dex-cls">${esc(got ? c.name : '？')}</span><b>${esc(got ? c.key : '？？？')}</b><small>${esc(got ? c.summary : '')}</small></div>`; }).join('');
  const ach = ACHIEVEMENTS.map((a) => `<div class="dex-row ${r.ach[a.id] ? 'lv3' : 'lv0'}"><span class="dex-no">${r.ach[a.id] ? '★' : '☆'}</span><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`).join('');
  const sc = r.scores.length ? r.scores.map((x, i) => `<div class="dex-row lv3"><span class="dex-no">${i + 1}位</span><b>${x.total}点</b><small>${esc(x.name)}×${esc(x.servant)}・${x.days}日・${esc(x.diff)}${x.win ? '・勝利' : ''}</small></div>`).join('') : '<p class="hint">まだ記録がありません。聖杯戦争を最後まで遊ぶとスコアが付きます。</p>';
  const cnt = (o) => Object.values(o).filter((v) => v >= 3).length;
  return `
    <div class="card"><h2>英霊図鑑 <small>${cnt(r.dex)}/${servants.length}</small></h2><p class="hint">番号の先頭はクラス（1セイバー・2ランサー・3アーチャー・4ライダー・5キャスター・6バーサーカー・7アサシン・8エクストラ）。遭遇・判明度・看破で少しずつ埋まります。<b>名前をタップするとステータス画面</b>が開きます。看破した英霊の図鑑タグで絞り込めます。</p>${filterBar}${filterNote}${dex}</div>
    <div class="card"><h2>装備図鑑 <small>${r.items.length}/${Object.keys(ITEMS).length}</small></h2>${items}</div>
    <div class="card"><h2>エンディング <small>${r.endings.filter((t) => Object.values(ENDINGS).some((e) => e.title === t)).length}/${Object.keys(ENDINGS).length}</small></h2>${ends}</div>
    <div class="card"><h2>大アルカナ <small>${r.arcana.length}/${ARCANA.length}</small></h2><p class="hint">聖杯戦争のたびに、22枚から3枚（「運命の輪」が出たら5枚）が選ばれ、その周回の運命になります。どのカードだったかは結末の後に明かされ、ここに埋まります。</p>${arc}</div>
    <div class="card"><h2>実績 <small>${Object.keys(r.ach).length}/${ACHIEVEMENTS.length}</small></h2>${ach}</div>
    <div class="card"><h2>スコア（このブラウザの上位10件）</h2>${sc}<p class="hint">スコア＝勝利1000＋生還300＋看破×80＋撃破×150＋絆×3＋実績×50＋早さ（勝利時、20日より早いほど）×難易度（簡単0.8・普通1・難しい1.3）</p></div>`;
}

// ---------- 指南タブ（初心者向けのまとめ） ----------
export function guideHtml(state, lastResult) {
  const A = analysis(state); if (!A) return '';
  const S = (f) => esc(labelFor(state, A.f.id, f));
  const p = (x) => `${Math.round(x * 100)}%`;
  const foes = A.foes.map((x) => `<tr><td>${S(x.f)}</td><td>${x.known ? 'わかる' : '不明'}</td><td>${p(x.win)}</td><td>${p(x.ambush)}</td><td>${x.pct}%</td></tr>`).join('');
  const recs = Object.entries(A.rec).map(([k, why]) => `<li><b>${esc(k)}</b>：${esc(why)}</li>`).join('') || '<li>今は特にない。方針を整えて「次へ」</li>';
  const res = lastResult ? `<div class="card"><h2>振り返り（前回のスコア）</h2><p><b>${lastResult.total}点</b>（${esc(lastResult.diff)}×${lastResult.mul}）</p><ul>${lastResult.parts.map(([k, v]) => `<li>${esc(k)}：${v}</li>`).join('')}</ul>${lastResult.win ? '' : '<p class="hint">勝てなかった時は：序盤は偵察と霊地確保で魔力を貯め、格上の敵（勝てる見込み5割未満）とは戦わずに退き、真名を看破してから挑むと勝率が上がります。</p>'}</div>` : '';
  return `
    <div class="card"><h2>いまの状況（数値で見る）</h2>
      <dl class="intel-rows"><dt>魔力の持ち</dt><dd>あと約${A.mana >= 9 ? '9日以上' : `${A.mana.toFixed(1)}日`}（英霊の蓄え：${esc(A.perf)}）</dd>${ACTIVITY.useFatigue ? `<dt>眠気</dt><dd>${Math.round(A.fatigue)}（60で寝不足・85で限界）</dd>` : ''}<dt>撤退の成功率</dt><dd>${p(A.retreat)}（敏捷が高いほど逃げやすい）</dd></dl>
      ${!A.f.alive ? '<p class="hint why">英霊がいないため、戦いの見込みは出せません（はぐれサーヴァントとの再契約を探しましょう）。</p>' : ''}
      <div class="table-wrap"><table class="guide-table"><thead><tr><th>敵</th><th>居場所</th><th>正面で勝つ見込み</th><th>奇襲の成功</th><th>判明度</th></tr></thead><tbody>${foes}</tbody></table></div>
      <p class="hint">見込みは目安です。勝つ見込みが5割を切る相手とは、看破や準備が整うまで戦わない方が安全です。</p></div>
    <div class="card"><h2>おすすめの決断</h2><ul>${recs}</ul></div>
    ${res}
    <div class="card"><h2>聖杯戦争の心得</h2><ul>${THEORY.map((t) => `<li>${esc(t.replace(/^【[^】]+】/, ''))}</li>`).join('')}</ul></div>`;
}
