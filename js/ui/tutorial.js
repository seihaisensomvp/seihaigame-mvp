// =============================================================
// tutorial.js — 天の声のチュートリアル（初めて遊ぶ時だけ。docs/TUTORIAL_PLAN.md）
//   あいさつ → 3騎から1騎を選ぶ → 選んだ英霊の戦い方 → 遊び方を3つ → 難易度 → 始まる
//   選ばれなかった2騎は、その回の聖杯戦争に出ない（exclude で main.js に返す）
// =============================================================
import { STARTERS, TUTORIAL_TEXT as T } from '../data/tutorial.js';
import { safeLook } from '../core/dialogue.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (id) => document.getElementById(id);

/** カードの見た目の一文（真名を伏せて、最初の文だけ） */
function lookLine(sv) {
  const t = safeLook(sv).replace(/\s+/g, ' ');
  const first = (t.match(/^.+?[。！？]/) || [t])[0];
  return first.length > 70 ? `${first.slice(0, 68)}…` : first;
}

/** 最初の3騎のうち、いまのデータにいる英霊だけ（設定テキストを書き換えた時に備える） */
export function starterCards(servants) {
  return STARTERS.map((st) => ({ ...st, sv: servants.find((s) => s.id === st.id && s.status !== 'はぐれ') })).filter((x) => x.sv);
}

/**
 * チュートリアルを開く
 * opt: { servants, masterName, diffHtml（難易度のボタンのHTML）, onFinish({ servantId, exclude, difficulty }) }
 */
export function openTutorial(opt) {
  const box = $('tutorial');
  const cards = starterCards(opt.servants);
  let step = 'open'; let pick = null; let confirmId = null;
  const lines = (arr) => arr.map((t) => `<p>${esc(t.replace('{name}', opt.masterName || 'マスター'))}</p>`).join('');
  const voice = (inner) => `<div class="tu-voice"><b>天の声</b>${inner}</div>`;
  // とばすボタンの文：何がとばされるかを書く（2026-12-05 作者の決定：英霊の説明からとばすと、遊び方の基本3つもとばされる）
  const SKIP_LABEL = { open: '説明をとばす（英霊選びへ）', master: '説明をとばす（英霊選びへ）', lesson: '説明をとばす（遊び方の基本3つも、とばします）', basics: '遊び方の基本をとばす' };
  const next = (label = '次へ', skip = '') => `<div class="tu-nav">${skip ? `<button class="tu-skip" data-go="${skip}">${SKIP_LABEL[step] || '説明をとばす'}</button>` : ''}<button class="primary" data-act="next">${label}</button></div>`;
  const finish = (difficulty) => {
    box.hidden = true; box.innerHTML = '';
    const chosen = pick || cards[0]?.id || null;
    opt.onFinish({ servantId: chosen, exclude: cards.map((c) => c.id).filter((id) => id !== chosen), difficulty });
  };
  const render = () => {
    let html = '';
    if (step === 'open') html = voice(lines(T.open)) + next('次へ', 'choose');
    else if (step === 'master') html = voice(lines(T.master)) + next('次へ', 'choose');
    else if (step === 'choose') {
      const c = cards.find((x) => x.id === confirmId);
      html = voice(lines(T.choose))
        + `<div class="tu-cards">${cards.map((x) => `<button class="tu-card${x.id === confirmId ? ' on' : ''}" data-sv="${esc(x.id)}">
            <span class="tu-class">${esc(x.sv.class)}</span>
            <span class="tu-alias">〈${esc(x.sv.deduction?.alias || x.sv.deduction?.epithet || '真名不明の英霊')}〉</span>
            <span class="tu-look">${esc(lookLine(x.sv))}</span>
            <span class="tu-tag">${esc(x.tagline)}</span>
          </button>`).join('')}</div>`
        + (c ? `<div class="tu-confirm"><p>${esc(T.confirm.replace('{alias}', c.sv.deduction?.alias || c.sv.class))}</p><div class="tu-nav"><button data-act="rechoose">選び直す</button><button class="primary" data-act="contract">契約する</button></div></div>` : '');
    } else if (step === 'lesson') {
      const c = cards.find((x) => x.id === pick);
      html = voice(`<p class="tu-head">${esc(c?.sv.class || '')}〈${esc(c?.sv.deduction?.alias || '')}〉</p>${lines(c?.lesson || [])}`) + next('次へ', 'difficulty');
    } else if (step === 'basics') html = voice(lines(T.basics)) + next('次へ', 'difficulty');
    else if (step === 'difficulty') html = voice(`<p>${esc(T.difficulty)}</p>`) + `<div class="dec-options tu-diff">${opt.diffHtml}</div>`;
    else if (step === 'go') html = voice(`<p class="tu-go">${esc(T.go)}</p>`) + next('はじめる');
    box.innerHTML = `<div class="tu-inner">${html}</div>`;
    box.scrollTop = 0;
    box.querySelector('.tu-card.on, .tu-confirm .primary, .tu-nav .primary, .tu-card')?.focus();
  };
  const ORDER = ['open', 'master', 'choose', 'lesson', 'basics', 'difficulty', 'go'];
  let diff = null;
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) { step = ORDER.includes(b.dataset.go) ? b.dataset.go : 'basics'; render(); return; }
    if (b.dataset.sv) { confirmId = b.dataset.sv; render(); return; }
    if (b.dataset.diff) { diff = b.dataset.diff; step = 'go'; render(); return; }
    const act = b.dataset.act;
    if (act === 'rechoose') { confirmId = null; render(); return; }
    if (act === 'contract') { pick = confirmId; step = 'lesson'; render(); return; }
    if (act === 'next') {
      if (step === 'go') { finish(diff); return; }
      step = ORDER[ORDER.indexOf(step) + 1]; render();
    }
  };
  // 3騎がそろわない時（設定テキストを書き換えた時など）は、選ぶ画面をとばす
  if (cards.length < 2) { pick = cards[0]?.id || null; ORDER.splice(ORDER.indexOf('choose'), 2); }
  box.hidden = false;
  render();
}

