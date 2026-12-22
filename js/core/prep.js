// =============================================================
// prep.js — 決断をまとめる「支度を整える」「拠点を固める」（Ver.0.50.0・docs/PREP_DRAFT.md）
//   中の決断（装備・道具・調達・礼装／陣地・罠）は今のまま残し、一覧には並べない。
//   まとめた決断を選ぶと、今選べる中の決断（と、その対象）が並ぶ。選んだものは「中の決断::対象」で実行する（decisions.js executeDecision）。
//   equipment.js・drama.js・uniques.js・decisions.js の決断を登録した後に import する（engine.js）。
// =============================================================
import { PREP_GROUPS, PREP_HEAD, PREP_LABEL } from '../data/prep.js';
import { registerDecision, DEC_GROUP, memberStatus, defOf, TIME_DECISIONS } from './decisions.js';
import { FORT } from '../data/drama.js';

const descOf = (d, s, f) => (typeof d.desc === 'function' ? d.desc(s, f) : d.desc);
/** 対象を選ばない中の決断の言い方 */
function plainLabel(s, f, key) {
  if (key === '陣地を強化する' && f.fort && FORT.levels[f.fort + 1]) return `陣地を強化する（${FORT.levels[f.fort].name}→${FORT.levels[f.fort + 1].name}）`;
  return PREP_LABEL[key] || key;
}

for (const [name, G] of Object.entries(PREP_GROUPS)) {
  for (const m of G.members) DEC_GROUP[m] = name;
  registerDecision({
    key: name, cat: G.cat, desc: G.desc, ask: G.ask, members: G.members,
    cond: (s, f) => {
      const st = G.members.map((m) => memberStatus(s, f, m));
      if (st.some((c) => c.ok)) return { ok: true };
      if (st.every((c) => c.hidden)) return { ok: false, hidden: true };
      if (G.away && f.location !== f.home && st.some((c) => c.reason === G.away)) return { ok: false, reason: G.away };
      return { ok: false, reason: G.none };
    },
    choose: (s, f) => {
      const out = [];
      for (const m of G.members) {
        if (!memberStatus(s, f, m).ok) continue;
        const d = defOf(m); const head = `【${PREP_HEAD[m] || m}】`; const time = TIME_DECISIONS.has(m) && name !== '拠点を固める' ? '［時間を使う］' : '';
        if (d.choose) for (const o of d.choose(s, f) || []) out.push({ key: `${m}::${o.key}`, label: `${head}${o.label}${time}`, desc: o.desc || '' });
        else out.push({ key: `${m}::`, label: `${head}${plainLabel(s, f, m)}${time}`, desc: descOf(d, s, f) });
      }
      return out;
    },
    run: () => {}, // 中の決断として実行する（decisions.js executeDecision）
  }, G.before);
}
