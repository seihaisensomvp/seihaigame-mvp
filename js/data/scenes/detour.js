// =============================================================
// scenes/detour.js — 日常の寄り道：英霊が現代の街で何かをする小さな場面（作者 OK 12-17）
//   聖杯戦争の追体験（作者 12-17）：日常と英霊のちぐはぐさを、省略せずに見せる。
//   静かな昼・夕・夜に、英霊と一緒にいる時、1日に1回くらい。今いる場所の種類と英霊の口調で選ぶ。
//   条件に使う状況（facts）：place コンビニ・公園・商店街・銭湯・川べり・境内・駅・図書館・ゲームセンター・ファミレス・自販機・港 ／ tone 武骨・尊大・軽薄・丁寧・狂気・他 ／ slot 昼・夕・夜
//   talk: true のカードは英霊が喋る（言葉を失った英霊には使わない）
//   差し込む言葉：{servant} 英霊 ／ {who} 主人公
// =============================================================
export const VARS = ['servant', 'who'];

const DAY = ['昼', '夕'];
export const CARDS = [
  // ---- コンビニ ----
  { id: 'detour_conv_bu', priority: 20, talk: true, conditions: { place: 'コンビニ', tone: '武骨' }, text: ['{servant}はコンビニの棚の前で、長いこと動かなかった。', '握り飯が、一つずつ透明な衣にくるまれて並んでいる。', '「……これを、誰が握ったのだ」。', '店員は、困ったように笑っていた。'] },
  { id: 'detour_conv_kei', priority: 20, talk: true, conditions: { place: 'コンビニ', tone: '軽薄', slot: '夜' }, text: ['深夜のコンビニで、{servant}は温めてもらった肉まんを両手で持っていた。', '「なあ、これ一晩中売ってんのか。この時代の連中、天下取れるぜ」。', '{who}は、レジの列の後ろで他人のふりをした。'] },
  { id: 'detour_conv_tei', priority: 20, conditions: { place: 'コンビニ', tone: '丁寧' }, text: ['{servant}は自動ドアの前で立ち止まり、開いた扉に小さく会釈をした。', '閉じて、また開く。', 'そのたびに会釈をする。', '{who}が手を引くまで、それは続いた。'] },
  // ---- 公園 ----
  { id: 'detour_park_bu', priority: 20, conditions: { place: '公園', tone: '武骨', slot: DAY }, text: ['公園の砂場で、子どもたちが棒きれを振り回していた。', '{servant}は黙って近づくと、一人の握りを直してやった。', 'それから半刻、{servant}は「師匠」と呼ばれ続けた。'] },
  { id: 'detour_park_son', priority: 20, talk: true, conditions: { place: '公園', tone: '尊大', slot: DAY }, text: ['ブランコに座った{servant}を、子どもたちが遠巻きに見ていた。', '「何だ。並ぶのか」。', '{servant}は不機嫌そうに立ち上がり、一番小さな子に席を譲った。', '背中を押してやる手つきは、思いのほか丁寧だった。'] },
  { id: 'detour_park_kyo', priority: 20, conditions: { place: '公園', tone: '狂気', slot: DAY }, text: ['公園のベンチで、{servant}はじっと動かずにいた。', 'その膝に、一羽の鳩がとまる。', 'また一羽。', '{who}が戻った時、{servant}は鳩に埋もれて、ひどく静かな顔をしていた。'] },
  // ---- どの口調でも ----
  { id: 'detour_bath', priority: 10, conditions: { place: '銭湯' }, text: ['番台の老婆は、{servant}の背の古傷を見ても何も言わなかった。', '湯から上がった{servant}は、腰に手を当てて瓶の牛乳を飲み干した。', '誰に教わったのかは、聞かないことにした。'] },
  { id: 'detour_river', priority: 10, conditions: { place: '川べり', slot: DAY }, text: ['川べりで、釣り人の老人が{servant}に竿を貸してくれた。', '{servant}は一刻、浮きを見つめ続け、一匹も釣れなかった。', '老人は「筋はいい」と言って笑った。'] },
  { id: 'detour_shrine', priority: 10, talk: true, conditions: { place: '境内', slot: DAY }, text: ['境内のおみくじを、{servant}は三度引いた。', '三度とも凶だった。', '「……この社の神とは、気が合わぬらしい」。', '{servant}は、凶のくじを丁寧に結んで帰った。'] },
  // ---- 広げた分（作者 OK 12-17） ----
  { id: 'detour_conv_son', priority: 20, talk: true, conditions: { place: 'コンビニ', tone: '尊大' }, text: ['レジで「ポイントカードはお持ちですか」と聞かれ、{servant}は胸を張った。', '「持たぬ。そのような札、必要としたこともない」。', '店員は、黙って袋に品物を詰めた。'] },
  { id: 'detour_conv_kyo', priority: 20, conditions: { place: 'コンビニ', tone: '狂気', slot: '夜' }, text: ['深夜のコンビニの明かりに、{servant}は虫のように吸い寄せられていった。', 'ガラスに額を押しつけ、じっと中を見ている。', '店員と目が合った。', '{who}は、急いで{servant}の腕を引いた。'] },
  { id: 'detour_conv_oden', priority: 10, conditions: { place: 'コンビニ' }, text: ['{servant}が、おでんの鍋をのぞきこんでいた。', '湯気の向こうで、卵と大根が静かに揺れている。', '{servant}は、それを戦の陣立てのように、しばらく真剣に見比べていた。'] },
  { id: 'detour_park_kei', priority: 20, talk: true, conditions: { place: '公園', tone: '軽薄', slot: DAY }, text: ['少年の投げた球が、{servant}の方へ逸れた。', '{servant}は片手で受け止め、山なりに投げ返す。', '「いい肩してるぜ、坊主」。', '少年は、それから何度も{servant}に球を投げてきた。'] },
  { id: 'detour_park_tei', priority: 20, conditions: { place: '公園', tone: '丁寧', slot: DAY }, text: ['迷子の女の子が、公園の真ん中で泣いていた。', '{servant}はしゃがんで目の高さを合わせ、母親が見つかるまで、ずっと手を握っていた。', '別れ際、女の子は{servant}に飴を一つくれた。'] },
  { id: 'detour_park_kyo2', priority: 20, conditions: { place: '公園', tone: '狂気', slot: DAY }, text: ['砂場に、{servant}が大きな山を作っていた。', '子どもたちが、遠巻きにそれを見ている。', 'やがて一人が、そっと小さなバケツを差し出した。'] },
  { id: 'detour_park_pigeon', priority: 10, conditions: { place: '公園', slot: '夕' }, text: ['鳩に餌をやる老人の隣に、{servant}が腰を下ろしていた。', '二人とも、何も話さない。', '日が沈むまで、ただ並んで鳩を見ていた。'] },
  { id: 'detour_mkt_bu', priority: 20, conditions: { place: '商店街', tone: '武骨', slot: DAY }, text: ['肉屋の店先で、揚げたてのコロッケが売られていた。', '{servant}は一つ買い、熱さに顔をしかめながら、黙って食べきった。', 'それから、もう一つ買った。'] },
  { id: 'detour_mkt_kei', priority: 20, talk: true, conditions: { place: '商店街', tone: '軽薄', slot: DAY }, text: ['福引のガラガラを、{servant}は勢いよく回した。', '出てきたのは白い玉、ポケットティッシュ一つ。', '「……この時代の博打は、渋いぜ」。'] },
  { id: 'detour_mkt_tei', priority: 20, conditions: { place: '商店街', tone: '丁寧', slot: '夕' }, text: ['閉店間際の花屋で、{servant}は売れ残りの花を一輪買った。', '宿に戻ると、それを水を張ったコップに挿して、窓辺に置いた。'] },
  { id: 'detour_mkt_sweet', priority: 10, talk: true, conditions: { place: '商店街', slot: DAY }, text: ['和菓子屋で、{servant}が試食の羊羹を一切れつまんだ。', '店の主人が、どこから来たのかと尋ねる。', '{servant}は少し考えてから、「遠いところだ」とだけ答えた。'] },
  { id: 'detour_train', priority: 10, talk: true, conditions: { place: '駅' }, text: ['電車の窓に、{servant}は額がつくほど顔を寄せていた。', '景色が、矢のように後ろへ流れていく。', '「……馬よりも速い」。', '降りる駅を、危うく乗り過ごすところだった。'] },
  { id: 'detour_train_bu', priority: 20, conditions: { place: '駅', tone: '武骨' }, text: ['満員の電車で、{servant}は吊り革に掴まったまま、微動だにしなかった。', '揺れても、押されても、少しも傾かない。', 'まわりの乗客が、不思議そうにその足元を見ていた。'] },
  { id: 'detour_library', priority: 10, talk: true, conditions: { place: '図書館', slot: DAY }, text: ['図書館の棚で、{servant}は自分の生きた時代の本を見つけた。', 'ページをめくる手が、途中で止まる。', '「……ここは、違う」。', '小さく呟いて、{servant}は本を棚に戻した。'] },
  { id: 'detour_arcade_kei', priority: 20, conditions: { place: 'ゲームセンター', tone: '軽薄' }, text: ['クレーンゲームに、{servant}は硬貨を次々と入れた。', '七度目で、ようやく小さなぬいぐるみが落ちてくる。', '{servant}はそれを、なぜか{who}に押しつけた。'] },
  { id: 'detour_arcade_son', priority: 20, conditions: { place: 'ゲームセンター', tone: '尊大' }, text: ['太鼓のゲームの前で、{servant}は腕を組んで子どもの演奏を見ていた。', '番が回ってくると、無言でバチを取る。', '終わった時、後ろには小さな人だかりができていた。'] },
  { id: 'detour_family', priority: 10, conditions: { place: 'ファミレス' }, text: ['ドリンクバーで、{servant}は全部の飲み物を少しずつ混ぜた。', '一口飲んで、黙ってグラスを置く。', '{who}は、何も言わずに新しいグラスを渡した。'] },
  { id: 'detour_vending', priority: 10, talk: true, conditions: { place: '自販機' }, text: ['自動販売機で、{servant}は温かい缶と冷たい缶を一つずつ買った。', '両手に持って、しばらく見比べている。', '「同じ箱から、熱いものと冷たいものが出てくるのか」。'] },
  { id: 'detour_bath_kei', priority: 20, conditions: { place: '銭湯', tone: '軽薄' }, text: ['銭湯の湯船で、{servant}は隣の老人とすっかり打ち解けていた。', '湯から上がる頃には、明日の将棋の約束まで取りつけていた。'] },
  { id: 'detour_river_stone', priority: 10, conditions: { place: '川べり', slot: DAY }, text: ['川べりで、{servant}は小石を拾っては水面に投げていた。', '石は三度、四度と跳ねて、向こう岸の近くまで届く。', '見ていた子どもたちが、やり方を教えてくれとせがんだ。'] },
  { id: 'detour_shrine_night', priority: 10, conditions: { place: '境内', slot: '夜' }, text: ['夜の境内で、{servant}は賽銭箱の前に長く立っていた。', '何を願ったのか、{who}は聞かなかった。', '帰り道、{servant}はいつもより少しだけ口数が少なかった。'] },
  { id: 'detour_port', priority: 10, talk: true, conditions: { place: '港', slot: DAY }, text: ['港の岸壁で、{servant}は大きな貨物船を見上げていた。', '「あれが、海を渡るのか。帆もないのに」。', '船が汽笛を鳴らすと、{servant}は思わず身構えた。'] },
  // ---- 受け皿（商店街） ----
  { id: 'detour_market', priority: 0, conditions: {}, text: ['八百屋の主人が、{servant}に大根を一本おまけしてくれた。', '{servant}はそれを、剣でも授かったように両手で受け取った。', '帰り道、{who}は何度か笑いをこらえた。'] },
];
