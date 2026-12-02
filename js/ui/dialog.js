// =============================================================
// dialog.js — 画面の中に出す確認・お知らせ・テキスト表示
//   ブラウザ標準の confirm()/alert()/prompt() は、公開ページ（埋め込みの枠）では
//   出ずに「キャンセル」扱いになることがあるため、使わない。
// =============================================================
let box = null;
function ensure() {
  if (box) return box;
  box = document.createElement('div');
  box.className = 'modal ask-modal'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.innerHTML = '<div class="modal-box"><p class="ask-msg"></p><textarea class="ask-text" readonly hidden></textarea><div class="pairing-btns"><button class="primary ask-ok">OK</button><button class="ask-cancel">やめる</button></div></div>';
  document.body.appendChild(box);
  return box;
}
/** はい／いいえを聞く。Promise<boolean> */
export function askConfirm(message, { ok = 'はい', cancel = 'やめる', text = null } = {}) {
  const b = ensure();
  b.querySelector('.ask-msg').textContent = message;
  const ta = b.querySelector('.ask-text'); ta.hidden = text == null; ta.value = text ?? '';
  const okB = b.querySelector('.ask-ok'); const caB = b.querySelector('.ask-cancel');
  okB.textContent = ok; caB.textContent = cancel; caB.hidden = cancel == null;
  b.hidden = false;
  if (text != null) setTimeout(() => { ta.focus(); ta.select(); }, 30); else okB.focus();
  return new Promise((resolve) => {
    const done = (v) => { b.hidden = true; okB.onclick = null; caB.onclick = null; resolve(v); };
    okB.onclick = () => done(true); caB.onclick = () => done(false);
  });
}
/** お知らせ（OKだけ） */
export const notify = (message) => askConfirm(message, { ok: 'OK', cancel: null });
/** テキストを見せて、コピーしてもらう */
export const showText = (message, text) => askConfirm(message, { ok: '閉じる', cancel: null, text });
