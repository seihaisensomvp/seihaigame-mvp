// =============================================================
// masterSheet.js — キャラシート（能力10項目・役割・追加ロール・運命・ビッグファイブ・類型・
//   求めるもの・恐怖症・パーク）を読み、ゲームの値（練度・性格・思考回路・願い・好き嫌い・生活）を
//   裏で計算する。プレイヤーに見せるのは「適性」とパーク・運命・類型だけ（それ以外はマスクデータ）。
// =============================================================
import { PARAMS, PROF_FROM, APTITUDE_VIEW, ROLE_TYPES, EXTRA_ROLES, FATES, BIG5, DESIRE_TO_WISH, PERKS, FEAR_TRIGGERS, FEAR_EFFECT } from '../data/masterSheet.js';
import * as MY from './mystic.js';
import { ACTIVITY } from '../data/rules.js';

const r2 = (n) => Math.round(n * 100) / 100;
const RANK = { E: 1, D: 2, C: 3, B: 4, A: 5, EX: 6 };
/** 「B+」→ 4.5 */
export function rankValue(s) {
  const m = String(s || '').toUpperCase().match(/(EX|[A-E])([+＋]*)([-－]*)/);
  if (!m) return null;
  return RANK[m[1]] + m[2].length * 0.5 - m[3].length * 0.3;
}
export const rankLetter = (v) => (v >= 6 ? 'EX' : v >= 4.75 ? 'A' : v >= 3.75 ? 'B' : v >= 2.75 ? 'C' : v >= 1.75 ? 'D' : 'E');

/** 「力B 知C …」のような書き方から {力:4, 知:3 …} */
function ranksFrom(text, keys) {
  const out = {};
  const t = String(text || '');
  for (const k of keys) {
    const m = t.match(new RegExp(`${k}\\s*[:：]?\\s*(EX|[A-EＡ-Ｅ][+＋\\-－]*)`, 'i'));
    if (m) out[k] = rankValue(m[1].replace(/[Ａ-Ｅ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
  }
  return out;
}
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,、，]/)).map((x) => String(x).trim()).filter(Boolean);

/** 設定テキストのキャラシート部分を読む（無ければ null） */
export function parseSheet(raw, first, all) {
  const paramText = all(raw, ['能力', 'params']).join(' ');
  const params = raw.params && typeof raw.params === 'object' ? raw.params : ranksFrom(paramText, Object.keys(PARAMS));
  const has = Object.keys(params).length || first(raw, ['役割']) || first(raw, ['追加ロール']) || first(raw, ['パーク']);
  if (!has) return null;
  const big5Text = all(raw, ['ビッグファイブ', 'ビッグ・ファイブ', 'big5']).join(' ');
  const big5 = raw.big5 && typeof raw.big5 === 'object' ? raw.big5 : ranksFrom(big5Text.replace(/開放(?!性)/, '開放性').replace(/誠実(?!性)/, '誠実性').replace(/外向(?!性)/, '外向性').replace(/協調(?!性)/, '協調性').replace(/神経症(?!傾向)/, '神経症傾向'), Object.keys(BIG5));
  const perkText = all(raw, ['パーク', 'perks']).join(',');
  const perks = {};
  for (const p of list(perkText)) { const m = p.match(/^(.+?)\s*[:：]\s*(\S+)$/); const name = (m ? m[1] : p).trim(); if (PERKS[name]) perks[name] = rankValue(m?.[2]) ?? 3; }
  const fateText = first(raw, ['運命', 'fate']) || '';
  const [fateType, ...fateDetail] = fateText.split(/[（(：:、,・]/).map((x) => x.replace(/[)）]/g, '').trim()).filter(Boolean);
  return {
    params,
    role: first(raw, ['役割']) || null,
    extraRoles: list(all(raw, ['追加ロール']).join(',')).filter((x) => EXTRA_ROLES[x]),
    fate: fateType && FATES[fateType] ? { type: fateType, detail: fateDetail } : null,
    big5,
    archetypes: list(all(raw, ['類型', 'キャラクター類型']).join(',')),
    desires: list(all(raw, ['求めるもの']).join(',')),
    fears: list(all(raw, ['恐怖症', 'トラウマ']).join(',')),
    perks,
  };
}

