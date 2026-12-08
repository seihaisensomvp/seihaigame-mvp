// =============================================================
// statusSheet.js — 英霊図鑑の「ステータス画面」（原作ゲーム風・鯖鱒wikiテンプレ基調）
//   図鑑の判明段階で見える範囲が変わる：1=遭遇（クラス・仮称・容姿）
//   2=判明（属性・パラメータ・クラススキル）／3=看破（真名・保有スキル・宝具・来歴…すべて）
// =============================================================
import { safeLook } from '../core/dialogue.js';
import { strategyOf } from '../core/strategy.js';
import { STRATEGY } from '../data/rules.js';
import { DEX_TAG_NOTES } from '../data/dexTags.js';
import { forteOf } from '../core/skills.js'; // 英霊の得意技能
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GLYPH = { セイバー: '剣', ランサー: '槍', アーチャー: '弓', ライダー: '騎', キャスター: '術', バーサーカー: '狂', アサシン: '殺', ルーラー: '裁', アヴェンジャー: '讐', シールダー: '盾' };
// クラスに付いてくるスキル（クラススキル欄に分ける）
const CLASS_SKILLS = new Set(['対魔力', '騎乗', '陣地作成', '道具作成', '気配遮断', '狂化', '単独行動', '神性', '女神の神核', '復讐者', '忘却補正', '自己回復（魔力）', '領域外の生命', '真名看破', '神明裁決', '自陣防御']);
// 説明が書かれていないクラススキルの定番の説明
const STOCK_DESC = {
  対魔力: '魔術に対する守り。ランクが高いほど、強い魔術でも傷を受けにくい。',
  騎乗: '乗り物を乗りこなす才能。ランクが高いほど、扱える乗り物の格が上がる。',
  陣地作成: '自らに有利な陣地を作り上げる技能。魔術師として工房を構える。',
  道具作成: '魔力を帯びた器具を作り出す技能。',
  気配遮断: '自身の気配を消す能力。完全に気配を断てば発見はほぼ不可能だが、攻撃に移ると精度が落ちる。',
  狂化: '理性と引き換えに能力を強化する。会話はままならない。',
  単独行動: 'マスターからの魔力供給が絶えても、しばらく現界していられる能力。',
  神性: '神霊の血を引いているかどうか。ランクが高いほど神霊の適性が高い。',
};
const PARAMS = [['str', '筋力'], ['end', '耐久'], ['agi', '敏捷'], ['mag', '魔力'], ['luk', '幸運'], ['np', '宝具']];
const LOCK = '<span class="ss-lock">？？？</span>';

let ctx = null; // { list:[{s, lv, no, master}], idx }

function bar(v, rank) {
  const ex = /EX/i.test(rank || '');
  const n = ex ? 5 : Math.max(0, Math.min(5, v || 0));
  const seg = [1, 2, 3, 4, 5].map((i) => `<i class="${n >= i ? 'on' : n >= i - 0.5 ? 'half' : ''}"></i>`).join('');
  return `<span class="ss-bar${ex ? ' ex' : ''}">${seg}</span>`;
}

function section(title, body, open = true) {
  return `<section class="ss-sec"><h3>【${esc(title)}】</h3>${open ? body : `<p class="ss-locked">${LOCK}<small>看破すると解放されます</small></p>`}</section>`;
}
/** 図鑑の文章：読みやすいように段落に分ける。「｜」はそのまま改行。長い段落は、文の切れ目で2〜3文ずつに分ける */
function paragraphs(t) {
  const out = [];
  for (const block of String(t).split(/｜|\n/)) {
    const sents = block.split(/(?<=[。！？])\s*/).map((x) => x.trim()).filter(Boolean);
    let cur = '';
    for (const x of sents) { if (cur && cur.length + x.length > 90) { out.push(cur); cur = ''; } cur += x; }
    if (cur) out.push(cur);
  }
  return out;
}
const para = (t) => (t ? `<p class="ss-text">${paragraphs(t).map((x) => esc(x)).join('<br><span class="ss-gap"></span>')}</p>` : '');

