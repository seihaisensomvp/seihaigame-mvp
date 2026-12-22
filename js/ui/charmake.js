// =============================================================
// charmake.js（画面）— キャラメイクの専用画面。TRPGのキャラシートを埋めていく手触りで。
//   左（スマホでは上）に「いまの手順とダイス」、右（下）に「キャラシート」。
// =============================================================
import * as CM from '../core/charmake.js';
import { PARAMS, EXTRA_ROLES, FATES, PERKS } from '../data/masterSheet.js';
import { VOICE, VOICE_RESULT, MAGIC_TEXT as MT } from '../data/charmakeText.js';
import { BASES, BASE_NAMES, TRAITS } from '../data/magecraft.js';
import { SKILLS, SKILL_POINTS, SKILL_GROUPS } from '../data/skills.js';
import * as MY from '../core/mystic.js';
import * as SK from '../core/skills.js';
import { parseSettings } from '../core/parser.js';
import { ELEMENTS, MAGECRAFT_FX, ORIGINS, ABILITIES, term } from '../data/mystic.js';
import { RACES } from '../data/race.js';
import { SPEECH_TYPES, SPEECH_ORDER } from '../data/speech.js'; // 話し方の型（作者 OK 12-17）
import { ROLE_DETAIL, WEAPON_SETS } from '../data/roleDetail.js';
import { ITEMS } from '../data/equipment.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = CM.rankOf100;
/** 用語の「？」（説明は glossary.js。押すといつもの吹き出しが出る） */
const qm = (term) => `<button type="button" class="qm" data-term="${esc(term)}" aria-label="${esc(term)}とは">?</button>`;
let cs = null; let opts = null; let root = null;

/** キャラメイク画面を開く。opt = { servants: [{id,name,class}], onStart(text, servantId), onCopy(text) } */
export function openCharmake(opt) {
  opts = opt; cs = CM.newSheet(); root = document.getElementById('charmake'); lastStep = -1;
  root.hidden = false; document.body.classList.add('cm-open');
  render();
}
function close() { root.hidden = true; document.body.classList.remove('cm-open'); }

// ---------- ダイスの演出（数字がくるくる回ってから止まる） ----------
function dice(el, finalText, ms = 520) {
  if (!el) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { el.textContent = finalText; return; }
  el.classList.add('rolling');
  const t0 = Date.now();
  const id = setInterval(() => {
    el.textContent = String(1 + Math.floor(Math.random() * 100));
    if (Date.now() - t0 > ms) { clearInterval(id); el.textContent = finalText; el.classList.remove('rolling'); }
  }, 45);
}

// ---------- 手順ごとの表示 ----------
const done = () => {
  const D = cs.d;
  return [!!D.family && !!D.name, !!D.quality, Object.keys(D.params).length === 10, !!D.role, !!D.magicRolled, D.extraRoles.length >= 2, D.skills.length === 3, !!D.fate, Object.keys(D.big5).length === 5, true][cs.step];
};
const btn = (act, label, extra = '') => `<button class="cm-btn" data-act="${act}" ${extra}>${label}</button>`;
const diceBtn = (act, label, first) => (first ? btn(act, `🎲 ${label}`, 'data-primary') : btn(`re:${act}`, `🎲 振り直す（残り${cs.rerolls}）`, cs.rerolls <= 0 ? 'disabled' : ''));

