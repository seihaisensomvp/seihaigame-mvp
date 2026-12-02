// =============================================================
// geo.js — 舞台（街）のランダム生成に使う表
//   都市の骨格（アーキタイプ）・地形の帯（ゾーン）・区画タイプ・接続（道）の種類・
//   気候・地名の部品・見晴らし。数字を変えれば生成される街の傾向が変わる。
// =============================================================

/** 地形の帯（ゾーン）：地図の背景色と地理タグ */
export const ZONES = {
  sea: { label: '海', color: '#16325a', geo: '海' },
  coast: { label: '海岸', color: '#24456e', geo: '海岸' },
  river: { label: '河川', color: '#2b5a8a', geo: '河川' },
  lake: { label: '湖沼', color: '#1d4a78', geo: '湖沼' },
  mountain: { label: '山地', color: '#3a3328', geo: '山地' },
  forest: { label: '森林', color: '#1f3326', geo: '森林' },
  urban: { label: '市街', color: '#2f2a3a', geo: '市街' },
  suburb: { label: '郊外', color: '#252a34', geo: '郊外' },
  industrial: { label: '工業地帯', color: '#33302a', geo: '工業地帯' },
  plain: { label: '平野', color: '#23302a', geo: '平野' },
};

/**
 * 都市の骨格。zoneAt(x, y, n, p) は 0〜1 の座標とノイズ n、骨格ごとのパラメータ p からゾーンを返す。
 * params(rng) で骨格の揺らぎ（海岸線の高さ・川の位置など）を決める → 同じ骨格でも毎回違う地形になる。
 * river(p) は川の折れ線（無ければ null）。
 */