/** 特徴タグ（出典・所属・特性・願い・弱点）。看破で解放 */
function tagsHtml(s, lv) {
  const skillNames = new Set((s.skills || []).map((k) => k.name));
  const uniq = (a) => [...new Set((a || []).map((x) => String(x).trim()).filter(Boolean))];
  const groups = [
    ['分類', uniq(s.dexTags), 'g'],
    ['出典', uniq(s.originTags), 'o'],
    ['所属', uniq(s.affilTags), 'a'],
    ['特性', uniq(s.traits).filter((t) => !skillNames.has(t)), 't'],
    ['願い', uniq(s.wishTags), 'w'],
    ['弱点', uniq(s.deduction?.weakTags), 'x'],
  ].filter(([, list]) => list.length);
  if (!groups.length) return '';
  const body = groups.map(([label, list, c]) => `<div class="ss-tagrow"><span class="ss-tagk">${label}</span><span class="ss-tags">${list.map((t) => `<span class="ss-tag t-${c}"${DEX_TAG_NOTES[t] ? ` title="${esc(DEX_TAG_NOTES[t])}"` : ''}>${esc(t)}</span>`).join('')}</span></div>`).join('');
  const notes = uniq(s.dexTags).filter((t) => DEX_TAG_NOTES[t]).map((t) => `<li><b>${esc(t)}</b>：${esc(DEX_TAG_NOTES[t])}</li>`).join('');
  return section('特徴タグ', `${body}${notes ? `<ul class="ss-tagnotes">${notes}</ul>` : ''}<p class="ss-taghint">分類は図鑑のための目安です。出典・所属などのタグは、相性・因縁・推理・会話の判定に使われます</p>`, lv >= 3);
}

function strategyHtml(s) {
  const st = strategyOf(s);
  if (!st.types.length) return '<p class="ss-none">―</p>';
  return st.types.map((t) => `<p class="ss-text"><b>${esc(t)}型</b>：${esc(STRATEGY.types[t].note)}<br><small>向いている方針：${esc(STRATEGY.types[t].policies.join('・'))}</small></p>`).join('') + (st.inferred ? '<p class="ss-text"><small>（データに書かれていないので、クラスとスキルから推し量ったもの）</small></p>' : '');
}
export function sheetHtml(s, lv, { no = '', preview = false } = {}) {
  const L = s.lore || {};
  const rank = (k) => s.statRanks?.[k] && s.statRanks[k] !== '-' ? s.statRanks[k] : '―';
  const row = (k, v) => `<div class="ss-row"><span class="ss-k">${esc(k)}</span><span class="ss-v">${v}</span></div>`;
  const skills = s.skills || [];
  const cls = skills.filter((k) => CLASS_SKILLS.has(k.name) || /^(対魔力|騎乗|陣地作成|道具作成|気配遮断|狂化)/.test(k.name));
  const own = skills.filter((k) => !cls.includes(k));
  const skillBox = (list) => list.length ? list.map((k) => `<div class="ss-skill"><b>◆${esc(k.name)}</b><span class="ss-rank">${esc(k.rank || '―')}</span>${para(k.desc || L.スキル?.[k.name] || STOCK_DESC[k.name])}</div>`).join('') : '<p class="ss-none">―</p>';
  const nps = (s.noblePhantasms || []).map((n) => {
    const spec = String(n.desc || '').match(/（レンジ([^・）]+)・最大捕捉([^）]+)）\s*$/);
    const desc = spec ? n.desc.replace(spec[0], '') : n.desc;
    return `<div class="ss-np"><div class="ss-np-name">『${esc(n.name)}』</div>
      <div class="ss-np-spec"><span>ランク：<b>${esc(n.rank || '―')}</b></span><span>種別：<b>${esc(n.type ? `${n.type}宝具` : '－')}</b></span>${spec ? `<span>レンジ：<b>${esc(spec[1])}</b></span><span>最大捕捉：<b>${esc(spec[2])}</b></span>` : ''}</div>${para(desc)}</div>`;
  }).join('') || '<p class="ss-none">―</p>';
  const personality = L.性格 || (s.tone?.styleTags?.length ? `${s.tone.styleTags.join('・')}。` : '');
  const speech = L.しゃべり方 || (s.tone ? `語尾は「${[...new Set(s.tone.endings || [])].join('」「')}」。` : '');
  const params = PARAMS.map(([k, label]) => `<div class="ss-param"><span class="ss-pk">${label}</span>${lv >= 2 ? bar(s.stats?.[k], rank(k)) + `<span class="ss-pr">${esc(rank(k))}</span>` : `${bar(0)}<span class="ss-pr">？</span>`}</div>`).join('');
  const lvText = ['未発見', '遭遇', '判明', '看破'][lv] || '';
  return `
  <div class="ss-head">
    <div class="ss-title"><span class="ss-eyebrow">英霊図鑑${no ? ` ／ ${esc(no)}` : ''}</span><span class="ss-lv lv${lv}">${preview ? 'プレビュー' : lvText}</span></div>
    <div class="ss-classline"><span class="ss-classen">クラス</span><span class="ss-class">${esc(s.class)}</span></div>
  </div>
  <div class="ss-top">
    <div class="ss-portrait"><span>${esc(GLYPH[s.class] || (s.class || '？')[0])}</span><small>${esc(lv >= 1 ? s.deduction?.alias || '' : '')}</small></div>
    <div class="ss-rows">
      ${row('真名', lv >= 3 ? `<b class="ss-name">${esc(s.name)}</b>` : LOCK)}
      ${row('性別', esc(s.gender || '―'))}
      ${row('属性', lv >= 2 ? esc(s.alignment || '―') : LOCK)}
      ${row('出典', lv >= 3 ? esc(s.origin || '―') : LOCK)}
    </div>
  </div>
  ${s.appearance ? `<p class="ss-look">${esc(lv >= 3 ? s.appearance : safeLook(s))}</p>` : ''}
  <div class="ss-params">${params}</div>
  ${section('クラススキル', skillBox(cls), lv >= 2)}
  ${section('保有スキル', skillBox(own), lv >= 3)}
  ${section('宝具', nps, lv >= 3)}
  ${L.Weapon ? section('Weapon', para(lv >= 3 ? L.Weapon : safeLook(s, L.Weapon)), lv >= 2) : ''}
  ${section('来歴', para(L.来歴 || s.memo) || '<p class="ss-none">―</p>', lv >= 3)}
  ${L.容姿 ? section('容姿', para(lv >= 3 ? L.容姿 : safeLook(s, L.容姿)), lv >= 1) : ''}
  ${L.能力 ? section('能力', para(L.能力), lv >= 3) : ''}
  ${section('性格', para(personality) || '<p class="ss-none">―</p>', lv >= 3)}
  ${section('戦略タイプ（向いている戦い方）', strategyHtml(s), lv >= 2)}
  ${forteOf(s).length ? section('得意技能', `<p class="ss-text">${esc(forteOf(s).join('・'))}<br><small>マスターの技能を手伝える。師弟になると手伝いが大きく、修行で教わることもある</small></p>`, lv >= 1) : ''}
  ${L.行動方針 ? section('行動方針', para(L.行動方針), lv >= 3) : ''}
  ${section('聖杯への願い', para(s.wish) || '<p class="ss-none">―</p>', lv >= 3)}
  ${section('一人称/二人称', `<p class="ss-text">一人称：${esc(s.tone?.firstPerson || '―')}　二人称：${esc(s.tone?.secondPerson || '―')}</p>`, lv >= 1)}
  ${section('しゃべり方の特徴', para(lv >= 3 ? speech : safeLook(s, speech)) || '<p class="ss-none">―</p>', lv >= 2)}
  ${(s.favorites?.length || s.hates?.length) ? section('好きなもの／嫌いなもの', `<p class="ss-text">好き：${esc((s.favorites || []).join('、') || '―')}<br>嫌い：${esc((s.hates || []).join('、') || '―')}</p>`, lv >= 3) : ''}
  ${L.コンセプト ? section('コンセプト', para(L.コンセプト), lv >= 3) : ''}
  ${tagsHtml(s, lv)}
  ${s.author && (lv >= 3 || preview) ? `<p class="ss-credit">データ提供：${esc(s.author)} さん</p>` : ''}
  ${s.aiMade ? '<p class="ss-credit">AI作のサンプルデータ</p>' : ''}`;
}

