// =============================================================
// stagegen.js — 聖杯戦争の舞台（街）のランダム生成
//
//  1) 都市の骨格（港湾都市・盆地・城下町・島・湖畔）を選び、シードで地形を揺らがせる
//  2) 地形の帯（ゾーン）の格子を作る（海・川・山・森・市街…）
//  3) 区画を置き、ゾーンに合う区画タイプと地名を割り当てる（設定テキストの拠点も組み込む）
//  4) 近い区画同士を道でつなぎ、地形から道の種類（橋・地下道・山道・海路…）を決める
//  5) 気候を決め、見晴らし・騒乱の溜まりやすさ／静まりやすさを計算する
//  同じシードなら必ず同じ街になる。DOMには触れない。
// =============================================================
import {
  ZONES, ARCHETYPES, AREA_TYPES, EDGE_TYPES, CLIMATES, VISIBILITY, PLACE_PARTS, CITY_HEAD, CITY_TAIL, CITY_SUFFIX, DIRS,
} from '../data/geo.js';
import { LEYLINE, LEYLINE_ORDER } from '../data/rules.js';

const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const edgeKey = (a, b) => [a, b].sort().join('~');

// ---------- ノイズ（なめらかな乱数の地形） ----------
function makeNoise(rng, size = 6) {
  const g = Array.from({ length: size + 1 }, () => Array.from({ length: size + 1 }, () => rng.range(-1, 1)));
  return (x, y) => {
    const fx = clamp(x, 0, 0.999) * size; const fy = clamp(y, 0, 0.999) * size;
    const ix = Math.floor(fx); const iy = Math.floor(fy); const tx = fx - ix; const ty = fy - iy;
    const s = (t) => t * t * (3 - 2 * t);
    const a = g[iy][ix] + (g[iy][ix + 1] - g[iy][ix]) * s(tx);
    const b = g[iy + 1][ix] + (g[iy + 1][ix + 1] - g[iy + 1][ix]) * s(tx);
    return a + (b - a) * s(ty);
  };
}

// ---------- 幾何 ----------
function distToSeg(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax; const dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
const distToLine = (x, y, line) => Math.min(...line.slice(1).map((p, i) => distToSeg(x, y, line[i], p)));
function segCross(p1, p2, p3, p4) {
  const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return d(p1, p2, p3) * d(p1, p2, p4) < 0 && d(p3, p4, p1) * d(p3, p4, p2) < 0;
}
const crossesLine = (a, b, line) => line.slice(1).some((p, i) => segCross([a.x, a.y], [b.x, b.y], line[i], p));

// ---------- 名前 ----------
export function cityName(rng) {
  let n;
  do { n = rng.pick(CITY_HEAD) + rng.pick(CITY_TAIL); } while (n === '冬木');
  return n + rng.pick(CITY_SUFFIX);
}

// ---------- 気候・見晴らし・騒乱 ----------
export function pickClimate(rng, weights) {
  const items = Object.entries(weights || Object.fromEntries(Object.keys(CLIMATES).map((k) => [k, 1]))).map(([k, w]) => ({ k, w }));
  return rng.weighted(items, (x) => x.w).k;
}
/** 区画の見晴らし・騒乱の溜まりやすさ（感度）・静まりやすさ（減衰）を計算 */
export function finalizeAreas(map, climateKey) {
  const C = CLIMATES[climateKey] || {};
  for (const a of map.areas) {
    const grade = LEYLINE[a.leyline].grade;
    a.visibility = r2(clamp(a.tags.reduce((s, t) => s + (VISIBILITY[t] ?? 0), 0) + (C.visibility || 0), -2, 3));
    a.riotSens = r2(clamp(1 + a.visibility * 0.15 + grade * 0.15 + (a.tags.includes('市街地') ? 0.1 : 0), 0.5, 2));
    const muffled = a.tags.some((t) => ['地下', '森'].includes(t)) ? 0.3 : 0;
    a.riotDecay = r2(clamp(1 + a.visibility * 0.1 - muffled - grade * 0.1 + (C.decay || 0), 0.4, 1.6));
  }
}

// ---------- 道の種類 ----------
/** タグから大まかなゾーンを推定（設定テキストのロケーション用） */
export function zoneFromTags(tags) {
  if (tags.includes('港湾')) return 'coast';
  if (tags.includes('神社') || tags.includes('霊園')) return 'forest';
  if (tags.includes('森')) return 'forest';
  if (tags.includes('廃墟')) return 'industrial';
  if (tags.includes('水辺')) return 'river';
  if (tags.includes('市街地') || tags.includes('路地') || tags.includes('学園')) return 'urban';
  return 'suburb';
}
export function decideEdgeType(rng, a, b, ctx = {}) {
  const za = a.zone; const zb = b.zone;
  if (ctx.zoneAt) {
    const mids = [0.25, 0.5, 0.75].map((t) => ctx.zoneAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t));
    if (mids.includes('sea')) return '海路';
    if (mids.includes('lake')) return '橋';
  }
  if (ctx.river && crossesLine(a, b, ctx.river)) {
    return ['urban', 'industrial'].includes(za) && ['urban', 'industrial'].includes(zb) && rng.chance(0.35) ? '地下道' : '橋';
  }
  if ((a.tags.includes('地下') || b.tags.includes('地下')) && rng.chance(0.6)) return '地下道';
  const nat = ['mountain', 'forest'];
  if (nat.includes(za) && nat.includes(zb)) return '山道';
  if (za === 'coast' && zb === 'coast') return '海沿いの道';
  if (za === 'industrial' || zb === 'industrial') return '産業道路';
  if (za === 'urban' && zb === 'urban') return rng.chance(0.55) ? '大通り' : '路地';
  if ((za === 'urban' || zb === 'urban' || za === 'suburb' || zb === 'suburb') && rng.chance(0.3)) return '路地';
  if (nat.includes(za) || nat.includes(zb)) return rng.chance(0.5) ? '山道' : '道路';
  return '道路';
}