export const ARCHETYPES = {
  港湾都市: {
    w: 3,
    desc: ['{dir}に海を臨み、背後に霊山を抱えた港湾都市', '古くから外つ国の船が出入りしてきた港町'],
    climate: { 霧: 3, 長雨: 2, 晴天: 2, 月夜: 1, 猛暑: 1 },
    params: (rng) => ({ seaY: rng.range(0.74, 0.84), mtY: rng.range(0.14, 0.24), rx: rng.range(0.35, 0.65), cx: rng.range(0.4, 0.6), ind: rng.chance(0.5) ? 'east' : 'west' }),
    river: (p) => [[p.rx - 0.05, 0], [p.rx + 0.03, 0.3], [p.rx - 0.04, 0.55], [p.rx + 0.02, p.seaY + 0.05]],
    zoneAt: (x, y, n, p) => {
      if (y > p.seaY + n * 0.05) return 'sea';
      if (y > p.seaY - 0.1 + n * 0.04) return 'coast';
      if (y < p.mtY + n * 0.06) return 'mountain';
      if (y < p.mtY + 0.14 + n * 0.05) return 'forest';
      if ((p.ind === 'east' ? x > 0.74 : x < 0.26) && y > 0.45) return 'industrial';
      if (Math.hypot(x - p.cx, y - 0.52) < 0.22 + n * 0.04) return 'urban';
      return 'suburb';
    },
  },
  山間の盆地: {
    w: 2,
    desc: ['四方を山に囲まれた盆地の街', '霊山の懐に抱かれた、古い信仰の残る盆地'],
    climate: { 豪雪: 3, 霧: 2, 月夜: 2, 晴天: 1 },
    params: (rng) => ({ cx: rng.range(0.42, 0.58), cy: rng.range(0.45, 0.58), r: rng.range(0.36, 0.44), ry: rng.range(0.3, 0.6) }),
    river: (p) => [[0, p.ry], [0.3, p.ry + 0.05], [0.6, p.ry - 0.05], [1, p.ry + 0.03]],
    zoneAt: (x, y, n, p) => {
      const d = Math.hypot((x - p.cx) * 0.9, y - p.cy);
      if (d > p.r + n * 0.05) return 'mountain';
      if (d > p.r - 0.09 + n * 0.04) return 'forest';
      if (d < 0.15 + n * 0.03) return 'urban';
      if (y > p.cy + 0.12) return 'plain';
      return 'suburb';
    },
  },
  川沿いの城下町: {
    w: 3,
    desc: ['大河のほとりに築かれた城下町', '川筋に沿って古い町並みと新市街が連なる街'],
    climate: { 長雨: 3, 霧: 2, 晴天: 2, 猛暑: 2, 月夜: 1 },
    params: (rng) => ({ a: rng.range(-0.25, 0.25), b: rng.range(0.4, 0.6), mtCorner: rng.pick(['nw', 'ne']) }),
    river: (p) => [[0, p.b - p.a * 0.5], [0.33, p.b - p.a * 0.15 + 0.04], [0.66, p.b + p.a * 0.15 - 0.04], [1, p.b + p.a * 0.5]],
    zoneAt: (x, y, n, p) => {
      const ry = p.b + p.a * (x - 0.5);
      if (p.mtCorner === 'nw' ? (x + y < 0.42 + n * 0.08) : ((1 - x) + y < 0.42 + n * 0.08)) return 'mountain';
      if (p.mtCorner === 'nw' ? (x + y < 0.58 + n * 0.06) : ((1 - x) + y < 0.58 + n * 0.06)) return 'forest';
      if (Math.abs(y - ry) < 0.2 + n * 0.04) return x > 0.7 ? 'industrial' : 'urban';
      if (y > ry + 0.3) return 'plain';
      return 'suburb';
    },
  },
  島の町: {
    w: 1.5,
    desc: ['本土から切り離された小さな島の町', '霧の海に浮かぶ、古い祭祀の残る島'],
    climate: { 霧: 3, 晴天: 2, 月夜: 2, 長雨: 1 },
    params: (rng) => ({ cx: rng.range(0.45, 0.55), cy: rng.range(0.45, 0.55), rx: rng.range(0.36, 0.44), ry: rng.range(0.32, 0.4), mt: [rng.range(0.4, 0.6), rng.range(0.3, 0.45)] }),
    river: () => null,
    zoneAt: (x, y, n, p) => {
      const e = ((x - p.cx) / p.rx) ** 2 + ((y - p.cy) / p.ry) ** 2;
      if (e > 1 + n * 0.12) return 'sea';
      if (e > 0.72 + n * 0.08) return 'coast';
      if (Math.hypot(x - p.mt[0], y - p.mt[1]) < 0.12 + n * 0.03) return 'mountain';
      if (Math.hypot(x - p.mt[0], y - p.mt[1]) < 0.2 + n * 0.03) return 'forest';
      if (y > p.cy + 0.05) return 'urban';
      return 'suburb';
    },
  },
  湖畔の古都: {
    w: 2,
    desc: ['鏡のような湖のほとりに栄えた古都', '湖に沈んだ伝説を抱える、静かな古い都'],
    climate: { 霧: 3, 月夜: 3, 豪雪: 1, 晴天: 1 },
    params: (rng) => ({ lx: rng.range(0.25, 0.4), ly: rng.range(0.4, 0.6), lr: rng.range(0.1, 0.14), mtY: rng.range(0.12, 0.2) }),
    river: (p) => [[p.lx + p.lr * 0.7, p.ly], [0.6, p.ly + 0.08], [0.8, p.ly + 0.2], [1, p.ly + 0.25]],
    zoneAt: (x, y, n, p) => {
      const d = Math.hypot(x - p.lx, y - p.ly);
      if (d < p.lr + n * 0.02) return 'lake';
      if (d < p.lr + 0.12 + n * 0.03) return 'forest';
      if (y < p.mtY + n * 0.05) return 'mountain';
      if (x > 0.6 && Math.abs(y - 0.5) < 0.22 + n * 0.04) return 'urban';
      if (x > 0.75 && y > 0.7) return 'industrial';
      return 'suburb';
    },
  },
};

/**
 * 区画タイプ：どのゾーンに出るか・タグ・霊地の格の範囲・名前の型・出やすさ・最大数
 * {名} には地名の部品が入る。
 */