/**
 * キャラメイクから始めた初めての人に、遊び方の基本だけを伝える（2026-12-05 感想「最初の一日で、何をすればいいか分からなかった」）
 *   タイトルの「主人公を作る」から始めると、天の声のチュートリアル（3騎を選ぶ）を通らないため、遊び方の3つが出なかった。
 *   あいさつ → 遊び方を3つ → （難易度がまだなら）難易度 → 始まる
 * opt: { diffHtml（難易度のボタンのHTML。空なら難易度は聞かない）, onFinish({ difficulty }) }
 */
export function openBasics(opt) {
  const box = $('tutorial');
  const lines = (arr) => arr.map((t) => `<p>${esc(t)}</p>`).join('');
  const voice = (inner) => `<div class="tu-voice"><b>天の声</b>${inner}</div>`;
  const nav = (label = '次へ') => `<div class="tu-nav"><button class="primary" data-act="next">${esc(label)}</button></div>`;
  const ORDER = ['open', 'basics', ...(opt.diffHtml ? ['difficulty'] : []), 'go'];
  let step = 'open'; let diff = null;
  const render = () => {
    let html = '';
    if (step === 'open') html = voice(lines(T.open)) + nav();
    else if (step === 'basics') html = voice(lines(T.basics)) + nav();
    else if (step === 'difficulty') html = voice(`<p>${esc(T.difficulty)}</p>`) + `<div class="dec-options tu-diff">${opt.diffHtml}</div>`;
    else html = voice(`<p class="tu-go">${esc(T.go)}</p>`) + nav('はじめる');
    box.innerHTML = `<div class="tu-inner">${html}</div>`;
    box.scrollTop = 0;
    box.querySelector('.tu-nav .primary')?.focus();
  };
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.diff) { diff = b.dataset.diff; step = 'go'; render(); return; }
    if (b.dataset.act !== 'next') return;
    if (step === 'go') { box.hidden = true; box.innerHTML = ''; opt.onFinish({ difficulty: diff }); return; }
    step = ORDER[ORDER.indexOf(step) + 1]; render();
  };
  box.hidden = false;
  render();
}
