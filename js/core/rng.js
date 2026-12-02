// =============================================================
// rng.js — シード付き決定論的乱数（PRNG）
// 同じシード文字列からは、必ず同じ乱数列が出る。
// マップ生成・初期配置・戦闘判定・ログ抽選はすべてここを通す。
// =============================================================

/** 文字列 → 32bit 整数ハッシュ（xmur3） */
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/** 32bit シード → 0以上1未満の乱数を返す関数（mulberry32） */
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed) {
    this.seed = String(seed);
    this._next = mulberry32(xmur3(this.seed)());
    this.calls = 0; // 何回引いたか（検証用）
  }
  /** 0〜1 */
  float() { this.calls++; return this._next(); }
  /** min〜max の実数 */
  range(min, max) { return min + (max - min) * this.float(); }
  /** min〜max の整数（両端含む） */
  int(min, max) { return Math.floor(this.range(min, max + 1)); }
  /** 確率 p で true */
  chance(p) { return this.float() < p; }
  /** 配列から1つ */
  pick(arr) { return arr.length ? arr[Math.floor(this.float() * arr.length)] : undefined; }
  /**
   * 重み付き抽選。items の各要素の重みを weightFn で求める。
   * 重みが全部0なら undefined。
   */
  weighted(items, weightFn = (x) => x.w ?? 1) {
    const ws = items.map((x) => Math.max(0, weightFn(x)));
    const total = ws.reduce((a, b) => a + b, 0);
    if (total <= 0) return undefined;
    let r = this.float() * total;
    for (let i = 0; i < items.length; i++) {
      r -= ws[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }
  /** 配列をシャッフルした新しい配列 */
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.float() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  /** 用途別の子乱数（マップ用・戦闘用などを分けて、互いに影響させない） */
  fork(label) { return new RNG(`${this.seed}::${label}`); }
}

/** 新しいシード文字列を発行（ここだけは本物の乱数を使う） */
export function randomSeedString() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
