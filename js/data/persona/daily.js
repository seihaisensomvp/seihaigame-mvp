// =============================================================
// persona/daily.js — 段階B（普段の人柄）・話し方・本性の、まだ OK をもらっていない枠（仮文）
//   設計：docs/PERSONA_DESIGN.md 第2・5節。作者と文を練って OK が出たら、js/data/scenes/persona.js（段階B）や
//   js/data/scenes/nature.js（本性）へ本番の文として移す。ここにある間は draft:true で、ゲームの画面には出ない。
// =============================================================
import { GROUP_ORDER } from '../wishGroups.js';
import { TYPES } from './types.js';

const D = (id, label, conditions = {}) => ({ id, priority: 10, conditions, text: [`[仮] ${label}`], draft: true });
const OLD5 = ['正す', '取り戻す', '討つ', '認めさせる', '知る', '帰る', '解き放つ', '手に入れる', '下ろす', '遺す', '無い']; // 今、本番の文がある組（名前は昔のまま）
const NEW6 = GROUP_ORDER.filter((g) => !OLD5.includes(g)); // まだ本番の文が無い組（⑦〜⑪）

/** 息つく間：まだ文の無い組（温かい版・冷たい版）と、その組の型ごとの息つく間 */
export const BREATH = [
  ...NEW6.flatMap((g) => [D(`brth_${g}_warm`, `息つく間（${g}・温かい）`, { wish: g, temp: 'warm' }), D(`brth_${g}_cold`, `息つく間（${g}・冷たい）`, { wish: g, temp: 'cold' })]),
  ...TYPES.filter((t) => !OLD5.includes(t.group)).map((t) => D(`brth_type_${t.id}`, `息つく間（型：${t.label}）`, { ptype: t.id })),
];
/** 手放せないもの・あっさり手放すもの：まだ文の無い組 */
export const HOLD = NEW6.map((g) => D(`hold_${g}`, `手放せないもの（${g}）`, { wish: g }));
export const LETGO = NEW6.map((g) => D(`letgo_${g}`, `あっさり手放すもの（${g}）`, { wish: g }));

/** 行動のクセ：広げるアーキタイプ（各2つ）と、体の状態のクセ（各2つ） */
export const MORE_ARCHES = ['便利屋', '職人気質', '人好き', 'いばりん坊', '気取り屋', 'こわがり', '働き者', 'コレクター', '探偵', 'ニヒリスト'];
export const HABIT = [
  ...MORE_ARCHES.flatMap((a) => [1, 2].map((n) => D(`habit_${a}_${n}`, `行動のクセ（${a}・${n}）`, { arche: a }))),
  ...['傷', '病', '欠け'].flatMap((b) => [1, 2].map((n) => D(`habit_body_${b}_${n}`, `体のクセ（${b}・${n}）`, { body: b }))),
];

/** 本性：足した2つの本性（3つの場面）と、本性の二段目（英霊を失った・最後の令呪） */
export const NATURE = [
  ...['自分を投げ出す', '昂る'].flatMap((c) => ['hurt', 'lost', 'seal'].map((t) => D(`nature_${t}_${c}`, `本性（${c}・${t}）`, { trigger: t, core: c }))),
  ...['lost', 'seal'].map((t) => D(`nature2_${t}`, `本性の二段目（${t}）`, { trigger: t, stage: 2 })),
];
/** 話し方の二面性：素の話し方に変わった時の一言（型ごと） */
export const SPEECH_SHIFT = ['丁寧', '落ち着いた', 'ぶっきらぼう', '軽口', '古風', '尊大', '慇懃', '無邪気'].map((s) => D(`speech_true_${s}`, `素の話し方に変わる（${s}）`, { speech: s }));

export const ALL = [...BREATH, ...HOLD, ...LETGO, ...HABIT, ...NATURE, ...SPEECH_SHIFT];