export const AREA_TYPES = {
  港湾倉庫街: { zones: ['coast'], tags: ['港湾', '水辺', '路地'], ley: ['通常', '小霊地'], names: ['{名}港の倉庫街', '{名}埠頭'], w: 3, max: 1 },
  臨海公園: { zones: ['coast'], tags: ['開けた場所', '水辺'], ley: ['通常', '通常'], names: ['{名}臨海公園', '{名}浜'], w: 2, max: 1 },
  岬の灯台: { zones: ['coast'], tags: ['高所', '開けた場所', '水辺'], ley: ['通常', '中霊地'], names: ['{名}岬の灯台'], w: 1.5, max: 1 },
  漁村: { zones: ['coast'], tags: ['水辺', '路地'], ley: ['通常', '小霊地'], names: ['{名}の漁村', '{名}浦'], w: 1.5, max: 1 },
  河川敷: { zones: ['river', 'plain', 'suburb'], tags: ['水辺', '開けた場所'], ley: ['通常', '通常'], names: ['{名}川の河川敷'], w: 2, max: 1, needRiver: true },
  大橋: { zones: ['river', 'urban', 'suburb'], tags: ['開けた場所', '水辺', '高所'], ley: ['通常', '通常'], names: ['{名}大橋'], w: 2, max: 1, needRiver: true },
  地下水道: { zones: ['river', 'urban', 'industrial'], tags: ['地下', '水辺'], ley: ['小霊地', '小霊地'], names: ['{名}地下水道', '旧{名}暗渠'], w: 1.5, max: 1 },
  駅前: { zones: ['urban'], tags: ['市街地', '開けた場所'], ley: ['通常', '通常'], names: ['{名}駅前', '{名}中央通り'], w: 3, max: 1 },
  裏路地: { zones: ['urban', 'suburb'], tags: ['路地', '市街地'], ley: ['通常', '通常'], names: ['{名}の裏路地', '{名}横丁'], w: 3, max: 2 },
  高層ビル: { zones: ['urban'], tags: ['市街地', '高所'], ley: ['通常', '小霊地'], names: ['{名}タワー', '{名}ビル屋上'], w: 1.5, max: 1 },
  学園: { zones: ['urban', 'suburb'], tags: ['学園', '市街地'], ley: ['通常', '小霊地'], names: ['私立{名}学園', '{名}高校'], w: 2, max: 1 },
  図書館: { zones: ['urban', 'suburb'], tags: ['市街地'], ley: ['通常', '小霊地'], names: ['{名}市立図書館', '{名}郷土資料館'], w: 2, max: 1 },
  教会: { zones: ['urban', 'suburb'], tags: ['市街地', '高所'], ley: ['小霊地', '中霊地'], names: ['{名}の丘の教会'], w: 2, max: 1 },
  洋館: { zones: ['suburb', 'forest'], tags: ['市街地', '高所'], ley: ['小霊地', '小霊地'], names: ['{名}の洋館', '{名}邸'], w: 2, max: 1 },
  住宅街: { zones: ['suburb'], tags: ['市街地', '路地'], ley: ['通常', '通常'], names: ['{名}台の住宅街'], w: 2, max: 2 },
  廃工場: { zones: ['industrial'], tags: ['廃墟', '開けた場所'], ley: ['通常', '小霊地'], names: ['旧{名}製鉄所跡', '{名}の廃工場'], w: 3, max: 1 },
  廃病院: { zones: ['suburb', 'industrial', 'forest'], tags: ['廃墟', '地下'], ley: ['小霊地', '中霊地'], names: ['{名}廃病院'], w: 1.5, max: 1 },
  神社: { zones: ['mountain', 'forest'], tags: ['森', '神社'], ley: ['中霊地', '大霊地'], names: ['{名}神社', '鎮守ノ{名}社'], w: 3, max: 1 },
  霊園: { zones: ['mountain', 'suburb', 'forest'], tags: ['霊園', '森', '高所'], ley: ['小霊地', '中霊地'], names: ['{名}霊園'], w: 2, max: 1 },
  山寺: { zones: ['mountain'], tags: ['森', '高所', '神社'], ley: ['中霊地', '大霊地'], names: ['{名}山の古寺'], w: 2, max: 1 },
  森: { zones: ['forest'], tags: ['森'], ley: ['通常', '小霊地'], names: ['{名}の森', '{名}の杜'], w: 2, max: 1 },
  湖畔: { zones: ['lake', 'forest'], tags: ['森', '水辺'], ley: ['小霊地', '大霊地'], names: ['{名}ヶ池', '{名}湖畔'], w: 2, max: 1 },
  鉱山跡: { zones: ['mountain'], tags: ['地下', '廃墟'], ley: ['小霊地', '中霊地'], names: ['{名}鉱山跡', '{名}の洞窟'], w: 1.5, max: 1 },
  城跡: { zones: ['suburb', 'mountain', 'plain'], tags: ['高所', '開けた場所', '廃墟'], ley: ['中霊地', '中霊地'], names: ['{名}城跡'], w: 1.5, max: 1 },
  田園: { zones: ['plain', 'suburb'], tags: ['開けた場所'], ley: ['通常', '通常'], names: ['{名}の田園'], w: 2, max: 1 },
};

/**
 * 接続（道）の種類
 * cost: 移動の重さ（経路探索） / reinforce: 援軍・途中参戦の来やすさ / hear: 剣戟の聞こえやすさ（見物）
 * escape: 撤退時に選ばれやすさ / color・dash: 地図の描き方
 */
