// =============================================================
// feedback.js — 感想を送る（ベータ版のフィードバック。2026-12-02 作者の決定）
//   質問は6つ（全部任意）。遊んだ状況（版・シード・難易度・英霊・何日目まで・結果）は自動で入る。
//   コピーして、送り先（FEEDBACK_DEST）に貼ってもらう。送り先は versions.js の FEEDBACK_DEST。
// =============================================================
import { APP_VERSION } from './saveUi.js';
import { GAME_NAME, STAGE, FEEDBACK_DEST, POST_DEST } from '../data/versions.js';
export { FEEDBACK_DEST };
const $ = (id) => document.getElementById(id);
let H = null;
const Q = [['fbQ1s', 'fbQ1', '① 最初の一日で、何をすればいいか分かったか'], [null, 'fbQ2', '② 面白かった場面'], [null, 'fbQ3', '③ 分かりにくかった・イライラした所'], [null, 'fbQ4', '④ 強すぎ・弱すぎと感じた英霊や仕組み'], ['fbQ5s', 'fbQ5', '⑤ また遊びたいか'], ['fbQ6s', null, '⑥ 自分のサーヴァントを入れてみたいか']];
function text() {
  const s = H.getState(); const me = s?.factions.find((f) => f.id === s.playerId);
  const L = [`【感想】${GAME_NAME}（${STAGE}）`, `バージョン：${APP_VERSION}`, ''];
  for (const [sel, ta, label] of Q) {
    const a = [sel && $(sel).value, ta && $(ta).value.trim()].filter(Boolean).join(' ／ ');
    if (a) L.push(`${label}`, `  ${a.replace(/\n/g, '\n  ')}`);
  }
  if (L.length === 3) L.push('（まだ何も書いていません）');
  L.push('', '■ 遊んだ状況（自動）');
  if (s) {
    const result = s.over ? (s.winner === s.playerId ? '勝利' : me?.alive ? '敗北（英霊は生き残った）' : '敗北') : '途中';
    L.push(`シード：${s.seed} ／ 難易度：${s.config?.difficulty || '普通'} ／ 第${s.turn}日まで ／ 結果：${result}`);
    L.push(`主人公の英霊：${me?.servant?.class || '-'}（${me?.servant?.deduction?.alias || '-'}・${me?.servant?.id || '-'}） ／ 設定テキスト：${H.isSampleData() ? '標準のまま' : '変更あり'}`);
    if (H.startKind) L.push(`始め方：${H.startKind()}`);
  } else L.push('ゲーム未開始');
  return L.join('\n');
}
const refresh = () => { $('fbOut').textContent = text(); };
export function openFeedback() { $('saveModal').hidden = true; $('fbModal').hidden = false; $('fbMsg').textContent = ''; $('fbDest').textContent = FEEDBACK_DEST; refresh(); }
async function copy() {
  const t = text(); $('fbOut').textContent = t;
  try { await navigator.clipboard.writeText(t); $('fbMsg').textContent = `コピーしました。${FEEDBACK_DEST}に貼り付けてください。ありがとうございます！`; }
  catch {
    $('fbModal').querySelector('details').open = true;
    const r = document.createRange(); r.selectNodeContents($('fbOut')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    $('fbMsg').textContent = '自動でコピーできなかったので、文章を選択しました。長押し（または Ctrl+C）でコピーしてください。';
  }
}
export function bindFeedback(handlers) {
  H = handlers;
  for (const el of document.querySelectorAll('.fb-dest-text')) el.textContent = FEEDBACK_DEST; // 感想・不具合の送り先
  for (const el of document.querySelectorAll('.post-dest-text')) el.textContent = POST_DEST; // サーヴァントの投稿の送り先
  for (const id of ['btnFbOpen', 'btnFbAbout']) $(id)?.addEventListener('click', openFeedback);
  $('btnFbClose').addEventListener('click', () => { $('fbModal').hidden = true; });
  $('btnFbCopy').addEventListener('click', copy);
  for (const [sel, ta] of Q) { if (sel) $(sel).addEventListener('change', refresh); if (ta) $(ta).addEventListener('input', refresh); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('fbModal').hidden = true; });
}
