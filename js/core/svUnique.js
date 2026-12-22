// =============================================================
// svUnique.js —— 英霊ごとの固有シーン（英霊の描写 段階3・docs/NARRATOR_DRAFT.md 第16節・作者 OK 12-16）
//   設定の「場面.構え／場面.勝った後／場面.退いた後／場面.夜／場面.宝具の前」に書いた文を、その場面で出す。
//   ・主人公の英霊だけ。欄が空なら、今まで通りの汎用の文が出る。
//   ・1つの欄に2つ以上書いたら、順番に使う。同じ欄は3日あけてから、また使う（同じ文の繰り返しを避ける）。
//   ・乱数は使わない（勝率などの道筋を変えない）。
//   差し込み：{主人公}＝マスターの名前／{場所}＝今いる場所／{英霊}＝英霊の名前
// =============================================================
export const SLOTS = {
  stance: { key: '構え', ask: '敵と向き合った時、この英霊は何をする？（仕草や一言）' },
  win: { key: '勝った後', ask: '敵を討った後、この英霊はどうする？' },
  flee: { key: '退いた後', ask: '戦いから退いた後、この英霊はどんな様子？' },
  night: { key: '夜', ask: '夜、拠点で一息ついた時、この英霊は何をしている？' },
  np: { key: '宝具の前', ask: '宝具を使う直前、この英霊は主に何を言う？' },
};
export const GAP_DAYS = 3;
const S = (f) => `{{S:${f.id}}}`;

/** その場面の固有シーンの文（無い・まだ使えない時は null）。使ったら覚える */
export function uniqueScene(state, f, slot, loc = '') {
  if (!f || f.id !== state.playerId) return null;
  const list = (f.servant.scenes?.[SLOTS[slot].key] || []).map((t) => String(t).trim()).filter(Boolean);
  if (!list.length) return null;
  const mem = (((state._svUniq ||= {})[f.servant.id] ||= {})[slot] ||= { n: 0, day: -99 });
  if ((state.turn || 0) - mem.day < GAP_DAYS) return null;
  const t = list[mem.n % list.length];
  mem.n++; mem.day = state.turn || 0;
  const name = f.servant.name;
  let out = t.replace(/\{主人公\}/g, f.master.name).replace(/\{場所\}/g, loc || 'その場').replace(/\{英霊\}/g, S(f));
  // 真名は、知っている時だけ出す（クラス名に置き換わる）。「ガイウス・ユリウス・カエサル」の「カエサル」のような呼び名も置き換える
  const names = [name, ...String(name || '').split(/[・\s（）()]/)].filter((x) => x && x.length >= 2).sort((a, b) => b.length - a.length);
  for (const n of names) out = out.split(n).join(S(f));
  return out;
}