/** 職業の補正の短い文（例：力+10・心+5） */
const bonusText = (b) => Object.entries(b || {}).map(([k, v]) => `${k}${v > 0 ? '+' : '−'}${Math.abs(v)}`).join('・') || '補正なし';
/** 追加ロールの段階：職業の補正で能力値がどう変わるか（例：力 C(58) ＋10 → B(68)） */
function roleBonusHtml() {
  const D = cs.d; const b = CM.roleBonus(D.extraRoles); const eff = CM.effParams(D);
  const rows = Object.entries(b).filter(([k, v]) => v && D.params[k] != null)
    .map(([k, v]) => `${k} ${R(D.params[k])}(${D.params[k]}) ${v > 0 ? '＋' : '−'}${Math.abs(v)} → <b>${R(eff[k])}(${eff[k]})</b>`);
  return rows.length ? `<p class="cm-note cm-rolebonus">職業の補正（伸びやすさには効かない。1つの能力値は+15まで）：<br>${rows.join('<br>')}</p>` : '';
}
/** 追加ロールの段階：詳細（所属・宗派・扱う品など） */
function roleDetailHtml() {
  const D = cs.d; CM.ensureRoleDetails(cs);
  const rows = (D.extraRoles || []).filter((r) => ROLE_DETAIL[r]).map((r) => {
    const cur = D.roleDetail[r]; const x = ROLE_DETAIL[r][cur];
    return `<label class="cm-field">${esc(r)}の詳細 <select class="cmRoleDetail" data-role="${esc(r)}">${Object.keys(ROLE_DETAIL[r]).map((k) => `<option ${k === cur ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label><p class="cm-note">${esc(x?.note || '')}${x?.fighter ? '（戦う人：仕上げで得物を選べる）' : ''}</p>`;
  });
  return rows.length ? `<div class="cm-mystic">${rows.join('')}</div>` : '';
}
/** 仕上げの段階：戦う人の得物 */
function weaponHtml() {
  const D = cs.d; CM.ensureRoleDetails(cs); const kind = CM.fighterKind(D); if (!kind) return '';
  const it = ITEMS[D.weapon];
  return `<label class="cm-field">得物 <select id="cmWeapon">${WEAPON_SETS[kind].map((id) => `<option value="${id}" ${id === D.weapon ? 'selected' : ''}>${esc(ITEMS[id].name)}</option>`).join('')}</select></label><p class="cm-note">${esc(kind)}の得物。${esc(it?.desc || '')}</p>`;
}
const fillT = (t, o) => Object.entries(o).reduce((x, [k, v]) => x.replaceAll(`{${k}}`, v), t);
/** 魔術の画面で決めたものから、効き目の表（名前のある組み合わせ・噛み合い）を集める */
const magicSrc = (D) => MY.sources({ magecraft: D.magecraft, magicBase: D.magicBase, element: D.element, elementDormant: D.elementDormant, traits: D.traits, crest: D.crest });
/** 魔術の段階：家系の魔術・基盤・専攻（系統）・魔術属性・特性・刻印・起源（MAGECRAFT_DRAFT 11-3） */
function magicHtml() {
  const D = cs.d; const magus = D.role !== '非魔術師'; const fm = D.familyMagic;
  const elOpts = [...CM.FIVE, ...(D.rolledElement && !CM.FIVE.includes(D.rolledElement) ? [D.rolledElement] : [])];
  const fx = MAGECRAFT_FX[D.magecraft]; const el = ELEMENTS[D.element];
  const src = magicSrc(D); const named = src.filter(([k, n]) => k === '魔術特性' && n.includes('（')).map(([, n]) => n.match(/（(.+)）/)[1]);
  const elNote = D.element === 'アベレージ・ワン' ? MT.averageOne : String(D.element || '').includes('・') ? MT.dual : el?.note || '';
  const firstEl = String(D.element || '').split('・')[0] === 'アベレージ・ワン' ? '五大元素' : String(D.element || '').split('・')[0];
  return `<div class="cm-mystic">
    <div class="cm-zone fixed"><p class="cm-zone-title">生まれで決まるもの</p>
    <dl class="cm-result"><dt>家系の魔術${qm('家系の魔術')}</dt><dd class="dv">${esc(fm ? fm.system : 'なし')}</dd><dd class="sub">${esc(fm ? fillT(MT.familyHas, { 家系: D.family, 基盤: fm.base, 系統: fm.system }) : MT.familyNone)}</dd></dl>
    ${magus ? `<dl class="cm-result"><dt>魔術基盤${qm('魔術基盤')}</dt><dd class="dv">${esc(D.magicBase)}</dd><dd class="sub">${esc(BASES[D.magicBase]?.note || '')}</dd></dl>` : ''}
    ${D.crest ? `<dl class="cm-result"><dt>${esc(term('魔術刻印'))}${qm('魔術刻印')}</dt><dd class="dv">${esc(D.crest)}</dd><dd class="sub">${esc(fillT(MT.crestHas, { 家名: CM.familyName(D) }))}</dd></dl>` : D.crestMissed ? `<p class="cm-note">${esc(MT.crestMissed)}</p>` : ''}
    </div>
    <div class="cm-zone"><p class="cm-zone-title">選び直せるもの</p>
    ${magus ? `<label class="cm-field">専攻（魔術系統）${qm('専攻（魔術系統）')} <select id="cmCraft">${(BASES[D.magicBase]?.systems || []).map((x) => `<option ${x === D.magecraft ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    ${fx ? `<p class="cm-note">${esc(fx.note)}</p>` : ''}${fm && fm.system !== D.magecraft ? `<p class="cm-note">${esc(fillT(MT.familyOther, { 系統: fm.system }))}</p>` : ''}` : ''}
    ${D.element ? `<label class="cm-field">魔術属性${qm('魔術属性')} <select id="cmElement">${elOpts.map((x) => `<option ${x === D.element ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>${D.elementDormant ? '<small>（眠っている）</small>' : ''}</label>
    <p class="cm-note">${esc(elNote)}${D.elementDormant ? '。魔術師ではないが、回路の質が高い「素質のある一般人」。この属性はまだ眠っている（ゲームでは効かない）' : ''}${['架空元素', '虚数', 'アベレージ・ワン'].includes(D.rolledElement) || String(D.rolledElement || '').includes('・') ? `。d100で${D.elementRoll}――稀な属性を引いた` : ''}</p>` : `<p class="cm-note">魔術属性${qm('魔術属性')}：なし（魔術とは縁のない身体）</p>`}
    ${(D.traits || []).map((t, i) => `<dl class="cm-result"><dt>魔術特性${i + 1}${i === 0 ? qm('魔術特性') : ''}</dt><dd class="dv">${esc(t)}${TRAITS[t]?.alias ? `（${esc(TRAITS[t].alias)}）` : ''}</dd><dd class="sub">${esc(TRAITS[t]?.note || '')}${qm(`特性・${t}`)} ${btn(`trait:${i}`, '🎲', D.traitRerolled ? 'disabled' : '')}</dd></dl>`).join('')}
    <p class="cm-note">${esc(magus ? (D.traits?.length && D.element ? fillT(MT.trait, { 属性: firstEl, 特性: D.traits[0] }) : '') : MT.traitDormant)}</p>
    ${magus ? named.map((n) => `<p class="cm-note">${esc(fillT(MT.named, { 名前: n }))}</p>`).join('') : ''}
    ${magus && src.some(([k]) => k === '噛み合い') ? `<p class="cm-note">${esc(MT.mesh)}</p>` : ''}
    <p class="cm-note">専攻・属性は選び直してもよい（属性は、稀な属性を引いた時だけそれも選べる）。特性は🎲で1つだけ振り直せる。</p>
    </div>
    <dl class="cm-result"><dt>${esc(term('起源'))}</dt><dd class="dv">？？？</dd><dd class="sub">魂の奥に眠っている。本人も知らない。――目覚めるのは、命が尽きかけた時かもしれない</dd></dl>
    ${D.sealed ? `<p class="cm-note cm-warn">⚠ ${esc(term('封印指定'))}：稀な力を持つがゆえに、${esc(term('協会'))}から封印指定を受けている。戦争の途中で${esc(term('執行者'))}に狙われる</p>` : ''}
  </div>`;
}
/** 特技の段階：技能のポイント（人生の前提：機会と余暇）。誰でも使える技能にだけ振れる */
function baseMaster() {
  try { const m = parseSettings(CM.toMasterText(cs), 'master').masters[0]; if (m) m.skillPts = {}; return m; } catch { return null; }
}
function pointsHtml() {
  const D = cs.d; if (!D.skills.length) return '';
  const P = CM.skillPoints(D); D.skillPts ||= {};
  const m = baseMaster(); if (!m) return '';
  const names = Object.keys(SKILLS).filter(SK.pointable);
  const lv = Object.fromEntries(names.map((n) => [n, SK.skillLv(m, n)]));
  // 合計や段階の上限を超えていたら、後ろから減らす
  for (const n of Object.keys(D.skillPts)) D.skillPts[n] = Math.max(0, Math.min(D.skillPts[n], 4 - (lv[n] ?? 4)));
  let used = Object.values(D.skillPts).reduce((a, b) => a + b, 0);
  for (const n of Object.keys(D.skillPts).reverse()) while (used > P.total && D.skillPts[n] > 0) { D.skillPts[n]--; used--; }
  const left = P.total - used;
  const formula = `${SKILL_POINTS.base}${P.parts.map((p) => `＋${p.key}1`).join('')}＝${P.total}`;
  return `<div class="cm-points">
    <p class="cm-flavor">${esc(fillT(MT.pointsHead, { 式: formula }))}（残り ${left}）</p>
    ${P.parts.length ? `<p class="cm-note">${P.parts.map((p) => `${esc(p.key)}「${esc(p.text)}」`).join('<br>')}</p>` : ''}
    ${SKILL_GROUPS.filter((g) => names.some((n) => SKILLS[n].g === g)).map((g) => `<div class="cm-ptgroup">${esc(g)}</div><div class="cm-ptlist">${names.filter((n) => SKILLS[n].g === g).map((n) => { const a = D.skillPts[n] || 0; return `<div class="cm-pt"><span>${esc(n)}${qm(n)} <small>${SK.dots4(Math.min(4, lv[n] + a))}${a ? ` ＋${a}` : ''}</small></span>${btn(`pt:${n}:-1`, '−', a > 0 ? '' : 'disabled')}${btn(`pt:${n}:1`, '＋', left > 0 && lv[n] + a < 4 ? '' : 'disabled')}</div>`; }).join('')}</div>`).join('')}
    <p class="cm-note">${esc(MT.pointsNote)}</p>
  </div>`;
}
/** スキルの段階：異能の詳細（超能力・任意の能力が出た時） */
function abilityHtml() {
  const D = cs.d; if (!D.ability) return '';
  const a = ABILITIES[D.ability];
  return `<div class="cm-mystic"><label class="cm-field">異能の詳細 <select id="cmAbility">${Object.keys(ABILITIES).map((x) => `<option ${x === D.ability ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    <p class="cm-note">${esc(a.note)}<br>代償：${esc(a.cost)}</p>${D.sealed && D.sealedByAbility ? `<p class="cm-note cm-warn">⚠ この異能のために、${esc(term('封印指定'))}を受けた（${esc(term('執行者'))}に狙われる）</p>` : ''}</div>`;
}

function stepBody() {
  const D = cs.d;
  switch (CM.STEPS[cs.step]) {
    case '生まれ': return `
      <div class="cm-autoall">${btn('auto', '🎲 全部おまかせで作る', 'data-primary')}<small class="cm-note">すべてダイスで決めて、仕上げの画面まで進めます。気に入るまで何度でも作り直せます。</small></div>
      <p class="cm-flavor">はじめに、あなたがどこで、どんな家に生まれたのかを決める。</p>
      <label class="cm-field">名前 <input id="cmName" value="${esc(D.name || '')}" placeholder="例：桐生 湊" autocomplete="off"> ${btn('name', '🎲 名前')}</label>
      <label class="cm-field">名前の付け方 <select id="cmNameStyle"><option value="日本" ${!['出身地', 'ハーフ'].includes(cs.nameStyle) ? 'selected' : ''}>日本人風</option><option value="出身地" ${cs.nameStyle === '出身地' ? 'selected' : ''}>出身地に合わせる</option><option value="ハーフ" ${cs.nameStyle === 'ハーフ' ? 'selected' : ''}>ハーフ</option></select></label>
      <p class="cm-note">名前は空欄なら、生まれを振った時に自動で決まります。「出身地に合わせる」なら、ロンドン生まれは英国風、上海生まれは中国風の名前になります。「ハーフ」なら、外国の名と日本の姓、または日本の名と外国の姓を組み合わせます。</p>
      <label class="cm-field">性別 <select id="cmGender"><option value="">おまかせ（ダイス）</option>${['男', '女', 'その他'].map((g) => `<option ${D.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label class="cm-field">種族 <select id="cmRace" ${D.quality ? 'disabled' : ''}>${Object.keys(RACES).map((k) => `<option ${(D.race || '人間') === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
      ${D.race && D.race !== '人間' ? `<p class="cm-note">${esc(RACES[D.race].note)}（魔術回路と能力のダイスに上乗せ・下乗せがある。魔術回路を振ったあとは変えられない）</p>` : ''}
      <div class="cm-rolls">${diceBtn('birth', '生まれを振る（家系1d6・年齢・出身地・属性）', !D.family)}</div>
      ${D.family ? `<dl class="cm-result"><dt>家系</dt><dd class="dv">${esc(D.family)}</dd><dt>年齢</dt><dd class="dv">${D.age}歳（${esc(D.ageGroup)}）</dd><dt>出身地</dt><dd class="dv">${esc(D.birthplace)}</dd><dt>属性</dt><dd class="dv">${esc(D.law)}・${esc(D.good)}</dd>${D.realAge ? `<dt>稼働</dt><dd class="dv">${D.realAge}年（見た目は${D.age}歳）</dd>` : ''}</dl><p class="cm-note">${esc(CM.FAMILIES.find((f) => f.key === D.family).note)}</p>` : ''}`;
    case '魔術回路': return `
      <p class="cm-flavor">あなたの身体に、どれほどの魔術回路が走っているか。家系が良いほど、ダイスに上乗せがある。</p>
      <div class="cm-rolls">${diceBtn('circ', '質と量を振る（1d100×2）', !D.quality)}</div>
      ${D.quality ? `<div class="cm-big"><div><small>質</small><b class="dv" data-final="${D.quality}">${D.quality}</b><em>${D.qRoll}</em></div><div><small>量</small><b class="dv">${D.quantity}</b><em>${D.nRoll}</em></div></div>` : ''}`;
    case '能力': return `
      <p class="cm-flavor">10の能力を振る。マスに触れると、その能力だけ振り直せる（振り直しを1回使う）。</p>
      <div class="cm-rolls">${Object.keys(D.params).length ? '' : btn('params', '🎲 能力を振る（1d100×10）', 'data-primary')}</div>
      <div class="cm-params">${Object.entries(PARAMS).map(([k, desc]) => { const v = D.params[k]; return `<button class="cm-param ${v ? '' : 'empty'}" data-k="${k}" data-act="${v ? `re:param:${k}` : ''}" ${!v || cs.rerolls <= 0 ? 'disabled' : ''} title="${esc(desc)}"><span>${k}</span><b class="dv">${v ? R(v) : '－'}</b><em>${v || ''}</em></button>`; }).join('')}</div>
      <p class="cm-note">力：体力 ／ 知：知識と閃き ／ 巧：器用さ ／ 魅：魅力 ／ 義：信義 ／ 家：家柄 ／ 金：財産 ／ 運：運 ／ 心：心の強さ ／ 魔：魔術の力</p>`;
    case '役割': return `
      <p class="cm-flavor">あなたは魔術の世界の、どこに立っているのか。魔術回路と家系がダイスに乗る。</p>
      <div class="cm-rolls">${diceBtn('role', '役割を振る（1d100：61〜魔術師／31〜魔術使い／〜30非魔術師）', !D.role)}</div>
      ${D.role ? `<div class="cm-big one"><div><small>${D.roleRoll}</small><b class="dv">${esc(D.role)}</b></div></div><p class="cm-note">${esc(VOICE_RESULT.role[D.role])}</p>` : ''}`;
    case '魔術': return `
      <p class="cm-flavor">家に伝わる魔術と、あなたが修めた魔術。属性と、その力の向き（特性）。家系と出身地がダイスに乗る。</p>
      <div class="cm-rolls">${diceBtn('magic', '魔術を振る（家系の魔術・基盤・専攻・属性・特性・刻印）', !D.magicRolled)}</div>
      ${D.magicRolled ? magicHtml() : ''}`;
    case '追加ロール': return `
      <p class="cm-flavor">表の顔、あるいは裏の顔。1つは自分で選び、もう1つはダイスに委ねる。</p>
      <label class="cm-field">選ぶ <select id="cmRole1"><option value="">――</option>${Object.entries(EXTRA_ROLES).map(([k, r]) => `<option value="${esc(k)}" ${D.chosenRole === k ? 'selected' : ''}>${esc(k)}（${esc(r.note)}／${esc(bonusText(r.bonus))}）</option>`).join('')}</select></label>
      <div class="cm-rolls">${diceBtn('xrole', 'もう1つ振る（1d18）', !D.rolledRole)}</div>
      ${D.rolledRole ? `<dl class="cm-result"><dt>ダイス</dt><dd class="dv">${esc(D.rolledRole)}</dd><dd class="sub">${esc(EXTRA_ROLES[D.rolledRole].note)}（${esc(bonusText(EXTRA_ROLES[D.rolledRole].bonus))}）</dd></dl>` : ''}
      ${roleBonusHtml()}
      ${roleDetailHtml()}`;
    case '特技': return abilityHtml() + `
      <p class="cm-flavor">身につけた技を3つ。出た目のスキルは、◀▶で表の上下に1つずらしてもよい。同じ系統のスキルはパークにまとまる。</p>
      <div class="cm-rolls">${diceBtn('skills', 'スキルを振る（1d46×3）', !D.skills.length)}</div>
      <div class="cm-skills">${D.skills.map((s, i) => `<div class="cm-skill"><button class="cm-mini" data-act="shift:${i}:-1" ${s.shift <= -1 ? 'disabled' : ''} aria-label="上にずらす">◀</button><span><b>${esc(CM.skillName(s))}</b><small>→ パーク「${esc(CM.perkOfSkill(CM.skillName(s)))}」${R(s.rank)}${D.skills.some((t, j) => j !== i && CM.perkOfSkill(CM.skillName(t)) === CM.perkOfSkill(CM.skillName(s))) ? '<em class="cm-dup">（ほかのスキルと同じパーク。◀▶でずらすと別のパークになります）</em>' : ''}</small></span><button class="cm-mini" data-act="shift:${i}:1" ${s.shift >= 1 ? 'disabled' : ''} aria-label="下にずらす">▶</button></div>`).join('')}</div>${pointsHtml()}`;
    case '運命': return `
      <p class="cm-flavor">あなたの物語の、まだ書かれていない一行。</p>
      <div class="cm-rolls">${diceBtn('fate', '運命を振る（1d16＋追加ダイス）', !D.fate)}</div>
      ${D.fate ? `<div class="cm-big one"><div><small>運命</small><b class="dv">${esc(D.fate)}</b><em>${esc((D.fateDetail || []).join('・'))}</em></div></div><p class="cm-note">${esc(FATES[D.fate].note)}</p>` : ''}`;
    case '内面': return `
      <p class="cm-flavor">心のかたち。類型、求めるもの、苦手なもの――そして、本人も知らない心の癖。</p>
      <div class="cm-rolls">${diceBtn('inner', '内面を振る', !Object.keys(D.big5).length)}</div>
      ${Object.keys(D.big5).length ? `<dl class="cm-result">
        <dt>心の癖</dt><dd class="dv"><i>（隠し能力）</i></dd>
        <dt>類型</dt><dd class="dv">${esc(D.archetypes.join('・'))} ${btn('one:archetype', '🎲', cs.rerolls <= 0 ? 'disabled' : '')}</dd>
        <dt>求めるもの</dt><dd class="dv">${esc(D.desires.join('・'))} ${btn('one:desire', '🎲', cs.rerolls <= 0 ? 'disabled' : '')}</dd>
        <dt>苦手なもの</dt><dd class="dv">${esc(D.fears.join('・'))} ${btn('one:fear', '🎲', cs.rerolls <= 0 ? 'disabled' : '')}</dd></dl>
        <p class="cm-note">心の癖は隠し能力（マスクデータ）。ゲームの中で、性格・考え方・流儀に表れる。🎲で一項目だけ振り直せる。</p>` : ''}`;
    case '仕上げ': {
      const rescue = !CM.hasA(cs) && !D.rescued;
      const auto = '<small class="cm-auto">天が見繕った下書きです。消して自由に書き換えられます。</small>';
      const sv = opts.servants;
      return `
      ${rescue ? `<div class="cm-rescue"><b>救済</b>：どこにもAが出なかった。1つだけAにできる。<select id="cmRescue"><option value="">――</option><option value="質">魔術回路・質</option><option value="量">魔術回路・量</option>${Object.keys(PARAMS).map((k) => `<option value="${k}">能力・${k}</option>`).join('')}${D.skills.map((s, i) => `<option value="skill:${i}">スキル・${esc(CM.skillName(s))}</option>`).join('')}</select> ${btn('rescue', 'Aにする')}</div>` : ''}
      ${weaponHtml()}
      <label class="cm-field">一人称 <select id="cmFirst">${(CM.FIRST_PERSON[D.gender] || CM.FIRST_PERSON.その他).map((x) => `<option ${D.firstPerson === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="cm-field">話し方 <select id="cmSpeech"><option value="">おまかせ（キャラシートから決める）</option>${SPEECH_ORDER.map((x) => `<option value="${x}" ${D.speech === x ? 'selected' : ''}>${x}　${esc(SPEECH_TYPES[x].sample)}</option>`).join('')}</select></label>
      <label class="cm-field col">容姿 ${auto}<textarea id="cmLook" rows="2">${esc(D.appearance || '')}</textarea></label>
      <label class="cm-field col">願い ${auto}<input id="cmWish" value="${esc(D.wish || '')}"></label>
      <label class="cm-field col">来歴 ${auto}<textarea id="cmMemo" rows="3">${esc(D.memo || '')}</textarea></label>
      <label class="cm-field">英霊 <select id="cmServant"><option value="">縁に任せる（ランダム）</option>${sv.map((x) => `<option value="${esc(x.id)}" ${D.servantId === x.id ? 'selected' : ''}>${esc(x.class)}：${esc(x.alias || '真名不明の英霊')}</option>`).join('')}</select></label>
      <label class="cm-field">召喚 <select id="cmSummon">${['', '触媒召喚', '縁召喚', '偶発召喚'].map((x) => `<option value="${x}" ${D.summon === x ? 'selected' : ''}>${x || '自動'}</option>`).join('')}</select></label>
      ${cs.auto ? `<div class="cm-autoall">${btn('auto', '🎲 全部おまかせで作り直す')}<small class="cm-note">何度でも作り直せます（振り直しの回数は減りません）。名前の付け方・性別・種族の指定はそのまま使います。</small></div>` : ''}
      <div class="cm-final">${btn('copy', 'テキストをコピー')}${btn('start', 'この主人公で始める', 'data-primary')}</div>
      <p class="cm-note">英霊は仮称で選ぶ（真名は、召喚してからのお楽しみ）。「この主人公で始める」と、選んだ英霊の元のマスターと入れ替わって参加する。テキストは設定テキストの[マスター]としても使える。</p>`;
    }
    default: return '';
  }
}

/** 天の声：その段階の説明と、出た結果への一言 */
function voiceHtml() {
  const D = cs.d; const st = CM.STEPS[cs.step]; const V = VOICE_RESULT; const extra = [];
  if (st === '生まれ' && D.family) extra.push(V.family[D.family]);
  if (st === '魔術回路' && D.quality) extra.push(`質は${D.quality}――${V.rank[D.quality]} 量は${D.quantity}――${V.rank[D.quantity]}`);
  if (st === '能力' && Object.keys(D.params).length) {
    const best = Object.entries(D.params).sort((a, b) => b[1] - a[1])[0]; const worst = Object.entries(D.params).sort((a, b) => a[1] - b[1])[0];
    extra.push(`最も秀でたるは「${best[0]}」（${PARAMS[best[0]]}）。最も欠けたるは「${worst[0]}」（${PARAMS[worst[0]]}）。`);
  }
  if (st === '役割' && D.role) extra.push(V.role[D.role]);
  if (st === '魔術' && D.magicBase) extra.push(`${D.magicBase}――${BASES[D.magicBase].note}`);
  if (st === '魔術' && D.soulOrigin) extra.push(`魂の奥に、まだ名もない${term('起源')}が眠っている。それが何かは――天の声にも、今は言えぬ。`);
  if (st === '魔術' && D.sealed) extra.push(`稀なる力は、狩る者を呼ぶ。${term('封印指定')}の身であることを、忘れるな。`);
  if (st === '特技' && D.sealed && D.sealedByAbility) extra.push(`その異能は、${term('協会')}の目に留まった。――${term('封印指定')}。`);
  if (st === '特技' && D.ability) extra.push(`異能「${D.ability}」――${ABILITIES[D.ability].note}。だが、その力には代償がある。`);
  if (st === '追加ロール') for (const r of D.extraRoles) extra.push(`${r}――${EXTRA_ROLES[r].note}。`);
  if (st === '特技') for (const s of D.skills) { const p = CM.perkOfSkill(CM.skillName(s)); extra.push(`${CM.skillName(s)}は「${p}」の技。${PERKS[p].note}。`); }
  if (st === '運命' && D.fate) extra.push(`${D.fate}――${FATES[D.fate].note}。`);
  if (st === '内面' && Object.keys(D.big5).length) extra.push('心の癖は、まだ誰にも見えない。――戦いの中で、それは性格や流儀として表れるだろう。');
  return `<div class="cm-voice"><b>天の声</b><p>${esc(VOICE[st] || '')}</p>${extra.map((t) => `<p class="r">${esc(t)}</p>`).join('')}</div>`;
}

/** 右（下）のキャラシート */
function sheetHtml() {
  const D = cs.d; const v = (x) => (x ? esc(x) : '<i>――</i>');
  const perks = {};
  for (const s of D.skills) { const p = CM.perkOfSkill(CM.skillName(s)); perks[p] = Math.max(perks[p] ?? 0, s.rank); }
  return `<div class="cm-sheet">
    <div class="cm-sheet-title">キャラクターシート <small>No.${esc(cs.seed)}</small></div>
    <dl class="cm-grid">
      <dt>名前</dt><dd>${v(D.name)}</dd><dt>性別</dt><dd>${v(D.gender)}</dd>
      <dt>年齢</dt><dd>${D.age ? `${D.age}歳` : v()}</dd><dt>出身地</dt><dd>${v(D.birthplace)}</dd>
      <dt>家系</dt><dd>${v(D.family)}${D.race && D.race !== '人間' ? `（${esc(D.race)}）` : ''}</dd><dt>属性</dt><dd>${D.law ? `${esc(D.law)}・${esc(D.good)}` : v()}</dd>
      <dt>魔術回路</dt><dd>${D.quality ? `質${D.quality} 量${D.quantity}` : v()}</dd><dt>役割</dt><dd>${D.role ? `${esc(D.role)}${D.magicRolled ? `（${esc(D.magecraft)}）` : ''}` : v()}</dd>
      ${D.magicRolled ? `${D.magicBase ? `<dt>魔術基盤</dt><dd>${esc(D.magicBase)}</dd>` : ''}<dt>魔術属性</dt><dd>${esc(CM.elementLabel(D))}</dd><dt>魔術特性</dt><dd>${esc((D.traits || []).join('・'))}</dd>${D.crest ? `<dt>${esc(term('魔術刻印'))}</dt><dd>${esc(D.crest)}</dd>` : ''}<dt>${esc(term('起源'))}</dt><dd>？？？</dd>` : ''}${D.sealed ? `<dt>立場</dt><dd>${esc(term('封印指定'))}</dd>` : ''}${D.ability ? `<dt>異能</dt><dd>${esc(D.ability)}</dd>` : ''}
    </dl>
    <div class="cm-sheet-sub">【パラメーター】</div>
    <div class="cm-pgrid">${Object.keys(PARAMS).map((k) => `<span><small>${k}</small><b>${D.params[k] ? R(CM.effParams(D)[k]) : '－'}</b></span>`).join('')}</div>
    <div class="cm-sheet-sub">【特技 → パーク】</div>
    <p>${Object.keys(perks).length ? Object.entries(perks).map(([k, x]) => `${esc(k)}${R(x)}`).join('・') : '<i>――</i>'}</p>
    <div class="cm-sheet-sub">【立場と物語】</div>
    <p>追加ロール：${D.extraRoles.length ? esc(D.extraRoles.map((r) => (D.roleDetail?.[r] ? `${r}（${D.roleDetail[r]}）` : r)).join('・')) : '<i>――</i>'}${D.weapon ? `<br>得物：${esc(ITEMS[D.weapon]?.name || '')}` : ''}<br>運命：${D.fate ? `${esc(D.fate)}${D.fateDetail?.length ? `（${esc(D.fateDetail.join('・'))}）` : ''}` : '<i>――</i>'}</p>
    <div class="cm-sheet-sub">【内面】</div>
    <p>${Object.keys(D.big5).length ? `${esc(D.archetypes.join('・'))} ／ 求めるもの：${esc(D.desires.join('・'))} ／ 苦手：${esc(D.fears.join('・'))}` : '<i>――</i>'}</p>
    <div class="cm-dicelog">${cs.log.slice(-4).map((l) => `<div>${esc(l)}</div>`).join('')}</div>
  </div>`;
}

let lastStep = -1;
function render() {
  const s = cs.step;
  const keep = s === lastStep ? root.querySelector('.cm-body')?.scrollTop : null; // 同じ段階で描き直す時は、スクロールの位置を保つ（ポイントの＋−などで上に飛ばない）
  root.innerHTML = `<div class="cm-wrap" role="dialog" aria-modal="true" aria-label="キャラメイク">
    <header class="cm-head"><b>マスター作成</b><span class="cm-rr">振り直し 残り${cs.rerolls}</span><button class="cm-btn" data-act="close">閉じる</button></header>
    <ol class="cm-steps">${CM.STEPS.map((x, i) => `<li class="${i === s ? 'now' : i < s ? 'done' : ''}">${i + 1}.${x}</li>`).join('')}</ol>
    <div class="cm-body">
      <section class="cm-step"><h2>${s + 1}. ${CM.STEPS[s]} <button class="cm-voice-btn" data-act="voice" aria-pressed="${!!cs.voice}">${cs.voice ? '天の声を閉じる' : '☁ 天の声を聞く'}</button></h2>${cs.voice ? voiceHtml() : ''}${stepBody()}</section>
      ${sheetHtml()}
    </div>
    <footer class="cm-foot">${btn('back', '◀ 戻る', s === 0 ? 'disabled' : '')}${s < CM.STEPS.length - 1 ? btn('next', '次へ ▶', done() ? 'data-primary' : 'disabled') : ''}</footer>
  </div>`;
  if (keep != null) root.querySelector('.cm-body').scrollTop = keep;
  else { const li = root.querySelector('.cm-steps li.now'); const ol = li?.parentElement; if (li && ol) ol.scrollLeft = li.offsetLeft - (ol.clientWidth - li.offsetWidth) / 2; } // 段階が変わった時だけ、今の段階を横に寄せる
  lastStep = s;
  // 振った項目だけ、ダイスの演出をする（1項目の振り直しなら、そのマスだけ）
  const only = typeof lastRolled === 'string' ? root.querySelector(`.cm-param[data-k="${lastRolled}"] .dv`) : null;
  (only ? [only] : lastRolled ? [...(root.querySelector('.cm-step')?.querySelectorAll('.dv') || [])] : []).forEach((el) => dice(el, el.textContent));
  lastRolled = false;
}
let lastRolled = false;

function syncInputs() {
  const D = cs.d; const g = (id) => document.getElementById(id);
  if (g('cmName')) { const v = g('cmName').value.trim(); if (v !== D.name) D.nameAuto = false; D.name = v; }
  if (g('cmNameStyle')) cs.nameStyle = g('cmNameStyle').value;
  if (g('cmRace') && !g('cmRace').disabled) { const v = g('cmRace').value; if (v !== (D.race || '人間')) { D.race = v; if (D.family) { const R = RACES[v]; D.realAge = R?.realAge ? cs.rng.int(R.realAge[0], R.realAge[1]) : null; } } }
  if (g('cmGender')) D.gender = g('cmGender').value || (D.family ? D.gender : '');
  if (g('cmRole1')) { const v = g('cmRole1').value; D.chosenRole = v; D.extraRoles = [v, D.rolledRole].filter(Boolean); }
  if (g('cmCraft')) D.magecraft = g('cmCraft').value; // 基盤は生まれで決まる（選び直せない。2026-12-07 作者）
  if (g('cmElement')) D.element = g('cmElement').value;
  if (g('cmAbility')) D.ability = g('cmAbility').value;
  document.querySelectorAll('#charmake .cmRoleDetail').forEach((el) => { D.roleDetail ||= {}; D.roleDetail[el.dataset.role] = el.value; });
  if (g('cmWeapon')) D.weapon = g('cmWeapon').value;
  if (g('cmFirst')) D.firstPerson = g('cmFirst').value;
  if (g('cmSpeech')) D.speech = g('cmSpeech').value || null; // 話し方の型（作者 OK 12-17）
  if (g('cmLook')) D.appearance = g('cmLook').value.trim();
  if (g('cmWish')) D.wish = g('cmWish').value.trim();
  if (g('cmMemo')) D.memo = g('cmMemo').value.trim();
  if (g('cmServant')) D.servantId = g('cmServant').value;
  if (g('cmSummon')) D.summon = g('cmSummon').value;
}

function act(a) {
  syncInputs();
  const D = cs.d;
  let re = false;
  if (a.startsWith('re:')) { if (!CM.useReroll(cs)) return; re = true; a = a.slice(3); }
  lastRolled = true;
  if (a === 'close') { close(); return; }
  if (a === 'auto') { const keep = { nameStyle: cs.nameStyle, gender: cs.auto ? cs.keepGender : D.gender, race: D.race }; const sv = D.servantId; const sm = D.summon; cs = CM.autoSheet(keep); cs.keepGender = keep.gender; if (cs.auto && sv) cs.d.servantId = sv; if (sm) cs.d.summon = sm; render(); return; } // 全部おまかせ（作者 12-16）
  if (a === 'back') { cs.step = Math.max(0, cs.step - 1); lastRolled = false; }
  else if (a === 'next') { if (done()) cs.step++; lastRolled = false; if (CM.STEPS[cs.step] === '仕上げ') { // 自由記入欄に下書きを入れておく
      if (!D.appearance) D.appearance = CM.draftLook(cs); if (!D.wish) D.wish = CM.draftWish(cs); if (!D.memo) D.memo = CM.draftMemo(cs); } }
  else if (a === 'voice') { cs.voice = !cs.voice; lastRolled = false; }
  else if (a === 'name') { D.name = CM.rollName(cs, cs.nameStyle); D.nameAuto = true; lastRolled = false; }
  else if (a === 'birth') { CM.rollBirth(cs); if (!D.name || D.nameAuto) { D.name = CM.rollName(cs, cs.nameStyle); D.nameAuto = true; } D.firstPerson = (CM.FIRST_PERSON[D.gender] || CM.FIRST_PERSON.その他)[0]; }
  else if (a === 'circ') CM.rollCircuits(cs);
  else if (a === 'params') { CM.rollParams(cs); if (D.params.運 >= 61 && !cs.luckBonus) { cs.rerolls++; cs.luckBonus = true; } } // 運がB以上なら振り直し+1
  else if (a.startsWith('param:')) { CM.rollParam(cs, a.slice(6)); lastRolled = a.slice(6); }
  else if (a === 'role') { CM.rollRole(cs, { magic: false }); D.magicRolled = false; } // 役割が変わったら、魔術は振り直し
  else if (a === 'magic') CM.rollMagic(cs);
  else if (a.startsWith('trait:')) { CM.rerollTrait(cs, Number(a.slice(6))); }
  else if (a.startsWith('pt:')) { const [, n, d] = a.split(':'); D.skillPts ||= {}; D.skillPts[n] = Math.max(0, (D.skillPts[n] || 0) + Number(d)); lastRolled = false; }
  else if (a === 'xrole') { CM.rollExtraRole(cs); D.extraRoles = [D.chosenRole, D.rolledRole].filter(Boolean); }
  else if (a === 'skills') CM.rollSkills(cs);
  else if (a.startsWith('shift:')) { const [, i, d] = a.split(':'); CM.shiftSkill(cs, Number(i), Number(d)); lastRolled = false; }
  else if (a === 'fate') CM.rollFate(cs);
  else if (a === 'inner') CM.rollInner(cs);
  else if (a.startsWith('one:')) { if (!CM.useReroll(cs)) return; CM.rerollOne(cs, a.slice(4)); }
  else if (a === 'rescue') { const t = document.getElementById('cmRescue')?.value; if (t) CM.rescueA(cs, t); }
  else if (a === 'copy' || a === 'start') {
    if (!D.servantId) { const pool = opts.servants.filter((x) => x.class !== 'ルーラー'); D.servantId = pool[cs.rng.int(0, pool.length - 1)]?.id || ''; } // 縁に任せる：ルーラーは選ばない（ルーラーは自分で選ぶか、大アルカナ「審判」の時だけ）
    if (D.extraRoles.includes('学生') && D.age <= 17 && D.role === '非魔術師') D.origin = '巻き込まれ';
    const text = CM.toMasterText(cs);
    if (a === 'copy') { opts.onCopy(text); return; }
    close(); opts.onStart(text, D.servantId); return;
  }
  void re;
  render();
}

export function bindCharmake() {
  const el = document.getElementById('charmake');
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && b.dataset.act && !b.disabled) act(b.dataset.act); });
  el.addEventListener('change', (e) => { if (['cmRole1', 'cmGender', 'cmRace', 'cmBase', 'cmCraft', 'cmElement', 'cmAbility', 'cmWeapon'].includes(e.target.id) || e.target.classList.contains('cmRoleDetail')) { syncInputs(); render(); } });
  el.addEventListener('input', (e) => { if (e.target.id === 'cmName') { cs.d.name = e.target.value; const n = document.querySelector('.cm-step + .cm-sheet .cm-grid dd'); if (n) n.textContent = e.target.value || '――'; } });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}
