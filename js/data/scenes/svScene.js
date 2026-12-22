// =============================================================
// scenes/svScene.js — 英霊シーンカード（状況×英霊の設定・作者 OK 12-16・英霊の描写 段階2）
//   時間帯の始まりに、条件に合えば出る。1日に1枚まで・同じカードは1回の聖杯戦争で1度だけ・主人公の英霊だけ。
//   条件に使う状況（facts）：
//     kind     terrain（好きな地形にいる）・weather（好きな天気）・fav（好物を見かける）・modern（現代のもの）・pray（祈りの場所）
//     terrain  mountain・forest・water・town・high・shrine・open・under ／ weather 晴天・月夜・霧・長雨・豪雪
//     favKnown 好物を主人公が知っている ／ pray shrine（寺社）・church（教会）
//     stage    舞台（今は japan だけ。海外の架空都市〔P6〕の気候・建造物のカードは、舞台ごとに足す）
//   差し込む言葉：{who} 主人公 ／ {servant} 英霊 ／ {loc} 場所 ／ {fav} 好物 ／ {era} 英霊の時代
// =============================================================
export const VARS = ['who', 'servant', 'loc', 'fav', 'era'];
const T = (t) => ({ kind: 'terrain', terrain: t });
const W = (w) => ({ kind: 'weather', weather: w });

export const CARDS = [
  // A. 好きな地形にいる
  { id: 'svs_terrain_mountain', priority: 10, conditions: T('mountain'), text: ['{servant}は、{loc}の稜線をしばらく見上げていた。', '山の風は、生きた時代と変わらないらしい。'] },
  { id: 'svs_terrain_forest', priority: 10, conditions: T('forest'), text: ['木々の間に入ると、{servant}の足取りが少しだけ軽くなった。', '土と葉の匂いを、確かめるように吸い込む。'] },
  { id: 'svs_terrain_water', priority: 10, conditions: T('water'), text: ['{servant}は水際に立ち、寄せては返す波を眺めていた。', 'その横顔は、どこか遠い海を見ているようだった。'] },
  { id: 'svs_terrain_town', priority: 10, conditions: T('town'), text: ['人いきれの中で、{servant}は妙に落ち着いて見えた。', '雑踏に紛れることに、慣れているらしい。'] },
  { id: 'svs_terrain_high', priority: 10, conditions: T('high'), text: ['{servant}は{loc}の一番高い所に立ち、街を見下ろした。', '見渡せる場所にいると、安心するらしい。'] },
  { id: 'svs_terrain_shrine', priority: 10, conditions: T('shrine'), text: ['{loc}の静けさの中で、{servant}は目を閉じた。', 'この空気は、肌に馴染むらしい。'] },
  { id: 'svs_terrain_open', priority: 10, conditions: T('open'), text: ['遮るもののない{loc}で、{servant}は大きく息をついた。', '広い場所でこそ、存分に力を振るえる。'] },
  { id: 'svs_terrain_under', priority: 10, conditions: T('under'), text: ['暗がりに降りると、{servant}の気配がすっと薄くなった。', '闇は、この英霊の味方らしい。'] },
  // B. 好きな天気
  { id: 'svs_weather_sun', priority: 10, conditions: W('晴天'), text: ['雲一つない空だった。', '{servant}は眩しそうに目を細め、どこか機嫌がよさそうに見えた。'] },
  { id: 'svs_weather_moon', priority: 10, conditions: W('月夜'), text: ['今夜は月が明るい。', '{servant}は窓辺に立ち、しばらく空を見上げていた。'] },
  { id: 'svs_weather_fog', priority: 10, conditions: W('霧'), text: ['街が、白い霧に沈んでいる。', '{servant}は、その霧を懐かしむように、ゆっくりと歩いた。'] },
  { id: 'svs_weather_rain', priority: 10, conditions: W('長雨'), text: ['雨は、朝から止まない。', '{servant}は軒下で雨音を聞きながら、珍しく穏やかな顔をしていた。'] },
  { id: 'svs_weather_snow', priority: 10, conditions: W('豪雪'), text: ['街が、一面の雪に覆われた。', '{servant}は雪を踏みしめ、その音を確かめるように何歩か歩いた。'] },
  // C. 好物を見かける（知らない時は、好物だとは言わない）
  { id: 'svs_fav_known', priority: 11, conditions: { kind: 'fav', favKnown: true }, text: ['{loc}の店先に、{fav}が並んでいた。', '{who}が目をやると、{servant}は素知らぬ顔でそっぽを向いた。'] },
  { id: 'svs_fav', priority: 10, conditions: { kind: 'fav' }, text: ['{loc}の店先に、{fav}が並んでいた。', '{servant}の足が、ほんの一瞬だけ止まった。'] },
  // D. 現代のもの（はじめの三日間）
  { id: 'svs_modern_car', priority: 10, conditions: { kind: 'modern' }, text: ['{servant}は、走り去る車をしばらく目で追っていた。', '{era}の世に、馬より速く走る鉄の箱はなかった。'] },
  { id: 'svs_modern_light', priority: 10, conditions: { kind: 'modern' }, text: ['夜の街が、昼のように明るい。', '{servant}は街灯を見上げ、しばらく何も言わなかった。', '{era}の夜は、もっと暗かったはずだ。'] },
  { id: 'svs_modern_phone', priority: 10, conditions: { kind: 'modern' }, text: ['{who}の手の中で、電話が鳴った。', '{servant}は、その小さな板を、珍しい獣でも見るような目で見つめていた。'] },
  // E. 祈りの場所
  { id: 'svs_pray_church', priority: 10, conditions: { kind: 'pray', pray: 'church' }, text: ['{servant}は{loc}の扉の前で、短く十字を切った。', '誰に見せるためでもない、慣れた仕草だった。'] },
  { id: 'svs_pray_shrine', priority: 0, conditions: {}, text: ['{servant}は{loc}の前で足を止め、静かに手を合わせた。', '祈りの形は、時を経ても身体が覚えているらしい。'] },
];