/** 近い2つ＋最小全域木でつなぎ、道の種類を付ける（どちらの生成方式でも使う） */
export function connectAreas(rng, areas, ctx = {}) {
  const edges = []; const has = new Set();
  const link = (a, b) => {
    const k = edgeKey(a.id, b.id);
    if (a === b || has.has(k)) return;
    has.add(k); a.neighbors.push(b.id); b.neighbors.push(a.id);
    edges.push({ a: a.id, b: b.id, type: decideEdgeType(rng, a, b, ctx) });
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const a of areas) areas.filter((b) => b !== a).sort((p, q) => dist(a, p) - dist(a, q)).slice(0, 2).forEach((b) => link(a, b));
  const inTree = new Set([areas[0]?.id]);
  while (inTree.size < areas.length) {
    let best = null;
    for (const a of areas) if (inTree.has(a.id)) for (const b of areas) if (!inTree.has(b.id)) {
      const d = dist(a, b); if (!best || d < best.d) best = { a, b, d };
    }
    link(best.a, best.b); inTree.add(best.b.id);
  }
  areas.forEach((a) => a.neighbors.sort());
  return edges;
}

/** map に道の索引と移動コストを付ける */
export function indexEdges(map) {
  map.edgeMap = Object.fromEntries(map.edges.map((e) => [edgeKey(e.a, e.b), e]));
  map.edgeType = (a, b) => map.edgeMap[edgeKey(a, b)]?.type || '道路';
  map.edgeInfo = (a, b) => EDGE_TYPES[map.edgeType(a, b)] || EDGE_TYPES.道路;
  return map;
}

// ---------- 本体 ----------
/**
 * @param {RNG} rng rng.fork('stage')
 * @param {{areaCount?, landmarks?: Array}} opt landmarks＝設定テキストから必ず載せるロケーション（マスターの拠点など）
 */
