// =============================================================
// arcanaUi.js（画面）— ≡ メニューの「検証」の「大アルカナ」：強制指定と、選ばれたカードのデバッグ表示（実装計画 P3-1）
//   選ばれたカードはネタバレなので、「内部数値」がONで、さらに「他陣営も表示」か「ネタバレを表示」の時だけ見せる。
// =============================================================
import { ARCANA, ARCANA_BY_ID, ARCANA_RULES, ROMAN } from '../data/arcana.js';
import { targetLabel } from '../core/arcana.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const title = (c) => `${ROMAN[c.no]} ${c.name}`;

/** 強制指定の欄（指定なし＋22枚） */
export function arcanaForceHtml(force = []) {
  const opts = (v) => `<option value="">指定なし（乱数）</option>${ARCANA.map((c) => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(title(c))}</option>`).join('')}`;
  return Array.from({ length: ARCANA_RULES.forceSlots }, (_, i) => `<label class="hud-field">${i + 1}枚目 <select data-arcana-slot="${i}">${opts(force[i] || '')}</select></label>`).join('');
}

/** 選ばれたカードの一覧（デバッグ表示） */
export function arcanaDebugHtml(state, opt, reveal) {
  const A = state?.arcana; if (!A) return '';
  if (!opt.stats) return '<p class="hint">「内部数値」をONにすると、ここで選ばれたカードを確かめられます。</p>';
  const show = opt.spoiler || reveal;
  const btn = opt.spoiler ? '' : `<div class="pairing-btns"><button id="btnArcanaReveal">${show ? 'ネタバレを隠す' : `ネタバレを表示（今回のカード ${A.cards.length}枚）`}</button></div>`;
  if (!show) return `<p class="hint">今回のカードはネタバレのため隠しています。</p>${btn}`;
  const rows = A.cards.map((c) => {
    const d = ARCANA_BY_ID[c.id]; const t = targetLabel(state, c);
    return `<div class="dex-row lv3"><span class="dex-no">${esc(ROMAN[d.no])}</span><span class="dex-cls">${esc(d.name)}</span><b>${esc(d.key)}</b><small>${esc(d.summary)}${t ? `<br>対象：${esc(t)}` : ''}${c.forced ? '<br>（強制指定）' : ''}${d.impl === 'flag' ? '<br>効果：まだ入っていない（今は記録だけ）' : ''}</small></div>`;
  }).join('');
  const notes = (A.notes || []).map((n) => `<p class="hint">※${esc(n)}</p>`).join('');
  return `<h3>今回のカード${A.wheel ? '（運命の輪で2枚増えた）' : ''}</h3>${rows}${notes}${btn}`;
}

/** ≡ メニューの「検証」の欄をつなぐ。getForce/setForce で指定を読み書きし、restart で作り直す */
export function bindArcana({ $, getForce, setForce, restart, rerender, toggleReveal }) {
  $('arcanaForce').innerHTML = arcanaForceHtml(getForce());
  const read = () => [...$('arcanaForce').querySelectorAll('select[data-arcana-slot]')].map((x) => x.value).filter(Boolean);
  $('btnArcanaApply').addEventListener('click', () => { setForce(read()); restart(); });
  $('btnArcanaClear').addEventListener('click', () => { setForce([]); $('arcanaForce').innerHTML = arcanaForceHtml([]); restart(); });
  $('arcanaDebug').addEventListener('click', (e) => { if (e.target.closest('#btnArcanaReveal')) { toggleReveal(); rerender(); } });
}
