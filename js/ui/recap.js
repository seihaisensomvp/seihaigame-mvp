// =============================================================
// recap.js — 「前回までのあらすじ」と、終わりの振り返り「あなたの聖杯戦争」
//   どちらも state.chapters（章の終わりに残したまとめ）とログから作る。状態は書き換えない。
// =============================================================
import { namesNow, esc } from './views.js';

const $ = (id) => document.getElementById(id);
const SLOT = ['朝', '昼', '夕', '夜'];
const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
const S = (f) => `{{S:${f.id}}}`;

function show(eyebrow, title, html, btn = '続ける') {
  $('recapEyebrow').textContent = eyebrow; $('recapTitle').textContent = title;
  $('recapBody').innerHTML = html; $('btnRecapClose').textContent = btn;
  $('recapModal').hidden = false; $('btnRecapClose').focus();
}

/** ロードした時：前回までのあらすじ */
export function showSynopsis(state) {
  const me = meOf(state); if (!me) return;
  const ch = (state.chapters || []).slice(-3);
  const n = state.factions.filter((f) => f.alive && !f.hidden).length;
  const area = state.map.byId[me.location]?.name || '';
  const parts = ch.map((c) => `<section class="rc-ch"><h3>第${c.day}章「${esc(c.title)}」</h3><ul>${c.points.map((p) => `<li>${namesNow(state, p, c.who)}</li>`).join('')}</ul></section>`).join('');
  const now = state.over ? '聖杯戦争は、すでに終わっている。'
    : `第${state.turn}日・${SLOT[state.slotIdx || 0]}。${esc(me.master.name)}は${esc(area)}にいる。${me.alive ? `傍らには${namesNow(state, S(me))}。` : '英霊は、もういない。'}残る英霊は${n}騎。`;
  const html = `${ch.length ? `${(state.chapters || []).length > 3 ? '<p class="rc-more">……</p>' : ''}${parts}` : '<p>聖杯戦争は、まだ始まったばかりだ。</p>'}<p class="rc-now">${now}</p>`;
  show('前回までのあらすじ', `${esc(me.master.name)}の聖杯戦争`, html, '続きを始める');
}

/** 終わった時：あなたの聖杯戦争（振り返り） */
export function showEndRecap(state) {
  const me = meOf(state); if (!me) return;
  const win = state.winner === me.id;
  const M = esc(me.master.name); const SV = namesNow(state, S(me));
  const result = win ? `${M}と${SV}は、聖杯を手にした。`
    : me.masterAlive && me.alive ? `${M}と${SV}は、共に生きて聖杯戦争を終えた。`
    : me.masterAlive ? `${M}は、生きて聖杯戦争を終えた。${SV}は、もう傍らにいない。`
    : `${M}は、聖杯戦争の中で命を落とした。`;
  // 章ごとに、いちばん印象に残る出来事を1つ
  const pick = (pts) => pts.find((p) => /を失った/.test(p)) || pts.find((p) => /看破/.test(p)) || pts.find((p) => /脱落/.test(p)) || pts.find((p) => /令呪/.test(p)) || pts[0] || '';
  const revealed = Object.values(state.intel[me.id] || {}).filter((r) => r.revealed).length;
  const ch = state.chapters || [];
  // 絆の移り変わり（章ごと）
  const bonds = ch.map((c) => c.bond);
  const bondLine = bonds.length ? `${bonds[0]} → ${bonds[bonds.length - 1]}（最高 ${Math.max(...bonds)}）` : `${Math.round(me.bond)}`;
  // 心に残った言葉：最初の言葉・回想・最後の言葉
  const said = state.log.filter((e) => e.kind === 'speech' && e.factions?.includes(me.id) && String(e.text).startsWith(S(me)));
  const firstLine = state.log.find((e) => e.kind === 'firstline');
  const memory = said.filter((e) => /英霊の回想/.test(e.detail || '')).pop();
  const last = said[said.length - 1];
  const quotes = [firstLine, memory, last].filter((e, i, a) => e && a.indexOf(e) === i).map((e) => `<li>${namesNow(state, e.text, Object.fromEntries(Object.entries(e.svid || {}).map(([k, sv]) => [k, { sv, st: e.stg?.[k]?.[state.playerId] }])))}</li>`).join('');
  // 何もなかった章が続いたら1行にまとめる
  const rows = [];
  for (const c of ch) {
    const p = pick(c.points); const calm = /大きな出来事のない/.test(p);
    const prev = rows[rows.length - 1];
    if (calm && prev?.calm) { prev.to = c.day; continue; }
    rows.push({ from: c.day, to: c.day, title: c.title, p, calm, who: c.who });
  }
  const chapters = rows.map((r) => (r.calm && r.to > r.from
    ? `<li><b>第${r.from}〜${r.to}章</b>：静かな日々が続いた</li>`
    : `<li><b>第${r.from}章「${esc(r.title)}」</b>：${namesNow(state, r.p, r.who)}</li>`)).join('');
  const html = `
    <p class="rc-result ${win ? 'win' : ''}">${result}</p>
    <dl class="rc-stats"><dt>戦った日数</dt><dd>${state.turn}日（${ch.length}章）</dd><dt>看破した真名</dt><dd>${revealed}騎</dd><dt>撃破</dt><dd>${me.record?.kills || 0}騎</dd><dt>主従の絆</dt><dd>${bondLine}</dd><dt>令呪</dt><dd>残り${me.seals}画</dd></dl>
    ${quotes ? `<h3>心に残った言葉</h3><ul class="rc-quotes">${quotes}</ul>` : ''}
    ${memories(state)}
    ${chapters ? `<h3>章の記録</h3><ul class="rc-chapters">${chapters}</ul>` : ''}
    <p class="hint">図鑑・実績・スコアは「記録」タブで見られます。</p>`;
  show('聖杯戦争 終結', 'あなたの聖杯戦争', html, '閉じる');
}

/** 一緒に出かけた相手の思い出 */
function memories(state) {
  const rows = Object.entries(state.outingLog || {}).filter(([, h]) => h.length).sort((a, b) => b[1].length - a[1].length).slice(0, 4).map(([key, h]) => {
    const [kind, fid] = key.split(':'); const o = state.factions.find((f) => f.id === fid); if (!o) return '';
    const who = kind === 'M' ? esc(o.master.name) : namesNow(state, S(o));
    const places = [...new Set(h.map((x) => x.areaName))].slice(0, 3).join('・');
    const fav = state.likes?.[key]?.fav?.length ? `／好きなもの：${esc(state.likes[key].fav.join('・'))}` : '';
    return `<li>${who}と${h.length}回（${esc(places)}）${fav}</li>`;
  }).join('');
  return rows ? `<h3>思い出</h3><ul class="rc-chapters">${rows}</ul>` : '';
}

export function bindRecap() {
  $('btnRecapClose').addEventListener('click', () => { $('recapModal').hidden = true; });
}
