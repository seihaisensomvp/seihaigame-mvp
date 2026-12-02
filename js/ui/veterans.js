// =============================================================
// veterans.js（画面）— マスターの記録と引き継ぎ
//   聖杯戦争を生き延びたマスターを、このブラウザ（localStorage）に記録して、次の聖杯戦争に連れていける。
//   引き継ぐもの：成長（練度）・持ち物・経験（何度目の聖杯戦争か）・記憶・前の英霊。お金は引き継がない。
//   マスターが命を落とすと、記録は「戦没」になり、もう使えない（思い出として残る）。
// =============================================================
const KEY = 'seihai-veterans-v1';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function loadVets() { try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch { return []; } }
function saveVets(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } }
const MAX_MEMORIES = 6; const MAX_ITEMS = 8;

/** 記録から、次の聖杯戦争で使う [マスター] のテキストを作る */
export function vetText(rec) {
  const base = String(rec.baseText || '').split('\n').filter((l) => !/^(ID|サーヴァント|触媒|成長|持ち物|経験|前の英霊|記憶|記録ID|武術の経験)\s*[:：]/.test(l.trim()) && !(rec.art && /^(戦闘術|流派)\s*[:：]/.test(l.trim())));
  const head = base[0]?.trim() === '[マスター]' ? [] : ['[マスター]'];
  const growth = Object.entries(rec.growth || {}).filter(([, v]) => v > 0).map(([k, v]) => `${k}+${Math.round(v * 100) / 100}`).join(', ');
  const P = rec.prev;
  return [...head, ...base, `ID: vet_${rec.id}`, `記録ID: ${rec.id}`,
    growth ? `成長: ${growth}` : null, rec.items?.length ? `持ち物: ${rec.items.join(', ')}` : null,
    rec.art ? `戦闘術: ${rec.art.name} ${rec.art.lv + 1}` : null, rec.artXp ? `武術の経験: ${rec.artXp}` : null, // 戦いで開花・上達した武術を引き継ぐ
    `経験: ${rec.wars || 1}`, P?.id ? `前の英霊: ${P.id}|${P.name}|${P.cls}|${P.bond}|${P.lover ? 'はい' : 'いいえ'}` : null,
    rec.memories?.length ? `記憶: ${rec.memories.join('|')}` : null].filter(Boolean).join('\n');
}

/**
 * 聖杯戦争の終わり：主人公のマスターを記録する／記録を更新する。
 * baseText：このマスターの元のテキスト（キャラメイク・開発版のマスター）。戻り値：{ rec, created } か null
 */
export function recordWar(state, baseText) {
  const me = state.factions.find((f) => f.id === state.playerId); if (!me) return null;
  const list = loadVets();
  const vetId = me.master.veteran?.vetId;
  let rec = vetId ? list.find((r) => r.id === vetId) : null;
  const created = !rec;
  if (!rec) { rec = { id: Date.now().toString(36), name: me.master.name, baseText, growth: {}, items: [], wars: 0, memories: [], status: 'active' }; list.push(rec); }
  if (!me.masterAlive) { rec.status = 'lost'; rec.lostAt = new Date().toISOString(); saveVets(list); return { rec, created, lost: true }; }
  rec.wars = (rec.wars || 0) + 1;
  for (const [k, v] of Object.entries(me.growth || {})) rec.growth[k] = Math.round(((rec.growth[k] || 0) + v) * 100) / 100;
  rec.items = Object.values(me.items || {}).map((x) => x.id).slice(0, MAX_ITEMS);
  if (me.master.art) rec.art = { ...me.master.art }; rec.artXp = me.master.artXp || 0; // 武術（開花・段位）
  const win = state.winner === me.id;
  const sv = me.servant;
  const outcome = win ? '聖杯を手にした' : me.alive ? '共に生き延びた' : '英霊を失いながらも、生き延びた';
  const lover = state.lover === `S:${me.id}`;
  rec.memories = [...(rec.memories || []), `第${rec.wars}次：${sv.name}（${sv.class}）と共に${outcome}${lover ? '。二人は恋人だった' : ''}`].slice(-MAX_MEMORIES);
  rec.prev = { id: sv.id, name: sv.name, cls: sv.class, bond: Math.round(me.bond || 0), lover };
  rec.updatedAt = new Date().toISOString();
  saveVets(list);
  return { rec, created };
}
export function removeVet(id) { saveVets(loadVets().filter((r) => r.id !== id)); }

/** 記録したマスターの一覧（タイトル画面から開く） */
export function vetListHtml() {
  const list = loadVets();
  if (!list.length) return '<p class="hint">まだ記録したマスターはいません。聖杯戦争を生き延びると、終わりの振り返りで記録できます。</p>';
  return list.map((r) => {
    const lost = r.status === 'lost';
    const g = Object.entries(r.growth || {}).filter(([, v]) => v > 0).length;
    return `<div class="vet-card${lost ? ' lost' : ''}">
      <div class="vet-head"><b>${esc(r.name)}</b><span class="tag">${lost ? '戦没' : `聖杯戦争 ${r.wars}回`}</span></div>
      ${r.prev?.name ? `<div class="vet-sub">前の英霊：${esc(r.prev.name)}（${esc(r.prev.cls)}）・絆${r.prev.bond}${r.prev.lover ? '・恋人' : ''}</div>` : ''}
      <div class="vet-sub">${g ? `成長した分野 ${g}つ` : '成長はまだない'} ／ 持ち物 ${r.items?.length || 0}品</div>
      ${r.memories?.length ? `<ul class="vet-mem">${r.memories.slice(-3).map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      <div class="pairing-btns">${lost ? '' : `<button class="primary" data-vet-start="${esc(r.id)}">このマスターで始める</button>`}<button data-vet-del="${esc(r.id)}">${lost ? '記録を消す' : '記録を消す'}</button></div>
    </div>`;
  }).join('');
}
