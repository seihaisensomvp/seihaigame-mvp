// =============================================================
// memo.js — 手帳（メモ・情報・ヒント・心得・指南）
//   戦況タブの「メモ」ボタンで、画面の上半分に開く（スマホのキーボードに隠れない）。
//   ・メモ：聖杯戦争ごと（シードごと）に、このブラウザの中に保存する
//   ・情報：これまでに流れた情報のログ（手がかり・判明・持ち物など）を、日付ごとに区切って
//   ・ヒント・心得：【聖杯戦争の心得】を先頭に、ヒントのログを日付ごとに
//   ・指南：今の状況の分析（もとの「指南」タブ）
// =============================================================
const KEY = 'seihai-memo-v1';
const $ = (id) => document.getElementById(id);
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const store = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* 保存できなくても書ける */ } };

/** 手帳の「情報」「ヒント」に入れるログの種類 */
export const INFO_KINDS = ['clue', 'pref', 'status', 'fuel', 'role', 'reveal'];
export const isInfoEntry = (e) => INFO_KINDS.includes(e.kind) || (e.kind === 'system' && /^看破ゲージ/.test(e.text || ''));
export const isHintEntry = (e) => e.kind === 'tutorial' || e.kind === 'unlock';
const isCreed = (e) => e.kind === 'tutorial' && /^【聖杯戦争の心得/.test(e.text || '');

/**
 * hooks：getSeed() いまのシード／getWhen() 「第2日・夜」／entries() 表示済みで見えるログ [{e}]／
 *        entryHtml(e) ログ1件のHTML／guideHtml() 指南のHTML
 */
export function bindMemo(hooks) {
  const panel = $('memoPanel'); const area = $('memoText'); const btn = $('btnMemo');
  let seed = null; let tab = 'memo';
  const mark = () => btn.classList.toggle('has-memo', !!area.value.trim());
  const byDay = (list) => {
    if (!list.length) return '<p class="hint">まだありません。</p>';
    let day = null; let html = '';
    for (const e of list) {
      if (e.turn !== day) { day = e.turn; html += `<div class="nb-day"><span>${day ? `第${day}日` : '開幕'}</span></div>`; }
      html += hooks.entryHtml(e);
    }
    return html;
  };
  const renderTab = () => {
    for (const b of panel.querySelectorAll('.nb-tab')) b.classList.toggle('is-active', b.dataset.nb === tab);
    for (const d of panel.querySelectorAll('.nb-body')) d.hidden = d.dataset.nbp !== tab;
    const ents = hooks.entries();
    if (tab === 'info') $('nbInfo').innerHTML = byDay(ents.filter(isInfoEntry));
    if (tab === 'hint') {
      const creed = ents.filter(isCreed);
      $('nbHint').innerHTML = (creed.length ? `<div class="nb-creed"><b>聖杯戦争の心得</b>${creed.map((e) => hooks.entryHtml(e)).join('')}</div>` : '') + byDay(ents.filter((e) => isHintEntry(e) && !isCreed(e)));
    }
    if (tab === 'guide') $('guideViewNb').innerHTML = hooks.guideHtml() || '<p class="hint">聖杯戦争が始まると、ここに今の状況の分析が出ます。</p>';
    const sc = panel.querySelector(`.nb-body[data-nbp="${tab}"]`);
    if (sc && (tab === 'info' || tab === 'hint')) sc.scrollTop = sc.scrollHeight; // トーク履歴のように、新しいものが下
    if (tab === 'memo') area.focus({ preventScroll: true });
  };
  const open = (on) => { panel.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) renderTab(); };
  /** 聖杯戦争が変わったら、その戦いのメモに切り替える */
  const sync = () => {
    const s = hooks.getSeed(); if (s === seed) return;
    seed = s; area.value = (seed && load()[seed]) || ''; mark();
  };
  let timer = null;
  area.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { const all = load(); if (area.value.trim()) all[seed] = area.value; else delete all[seed]; store(all); }, 300);
    mark();
  });
  btn.addEventListener('click', () => { sync(); open(panel.hidden); });
  $('btnMemoClose').addEventListener('click', () => open(false));
  panel.querySelectorAll('.nb-tab').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.nb; renderTab(); }));
  $('btnMemoStamp').addEventListener('click', () => {
    const stamp = `【${hooks.getWhen()}】`;
    const pos = area.selectionStart ?? area.value.length;
    const before = area.value.slice(0, pos); const head = before && !before.endsWith('\n') ? '\n' : '';
    area.value = `${before}${head}${stamp}${area.value.slice(pos)}`;
    const cur = (before + head + stamp).length; area.setSelectionRange(cur, cur); area.focus();
    area.dispatchEvent(new Event('input'));
  });
  return { sync, refresh: () => { if (!panel.hidden && tab !== 'memo') renderTab(); }, openTab: (t) => { tab = t; open(true); } };
}