/** キャラシートから、ゲームの値を裏で計算して master に書き込む（明示された値があればそちらを優先） */
export function applySheet(m, sheet, explicit = {}) {
  if (!sheet) return m;
  m.sheet = sheet;
  const P = { ...sheet.params, 回路: m.circuits?.quality ?? 2 };
  const has = Object.keys(sheet.params).length > 0;
  // 練度：能力から計算（「練度」を直接書いた項目はそのまま）
  if (has) {
    for (const [k, w] of Object.entries(PROF_FROM)) {
      if (explicit.prof?.[k]) continue;
      const v = Object.entries(w).reduce((s, [p, x]) => s + (P[p] ?? 3) * x, 0);
      m.prof[k] = r2(v);
    }
  }
  // パークの練度ボーナス
  for (const [name, lv] of Object.entries(sheet.perks)) for (const [k, b] of Object.entries(PERKS[name].prof || {})) m.prof[k] = r2(Math.min(5.5, (m.prof[k] || 1) + b * lv / 3)); // パークはランクCで+b（上限A+）
  // 役割：非魔術師は魔術をほとんど使えない（魔術の練度は D まで）。魔術系統も「なし」に
  if (sheet.role === '非魔術師') m.prof.magic = Math.min(m.prof.magic, 1.8);
  if (sheet.role === '非魔術師' && (!m.magecraft || m.magecraft === '不明')) m.magecraft = 'なし（非魔術師）';
  if (sheet.role && ROLE_TYPES[sheet.role]?.magus && (!m.magecraft || m.magecraft === '不明')) m.magecraft = sheet.role === '魔術使い' ? '魔術使い' : '魔術';
  // 追加ロール → 生活
  const daily = sheet.extraRoles.map((r) => EXTRA_ROLES[r].daily).find(Boolean);
  if (daily && !explicit.dailyLife) m.dailyLife = daily;
  // ビッグファイブ → 性格・思考回路（明示が無ければ）
  const B = sheet.big5; const g = (k) => B[k] ?? 3;
  if (Object.keys(B).length) {
    if (!explicit.personality) {
      m.personality = g('協調性') <= 2 && g('外向性') >= 4 ? '好戦'
        : g('神経症傾向') >= 4 && g('誠実性') >= 3 ? '慎重'
          : g('協調性') <= 2 && g('外向性') <= 3 ? '狡猾'
            : g('開放性') >= 4 && g('外向性') <= 3 ? '研究者' : '標準';
    }
    if (!explicit.thinking) {
      m.thinking = g('協調性') >= 4 && g('開放性') >= 4 ? '博愛'
        : g('協調性') >= 4 && g('誠実性') >= 4 ? '義理堅い'
          : g('外向性') >= 4 && g('協調性') <= 2 ? '好戦的'
            : g('協調性') <= 2 && g('誠実性') <= 2 ? '打算的'
              : g('神経症傾向') >= 4 ? '慎重' : g('外向性') <= 2 ? '孤高' : (P.義 ?? 3) >= 4 ? '義理堅い' : null;
    }
  }
  // 求めるもの → 願いタグ ／ 恐怖症 → 嫌いなもの
  const wt = sheet.desires.map((d) => DESIRE_TO_WISH[d]).filter(Boolean);
  if (wt.length && !(m.wishTags || []).length) m.wishTags = [...new Set(wt)];
  if (sheet.fears.length) m.hates = [...new Set([...(m.hates || []), ...sheet.fears])];
  // 運命
  if (sheet.fate?.type === '執着' && !m.obsession) m.obsession = '強い';
  return m;
}

// ---------- プレイヤーに見せる値（シンプルに） ----------
/** 適性（戦う・魔術・探る・話す）を E〜A で */
export function aptitudes(m) {
  const out = {};
  for (const [label, keys] of Object.entries(APTITUDE_VIEW)) {
    const vals = keys.map((k) => (k === '魅' ? (m.sheet?.params.魅 ?? 3) : m.prof[k] ?? 1));
    out[label] = rankLetter(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  return out;
}

// ---------- マスクデータの効果（ゲームの裏で使う） ----------
export const perkLv = (m, name) => m?.sheet?.perks?.[name] || 0;
export const paramOf = (m, k) => m?.sheet?.params?.[k] ?? 3;
/** 時間帯の終わり：恐怖症の発作（主人公だけ。初めて起きた時にログで明かす）・医術の回復 */
export function sheetSlotEnd(state, SL, api, battleHere) {
  for (const f of state.factions) {
    if (!f.masterAlive || f.retired) continue;
    if (!f.master.sheet) { const hl = MY.healPerSlot(f.master); if (hl && f.mHp < f.mMaxHp) f.mHp = Math.min(f.mMaxHp, f.mHp + hl); continue; }
    const m = f.master;
    // 医術：少しずつ回復
    if (perkLv(m, '医術') && f.mHp < f.mMaxHp) f.mHp = Math.min(f.mMaxHp, f.mHp + Math.round(PERKS.医術.heal * perkLv(m, '医術') / 3));
    const hl = MY.healPerSlot(m); if (hl && f.mHp < f.mMaxHp) f.mHp = Math.min(f.mMaxHp, f.mHp + hl); // 水の属性・再生の起源や体質
    const ft = ACTIVITY.useFatigue ? MY.fatiguePerSlot(m) : 0; if (ft) f.fatigue = Math.min(100, (f.fatigue || 0) + ft); // 異能の代償
    if (f.id !== state.playerId) continue;
    const area = state.map.byId[f.location];
    for (const fear of m.sheet.fears) {
      const T = FEAR_TRIGGERS[fear]; if (!T) continue;
      const hit = (!T.slot || T.slot === SL.key) && (!T.climate || T.climate === state.map.stage?.climate) && (!T.tag || area.tags.includes(T.tag)) && (!T.battle || battleHere?.has(f.id));
      if (!hit) continue;
      // 心が強いほど発作は軽い
      const k = Math.max(0.3, 1 - (paramOf(m, '心') - 3) * 0.2) * (MY.fearGuard(m) ? 0.5 : 1); // 仏門の僧：恐れに揺らぎにくい
      if (f.will !== undefined) f.will = Math.max(0, Math.round(f.will + FEAR_EFFECT.will * k));
      if (ACTIVITY.useFatigue) f.fatigue = Math.min(100, (f.fatigue || 0) + Math.round(FEAR_EFFECT.fatigue * k));
      f.fearSeen ||= {};
      const first = !f.fearSeen[fear]; f.fearSeen[fear] = true;
      api.log(state, 'thought', first ? `${m.name}の足がすくんだ。（……${fear}は、昔から苦手だ）` : `${m.name}の手が震えた。苦手な${fear}への恐れが、また顔を出す。（落ち着け……今は戦いの最中だ）`, `恐怖症「${fear}」：戦意${Math.round(FEAR_EFFECT.will * k)}${ACTIVITY.useFatigue ? `・眠気+${Math.round(FEAR_EFFECT.fatigue * k)}` : ''}（心${rankLetter(paramOf(m, '心'))}で軽減）`, { factions: [f.id], chat: first });
      break;
    }
  }
}
