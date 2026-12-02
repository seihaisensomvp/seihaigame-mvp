// =============================================================
// mapgen.js — シード付きマップ生成（エリア構成・隣接関係・初期配置）
// 同じシード＋同じロケーション設定なら、必ず同じマップになる。
// =============================================================
import { LEYLINE_ORDER } from '../data/rules.js';
import { ZONES, CLIMATES } from '../data/geo.js';
import { connectAreas, indexEdges, finalizeAreas, pickClimate, cityName, zoneFromTags } from './stagegen.js';

/**
 * @param {RNG} rng  rng.fork('map') を渡す
 * @param {Array} locations 正規化済みロケーション
 * @param {object} opt { areaCount }
 */
export function generateMap(rng, locations, opt = {}) {
  const count = Math.min(locations.length, opt.areaCount ?? Math.min(locations.length, rng.int(9, 12)));

  // 1) 使うロケーションを選ぶ（必須 → 残りを重み付き抽選）
  const required = locations.filter((l) => l.required);
  let pool = locations.filter((l) => !l.required);
  const chosen = required.slice(0, count);
  while (chosen.length < count && pool.length) {
    const pick = rng.weighted(pool, (l) => l.weight);
    chosen.push(pick);
    pool = pool.filter((l) => l !== pick);
  }

  // 2) 座標を置く（近すぎる点は置き直し）
  const areas = [];
  chosen.forEach((loc, i) => {
    let x, y, tries = 0;
    do {
      x = rng.range(0.08, 0.92); y = rng.range(0.1, 0.9); tries++;
    } while (tries < 40 && areas.some((a) => Math.hypot(a.x - x, a.y - y) < 0.17));
    const [lo, hi] = loc.leylineRange;
    const li = rng.int(LEYLINE_ORDER.indexOf(lo), Math.max(LEYLINE_ORDER.indexOf(lo), LEYLINE_ORDER.indexOf(hi)));
    areas.push({
      id: `A${i + 1}`,
      locId: loc.id,
      name: loc.name,
      tags: loc.tags.slice(),
      leyline: LEYLINE_ORDER[li],
      descriptions: loc.descriptions,
      x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000,
      neighbors: [],
      owner: null, // 霊地を押さえた陣営
    });
  });

  // 3) 隣接関係と道の種類（タグから地形を推定）、気候・見晴らし
  areas.forEach((a) => { a.zone = zoneFromTags(a.tags); a.geo = [ZONES[a.zone].geo]; a.traces = []; a.disturbance = 0; a.type = '設定'; });
  const edges = connectAreas(rng.fork('edges'), areas);
  const map = indexEdges({ areas, byId: Object.fromEntries(areas.map((a) => [a.id, a])), edges });
  const climate = pickClimate(rng.fork('climate'));
  finalizeAreas(map, climate);
  const name = cityName(rng.fork('name'));
  map.stage = { name, archetype: '設定テキストの街', climate, desc: `${name}――設定テキストのロケーションで構成された街。${CLIMATES[climate].desc}` };
  map.terrain = null;
  return map;
}

/**
 * 2エリア間の最短経路（道の種類ごとの移動コストを考えたダイクストラ法）。
 * 経路の配列 [from,...,to] を返す。山道や海路は遠回りでも避けられやすい。
 */
export function shortestPath(map, fromId, toId) {
  if (fromId === toId) return [fromId];
  const cost = (a, b) => (map.edgeInfo ? map.edgeInfo(a, b).cost : 1);
  const dist = { [fromId]: 0 }; const prev = {}; const done = new Set();
  const ids = map.areas.map((a) => a.id);
  while (true) {
    let cur = null;
    for (const id of ids) if (!done.has(id) && dist[id] !== undefined && (cur === null || dist[id] < dist[cur])) cur = id;
    if (cur === null) return null;
    if (cur === toId) break;
    done.add(cur);
    for (const n of map.byId[cur].neighbors) {
      const d = dist[cur] + cost(cur, n);
      if (dist[n] === undefined || d < dist[n]) { dist[n] = d; prev[n] = cur; }
    }
  }
  const path = [toId]; let p = prev[toId];
  while (p !== undefined) { path.unshift(p); p = prev[p]; }
  return path;
}

/**
 * 初期配置：各陣営に拠点エリアを割り当てる。
 * マスター設定の「拠点」にロケーションIDがあれば優先し、無ければ他陣営からなるべく離す。
 */
export function assignHomes(rng, map, factions) {
  const used = new Set();
  const result = {};
  for (const f of factions) {
    const pref = f.master.homeId && map.areas.find((a) => a.locId === f.master.homeId && !used.has(a.id));
    if (pref) { result[f.id] = pref.id; used.add(pref.id); }
  }
  for (const f of rng.shuffle(factions)) {
    if (result[f.id]) continue;
    const free = map.areas.filter((a) => !used.has(a.id));
    const pool = free.length ? free : map.areas;
    // 既存拠点からの最短距離が遠いほど選ばれやすい
    const pick = rng.weighted(pool, (a) => {
      const ds = [...used].map((u) => Math.hypot(a.x - map.byId[u].x, a.y - map.byId[u].y));
      return ds.length ? Math.min(...ds) ** 2 + 0.01 : 1;
    });
    result[f.id] = pick.id; used.add(pick.id);
  }
  return result;
}
