// =============================================================
// saveUi.js — セーブ／ロード画面と、不具合の報告
//   main.js から「いまの状態を渡す」「ロードした状態を受け取る」関数をもらって動く。
// =============================================================
import { listSlots, saveTo, loadFrom, deleteSlot, reproCode, J } from './journal.js';
import { askConfirm, notify } from './dialog.js';

import { versionLabel, GAME_NAME, STAGE, FEEDBACK_DEST } from '../data/versions.js';
export const APP_VERSION = `${versionLabel()} ${STAGE}`;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SLOT_LABEL = { auto: 'オートセーブ', prev: 'ひとつ前の続き', 1: 'スロット1', 2: 'スロット2', 3: 'スロット3' };

// 画面で起きたエラーを覚えておく（報告に添える）
const errors = [];
const keepErr = (msg) => { errors.push(`${new Date().toLocaleTimeString('ja-JP')} ${String(msg).slice(0, 300)}`); if (errors.length > 10) errors.shift(); };
window.addEventListener('error', (e) => keepErr(`${e.message} @${(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => keepErr(`Promise: ${e.reason?.message || e.reason}`));

let H = null; // main.js からもらう関数 { getState, getUi, onLoad, isSampleData, plainLog, where }

function when(t) {
  const d = new Date(t); const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function renderSlots() {
  const s = H.getState();
  $('saveSlots').innerHTML = listSlots().map(({ id, info }) => {
    const desc = info ? `${when(info.at)} ／ 第${info.day}日・${esc(info.slot)}${info.over ? '（終結）' : ''}<br>${esc(info.master)}＆${esc(info.servant)} ／ ${esc(info.difficulty)}` : '（空き）';
    if (id === 'prev' && !info) return '';
    const canSave = id !== 'auto' && id !== 'prev' && s;
    return `<div class="save-slot"><span class="sl-name">${SLOT_LABEL[id]}</span><span class="sl-info">${desc}</span><span class="sl-btns">${canSave ? `<button data-save="${id}">セーブ</button>` : ''}${info ? `<button data-load="${id}" class="primary">ロード</button>` : ''}${info && id !== 'auto' ? `<button data-del="${id}" aria-label="${SLOT_LABEL[id]}を消す">消す</button>` : ''}</span></div>`;
  }).join('');
}
const msg = (t) => { $('saveMsg').textContent = t; };

let saveWarned = false; // 保存できない知らせは、続けて何度も出さない
/** オートセーブ。保存できなければ false（quiet でなければ画面で知らせる） */
export function autoSave({ quiet = false } = {}) {
  const s = H?.getState(); if (!s) return true;
  const r = saveTo('auto', s, H.getUi());
  if (r.ok) { saveWarned = false; return true; }
  if (!quiet && !saveWarned) { saveWarned = true; notify(`オートセーブができませんでした（${r.reason}）。このまま遊べますが、ページを閉じると、ここまでの続きは残りません。`); }
  return false;
}

async function doSave(slot) {
  const has = listSlots().find((x) => x.id === slot)?.info;
  if (has && !(await askConfirm(`${SLOT_LABEL[slot]}に上書きしますか？`, { ok: '上書きする' }))) return;
  const r = saveTo(slot, H.getState(), H.getUi());
  msg(r.ok ? `${SLOT_LABEL[slot]}にセーブしました。` : `セーブできませんでした：${r.reason}`);
  renderSlots();
}
async function doLoad(slot) {
  if (H.getState() && !H.getState().over && !(await askConfirm('いまのゲームの続きは失われます（セーブしていない分）。ロードしますか？', { ok: 'ロードする' }))) return;
  msg('読み込み中…');
  setTimeout(() => {
    const r = loadFrom(slot);
    if (!r.ok) { msg(`ロードできませんでした：${r.reason}`); return; }
    H.onLoad(r);
    $('saveModal').hidden = true;
    if (r.mismatch) notify('ゲームの更新でルールが変わったため、セーブした時と少し違う展開になっている可能性があります。');
  }, 20);
}

/** タイトル画面の「つづきから」用（確認なしでロード）。成功したら true */
export function loadDirect(slot) {
  const r = loadFrom(slot);
  if (!r.ok) { notify(`続きを開けませんでした。${r.reason}。セーブした記録は消していません。`); return false; }
  H.onLoad(r);
  if (r.mismatch) notify('ゲームの更新でルールが変わったため、セーブした時と少し違う展開になっている可能性があります。');
  return true;
}
/** タイトルの「つづきから」に出す、保存の中身（第何日・時間帯・主人公） */
export const saveInfo = (slot) => listSlots().find((x) => x.id === slot)?.info || null;

// ---------- 不具合の報告 ----------
function reportText() {
  const s = H.getState(); const w = H.where();
  const me = s?.factions.find((f) => f.id === s.playerId);
  const L = [];
  L.push(`【不具合報告】${GAME_NAME}（${STAGE}）`);
  L.push(`バージョン：${APP_VERSION}`);
  L.push(`日時：${new Date().toLocaleString('ja-JP')}`);
  L.push('');
  L.push('■ 何が起きたか');
  L.push(($('bugText').value || '（未記入）').trim());
  L.push('');
  L.push('■ 状況');
  if (s) {
    L.push(`シード：${s.seed} ／ 難易度：${s.config?.difficulty || '普通'} ／ 第${s.turn}日・${['朝', '昼', '夕', '夜'][s.slotIdx || 0]}${s.over ? '（終結）' : ''}`);
    L.push(`主人公：${me?.master?.name || '-'}（${me?.servant?.class || '-'}）／ 方針：${w.policy} ／ 選択待ち：${s.pendingDecision ? s.pendingDecision.title : 'なし'}`);
  } else L.push('ゲーム未開始');
  L.push(`画面：${w.tab}タブ ／ ${innerWidth}×${innerHeight} ／ ${navigator.userAgent}`);
  if (H.startKind) L.push(`始め方：${H.startKind()}`);
  L.push(`設定テキスト：${H.isSampleData() ? '標準のまま' : '変更あり（自作データ・キャラメイクなど）'}`);
  L.push(`エラー：${errors.length ? '' : 'なし'}`);
  for (const e of errors) L.push(`  ${e}`);
  L.push('');
  L.push('■ 直前のログ（20件）');
  for (const t of H.plainLog(20)) L.push(`  ${t}`);
  if ($('bugRepro').checked && s && J.dataStr) {
    L.push('');
    L.push('■ 再現用の記録（開発者用・このまま貼り付けてください）');
    L.push(reproCode(H.isSampleData()));
  }
  return L.join('\n');
}
function refreshReport() { $('bugOut').textContent = reportText(); }
function openBug() { $('saveModal').hidden = true; $('bugModal').hidden = false; $('bugMsg').textContent = ''; refreshReport(); $('bugText').focus(); }
async function copyReport() {
  const t = reportText(); $('bugOut').textContent = t;
  try { await navigator.clipboard.writeText(t); $('bugMsg').textContent = `コピーしました。${FEEDBACK_DEST}に貼り付けてください。`; }
  catch {
    $('bugModal').querySelector('details').open = true;
    const r = document.createRange(); r.selectNodeContents($('bugOut')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    $('bugMsg').textContent = '自動でコピーできなかったので、文章を選択しました。長押し（または Ctrl+C）でコピーしてください。';
  }
}
function saveReport() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([reportText()], { type: 'text/plain;charset=utf-8' }));
  const d = new Date(); a.download = `bugreport_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.txt`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('bugMsg').textContent = `.txt を保存しました。${FEEDBACK_DEST}に貼り付けてください。`;
}

export function bindSaveUi(handlers) {
  H = handlers;
  $('btnSaveMenu').addEventListener('click', () => { msg(''); renderSlots(); $('saveModal').hidden = false; });
  $('btnSaveClose').addEventListener('click', () => { $('saveModal').hidden = true; });
  $('saveSlots').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.save) doSave(b.dataset.save);
    else if (b.dataset.load) doLoad(b.dataset.load);
    else if (b.dataset.del) { const id = b.dataset.del; askConfirm(`${SLOT_LABEL[id]}を消しますか？`, { ok: '消す' }).then((yes) => { if (yes) { deleteSlot(id); msg('消しました。'); renderSlots(); } }); }
  });
  $('btnBugOpen').addEventListener('click', openBug);
  $('btnBugAbout').addEventListener('click', openBug);
  $('btnBugClose').addEventListener('click', () => { $('bugModal').hidden = true; });
  $('btnBugCopy').addEventListener('click', copyReport);
  $('btnBugSave').addEventListener('click', saveReport);
  $('bugText').addEventListener('input', refreshReport);
  $('bugRepro').addEventListener('change', refreshReport);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('saveModal').hidden = true; $('bugModal').hidden = true; } });
}
