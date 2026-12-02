// =============================================================
// changelog.js — バージョン情報と更新履歴の表示（「このゲームについて」タブ・タイトル画面）
//   ベータ版（BETA_FROM 以降）の版は1つずつ、MVP段階（それより前）の版はまとめて折り畳む
// =============================================================
import { VERSIONS, CURRENT, versionLabel, GAME_NAME, GAME_SUB, STAGE, BETA_FROM } from '../data/versions.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 版の番号を比べる（'0.40.0' と '0.34.0' → 正なら a が新しい） */
export const cmpVer = (a, b) => {
  const x = a.split('.').map(Number); const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};
export const isMvp = (v) => cmpVer(v.ver, BETA_FROM) < 0;

const verHtml = (v, open) => `<details class="cl-ver"${open ? ' open' : ''}>
      <summary><span class="cl-num">Ver.${esc(v.ver)}</span><span class="cl-title">${esc(v.title)}</span><span class="cl-date">${esc(v.date)}</span></summary>
      <ul>${v.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </details>`;

export function changelogHtml() {
  const beta = VERSIONS.filter((v) => !isMvp(v));
  const mvp = VERSIONS.filter(isMvp);
  let html = beta.map((v, i) => verHtml(v, i === 0)).join('');
  if (mvp.length) {
    const last = mvp[0]; const first = mvp[mvp.length - 1];
    html += `<details class="cl-ver cl-mvp">
      <summary><span class="cl-num">試作段階</span><span class="cl-title">Ver.${esc(first.ver)}〜${esc(last.ver)}（${mvp.length}版・省略）</span><span class="cl-date">${esc(first.date)}〜${esc(last.date)}</span></summary>
      <p class="hint">ベータ版より前の、試作の段階の更新です。見出しを押すと開きます。</p>
      ${mvp.map((v) => verHtml(v, false)).join('')}
    </details>`;
  }
  return html;
}

export function renderChangelog() {
  const box = document.getElementById('changelog');
  if (box) box.innerHTML = changelogHtml();
  const about = document.getElementById('aboutVer');
  if (about) about.textContent = `バージョン：${versionLabel()} ／ ${STAGE}`;
  const title = document.getElementById('titleVer');
  if (title) title.textContent = `Ver.${CURRENT.ver}『${CURRENT.title}』`;
  // ゲームの名前：versions.js の GAME_NAME・GAME_SUB だけで変えられるように、画面の文字をここで入れる
  document.title = `${GAME_NAME} ${STAGE}`;
  for (const el of document.querySelectorAll('[data-game-name]')) el.textContent = GAME_NAME;
  for (const el of document.querySelectorAll('[data-game-sub]')) el.textContent = GAME_SUB;
}