export function generateStage(rng, opt = {}) {
  const arche = rng.weighted(Object.entries(ARCHETYPES).map(([k, v]) => ({ k, v })), (x) => x.v.w);
  const A = arche.v; const p = A.params(rng);
  const noise = makeNoise(rng.fork('noise'));
  const riverRaw = A.river(p);
  const river = riverRaw ? riverRaw.map(([x, y], i) => [clamp(x + (i ? noise(x, y) * 0.04 : 0), 0, 1), clamp(y + noise(y, x) * 0.04, 0, 1)]) : null;
  const zoneAt = (x, y) => {
    const z = A.zoneAt(x, y, noise(x, y), p);
    if (river && z !== 'sea' && z !== 'lake' && distToLine(x, y, river) < 0.03) return 'river';
    return z;
  };
  const climate = pickClimate(rng, A.climate);

  // 地形の格子（地図の背景）
  const cols = 25; const rows = 16;
  const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => zoneAt((c + 0.5) / cols, (r + 0.5) / rows)));

  // 区画の位置
  const count = opt.areaCount ?? rng.int(10, 13);
  const pts = [];
  for (let tries = 0; tries < 800 && pts.length < count; tries++) {
    const x = rng.range(0.06, 0.94); const y = rng.range(0.08, 0.92);
    const z = zoneAt(x, y);
    if (z === 'sea' || z === 'lake') continue;
    const minD = tries < 400 ? 0.16 : 0.12;
    if (pts.some((q) => Math.hypot(q.x - x, q.y - y) < minD)) continue;
    pts.push({ x: r2(x), y: r2(y), zone: z });
  }

  // 地名の部品（重複させない）。川・山には共通の名前を付ける
  const parts = rng.shuffle(PLACE_PARTS);
  let pi = 0;
  const nextPart = () => parts[pi++ % parts.length];
  const riverName = river ? nextPart() : null;
  const mountName = nextPart();

  const areas = [];
  const used = {};
  const mk = (pt, i, base) => ({
    id: `A${i + 1}`, x: pt.x, y: pt.y, zone: pt.zone, geo: [ZONES[pt.zone].geo],
    neighbors: [], owner: null, traces: [], disturbance: 0, ...base,
  });

  // 設定テキストの拠点（ランドマーク）を、地形の合う場所に置く
  const free = pts.slice();
  (opt.landmarks || []).forEach((loc) => {
    if (!free.length) return;
    const want = zoneFromTags(loc.tags);
    const near = ['urban', 'suburb'].includes(want) ? ['urban', 'suburb'] : ['forest', 'mountain'].includes(want) ? ['forest', 'mountain'] : [want, 'coast', 'river'];
    const pt = free.find((q) => q.zone === want) || free.find((q) => near.includes(q.zone)) || free[0];
    free.splice(free.indexOf(pt), 1);
    const [lo, hi] = loc.leylineRange;
    const li = rng.int(LEYLINE_ORDER.indexOf(lo), Math.max(LEYLINE_ORDER.indexOf(lo), LEYLINE_ORDER.indexOf(hi)));
    // 名前もこの街に合わせて付け直す（マスターの家名が入った屋敷などはそのまま）
    const best = Object.entries(AREA_TYPES).map(([k, t]) => ({ k, t, sc: t.tags.filter((x) => loc.tags.includes(x)).length - Math.abs(t.tags.length - loc.tags.length) * 0.1 + (t.zones.includes(pt.zone) ? 0.5 : 0) }))
      .sort((x, y) => y.sc - x.sc)[0];
    let name = loc.name;
    if (!loc.keepName && best) {
      const tpl = best.k === '港湾倉庫街' && pt.zone !== 'coast' ? '{名}河岸の倉庫街' : rng.pick(best.t.names);
      name = tpl.replace('{名}', ['山寺', '鉱山跡'].includes(best.k) ? mountName : ['河川敷', '大橋'].includes(best.k) && riverName ? riverName : nextPart());
      used[best.k] = (used[best.k] || 0) + 1;
    }
    pt.area = { locId: loc.id, name, tags: loc.tags.slice(), leyline: LEYLINE_ORDER[li], descriptions: loc.descriptions, type: best && !loc.keepName ? best.k : 'ランドマーク', origName: loc.name };
  });

  // 残りの区画：ゾーンに合う区画タイプを重み付き抽選（同じタイプは出にくい）
  for (const pt of free) {
    const cands = Object.entries(AREA_TYPES).filter(([k, t]) => t.zones.includes(pt.zone) && (used[k] || 0) < t.max && (!t.needRiver || river));
    let pick = rng.weighted(cands.map(([k, t]) => ({ k, t })), (x) => x.t.w / (1 + (used[x.k] || 0) * 2));
    if (!pick) {
      const fb = { urban: '裏路地', suburb: '住宅街', forest: '森', mountain: '森', coast: '漁村', river: '河川敷', industrial: '廃工場', plain: '田園' }[pt.zone] || '住宅街';
      pick = { k: fb, t: AREA_TYPES[fb] };
    }
    used[pick.k] = (used[pick.k] || 0) + 1;
    const nm = ['河川敷', '大橋'].includes(pick.k) && riverName ? riverName : ['山寺', '鉱山跡'].includes(pick.k) ? mountName : nextPart();
    const [lo, hi] = pick.t.ley;
    const li = rng.int(LEYLINE_ORDER.indexOf(lo), LEYLINE_ORDER.indexOf(hi));
    pt.area = { locId: `gen_${pick.k}`, name: rng.pick(pick.t.names).replace('{名}', nm), tags: pick.t.tags.slice(), leyline: LEYLINE_ORDER[li], descriptions: [], type: pick.k };
  }
  pts.forEach((pt, i) => areas.push(mk(pt, i, pt.area)));

  // 霊地の格：大霊地は1か所まで、中霊地以上を最低1か所
  const big = areas.filter((a) => a.leyline === '大霊地');
  big.slice(1).forEach((a) => { a.leyline = '中霊地'; });
  if (!areas.some((a) => LEYLINE[a.leyline].grade >= 2)) {
    const t = areas.find((a) => a.tags.includes('神社') || a.tags.includes('森')) || areas[0];
    t.leyline = '中霊地';
  }

  const edges = connectAreas(rng.fork('edges'), areas, { river, zoneAt });
  const map = indexEdges({ areas, byId: Object.fromEntries(areas.map((a) => [a.id, a])), edges });
  finalizeAreas(map, climate);

  const name = cityName(rng.fork('name'));
  const dir = rng.pick(DIRS);
  const archDesc = rng.pick(A.desc).replace('{dir}', dir);
  const features = [riverName ? `${riverName}川` : null, `${mountName}山`].filter(Boolean);
  map.stage = {
    name, archetype: arche.k, climate,
    desc: `${name}――${archDesc}。${features.length ? `${features.join('と')}を抱く。` : ''}${CLIMATES[climate].desc}`,
    river: riverName, mountain: mountName,
  };
  map.terrain = { cols, rows, grid, river };
  return map;
}
