// still.js — 場所の絵：地図の帯の後ろに、今いる場所の絵を敷く（作者 12-22・docs/STILL_DESIGN.md）
//   本体からは独立：#bandHere の data-kind（場所の種類）と <html data-slot>（時間帯）を見るだけ。
//   index.html の「場所の絵」の2行を消せば、絵だけが無くなり、ゲームは今まで通りに動く。
import { stillName } from '../data/stills.js';

const KEY = 'seihai_still_off'; // この端末で「出さない」にした印
const card = document.getElementById('miniMapCard'), here = document.getElementById('bandHere'), log = document.getElementById('logView');
let off = false, want = null;
try { off = localStorage.getItem(KEY) === '1'; } catch { /* 保存が使えない時は、いつも出す */ }

/** 帯の高さが変わっても、読んでいた文章の終わりが隠れないようにする */
function tall(on) {
  const end = log && log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  card.classList.toggle('has-still', on);
  if (end) log.scrollTop = log.scrollHeight;
}
function show(url) {
  const old = [...card.querySelectorAll('.still')];
  if (url) { const d = document.createElement('div'); d.className = 'still'; d.setAttribute('aria-hidden', 'true'); d.style.backgroundImage = `url("${url}")`; card.prepend(d); }
  tall(!!url);
  old.forEach((o) => { if (!url) { o.remove(); return; } o.classList.add('out'); setTimeout(() => o.remove(), 900); });
}
function update() {
  const name = off ? null : stillName(here.dataset.kind, here.textContent.replace(/^◎\s*/, ''), document.documentElement.dataset.slot);
  const url = name && new URL(`../../img/stills/${name}`, import.meta.url).href;
  if (url === want) return;
  want = url;
  if (!url) { show(null); return; }
  const im = new Image(); // 読み込めてから出す。読み込めない時は、何も出さない
  im.onload = () => { if (want === url) show(url); };
  im.onerror = () => { if (want === url) show(null); };
  im.src = url;
}
/** 設定 ⚙ の「場所の絵」：この部品が自分で足す */
function addSwitch() {
  const at = document.querySelector('.text-size'); if (!at) return;
  const l = document.createElement('label'); l.className = 'ui-switch still-switch';
  l.innerHTML = '<span>場所の絵を出す</span><input type="checkbox" role="switch" id="stillOn"><span class="ui-knob" aria-hidden="true"></span>';
  const c = l.querySelector('input'); c.checked = !off;
  c.addEventListener('change', () => { off = !c.checked; try { localStorage.setItem(KEY, off ? '1' : '0'); } catch { /* なし */ } update(); });
  at.after(l);
}
if (card && here) {
  addSwitch();
  const ob = new MutationObserver(update);
  ob.observe(here, { attributes: true, attributeFilter: ['data-kind'], childList: true });
  ob.observe(document.documentElement, { attributes: true, attributeFilter: ['data-slot'] });
  update();
}