export const EDGE_TYPES = {
  大通り: { cost: 1, reinforce: 1.3, hear: 1.2, escape: 0.8, color: '#6b7398', width: 3.5, dash: '' },
  道路: { cost: 1, reinforce: 1.0, hear: 1.0, escape: 1.0, color: '#4a5272', width: 2, dash: '' },
  路地: { cost: 1, reinforce: 0.9, hear: 0.8, escape: 1.3, color: '#5a4a6a', width: 1.5, dash: '3 3' },
  橋: { cost: 1, reinforce: 1.1, hear: 1.2, escape: 0.7, color: '#7fa6d8', width: 3, dash: '' },
  地下道: { cost: 1.3, reinforce: 0.8, hear: 0.4, escape: 1.5, color: '#6a5a3a', width: 2, dash: '1 4' },
  山道: { cost: 1.8, reinforce: 0.6, hear: 0.7, escape: 1.1, color: '#7a6a48', width: 1.5, dash: '6 3' },
  海沿いの道: { cost: 1.2, reinforce: 1.0, hear: 1.1, escape: 1.0, color: '#4f78a8', width: 2, dash: '' },
  海路: { cost: 2.5, reinforce: 0.3, hear: 0.6, escape: 0.8, color: '#3f6fa8', width: 1.5, dash: '8 6' },
  産業道路: { cost: 1.1, reinforce: 1.1, hear: 1.0, escape: 1.0, color: '#6a6250', width: 2.5, dash: '' },
};

/**
 * 気候（聖杯戦争の期間中の街の天候）
 * visibility: 見晴らし / ambush: 奇襲 / encounter: 遭遇率（day・night）/ regen: 魔力回復の倍率
 * traceLife: 痕跡の残る長さ / decay: 騒乱の静まりやすさ / retreat: 撤退成功率 / leyRegen: 霊地の回復
 */
export const CLIMATES = {
  霧: { label: '濃霧', visibility: -1, ambush: 0.1, encounter: { day: -0.05, night: -0.05 }, traceLife: 0, decay: 0, retreat: 0.1, desc: '昼も夜も、濃い霧が街を白く閉ざしている。' },
  豪雪: { label: '豪雪', visibility: -0.5, ambush: 0.05, encounter: { day: -0.05, night: -0.05 }, regen: 0.95, retreat: -0.1, traceLife: 1, desc: '記録的な大雪。足跡も血痕も、雪がすべてを覆い隠す――そして春まで残す。' },
  長雨: { label: '長雨', visibility: -0.5, encounter: { day: -0.03, night: 0 }, traceLife: -1, decay: 0.25, desc: '降りやまない雨が、戦いの痕跡を洗い流していく。' },
  猛暑: { label: '猛暑', visibility: 0.5, encounter: { day: -0.05, night: 0.05 }, regen: 0.9, desc: '夜になっても熱が引かない。人々は眠れず、街は深夜までざわついている。' },
  晴天: { label: '晴天', visibility: 0.5, encounter: { day: 0.03, night: 0 }, desc: '雲ひとつない空。昼の光は神秘を暴き、夜は星がよく見える。' },
  月夜: { label: '冴えた月夜', visibility: 0.5, encounter: { day: 0, night: 0.05 }, leyRegen: 1, desc: '満ちていく月が、毎夜、街の霊脈を静かに昂らせている。' },
};

/** 見晴らし（タグごとの加減。高いほど戦いが目立つ） */
export const VISIBILITY = { 開けた場所: 2, 高所: 1, 水辺: 0.5, 市街地: 0.5, 港湾: 0, 学園: 0, 神社: 0, 霊園: 0, 廃墟: -0.5, 森: -1, 路地: -1, 地下: -2 };

/** 地名の部品（{名}に入る二字・三字の語） */
export const PLACE_PARTS = [
  '白鷺', '鴉羽', '月見', '宵宮', '鳴神', '霧生', '緋森', '蒼浦', '鏡池', '狐塚', '柊', '桐生', '鷹取', '千鳥', '夕凪', '水無瀬',
  '朧', '夜刀', '紅葉', '雪代', '天鼓', '星降', '常磐', '藤波', '黒瀬', '朱雀', '玄武', '鈴鳴', '花守', '石動', '神楽', '七瀬',
];
/** 市の名前の前半・後半 */
export const CITY_HEAD = ['朧', '宵', '鴉', '緋', '蒼', '霧', '月', '鳴', '深', '白', '夜', '黄昏', '常夜', '暁', '朱', '鈴'];
export const CITY_TAIL = ['坂', 'ヶ原', '宮', '沢', '見', '浦', '崎', '森', '野', '瀬', '津', '岡'];
export const CITY_SUFFIX = ['市', '市', '町'];
/** 方角 */
export const DIRS = ['南', '東', '西', '北'];