function ensureModal() {
  let m = document.getElementById('sheetModal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'sheetModal'; m.className = 'ss-overlay'; m.hidden = true;
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'ステータス画面');
  m.innerHTML = `<div class="ss-box"><div class="ss-bar-top"><button class="ss-nav" data-ss="prev" aria-label="前の英霊">◀</button><span class="ss-menu">英霊ステータス</span><button class="ss-nav" data-ss="next" aria-label="次の英霊">▶</button><button class="ss-x" data-ss="close" aria-label="閉じる">✕</button></div><div class="ss-body" id="sheetBody"></div><div class="ss-foot"><button class="ss-back" data-ss="close">閉じる</button></div></div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => {
    const a = e.target.closest('[data-ss]')?.dataset.ss;
    if (e.target === m || a === 'close') close();
    else if (a === 'prev' || a === 'next') move(a === 'next' ? 1 : -1);
  });
  document.addEventListener('keydown', (e) => {
    if (m.hidden) return;
    if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1);
  });
  return m;
}
function draw() {
  const m = ensureModal(); const it = ctx.list[ctx.idx];
  document.getElementById('sheetBody').innerHTML = sheetHtml(it.s, it.lv, it);
  m.querySelectorAll('.ss-nav').forEach((b) => { b.hidden = ctx.list.length < 2; });
  m.querySelector('.ss-body').scrollTop = 0;
}
function move(d) { if (!ctx || ctx.list.length < 2) return; ctx.idx = (ctx.idx + d + ctx.list.length) % ctx.list.length; draw(); }
function close() { const m = document.getElementById('sheetModal'); if (m) m.hidden = true; ctx?.back?.focus?.(); ctx = null; }

/** list: [{ s, lv, no, master, preview }]。idx の英霊から表示（◀▶で切り替え） */
export function openSheet(list, idx = 0) {
  ctx = { list, idx, back: document.activeElement };
  const m = ensureModal(); m.hidden = false; draw();
  m.querySelector('.ss-back').focus();
}
