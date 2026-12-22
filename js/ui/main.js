// =============================================================
// main.js — 画面（DOM）とコアエンジンをつなぐ係
// ここ以外のファイルは DOM を触らない。
// =============================================================
import { parseSettings, applyPatches } from '../core/parser.js';
import { SERVANT_PATCHES, PATCH_MARK } from '../data/servantPatches.js';
import { askConfirm, showText } from './dialog.js';
import { createGame, stepPhase, stepTurn, stepTurns, resolveDecision, executeDecision, decisionStatus, decisionTargets, setDestination, servantTalk, hasClue } from './journal.js';
import { CHAT_RULES } from '../data/chat.js';
import { isSpecialPolicyAllowed } from '../core/decisions.js';
import { GLOSSARY } from '../data/glossary.js';
import { openCharmake, bindCharmake } from './charmake.js';
import { bindServantForm } from './servantForm.js';
import { bindArcana, arcanaDebugHtml } from './arcanaUi.js';
import { drawArcana } from '../core/arcana.js';
import { ARCANA_FX } from '../data/arcana.js';
import { ARTS } from '../data/arts.js';
import { updateRecords, recordsHtml, guideHtml, dexNumbers, dexLevel, setDexFilter } from './records.js';
import { openSheet } from './statusSheet.js';
import { bindSaveUi, autoSave, loadDirect, saveInfo } from './saveUi.js';
import { bindFeedback } from './feedback.js';
import { showSynopsis, showEndRecap, bindRecap } from './recap.js';
import { recommendDecisions } from '../core/guide.js';
import { groupOf } from '../core/decisions.js';
import { randomSeedString, RNG } from '../core/rng.js';
import { openTutorial, openBasics } from './tutorial.js';
import { TITLE_CHARMAKE_VOICE } from '../data/tutorial.js';
import { loadVets, vetText, recordWar, removeVet, vetListHtml } from './veterans.js';
import { POLICIES, PLAYBACK_SPEEDS, PHASE } from '../data/rules.js';
import { strategyLabel, fitsStrategy } from '../core/strategy.js';
import { bindMemo } from './memo.js';
import { randomizeNpcMasters, limitWarSize } from '../core/npcgen.js';
import { randomOverseer } from '../core/overseer.js';
import { SAMPLE_SERVANTS, SAMPLE_MASTERS, SAMPLE_LOCATIONS, SAMPLE_JSON } from '../data/sampleData.js';
import * as V from './views.js';
import { renderChangelog } from './changelog.js';
document.documentElement.lang = 'ja'; // 公開ページでも日本語として表示（漢字が中国語の字形にならないように）

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'seihai-mvp-v1';

// ---------- 保存（localStorage。使えない環境でも動くように try/catch） ----------
function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch { return {}; }
}
function saveStore(patch) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ ...loadStore(), ...patch })); } catch { /* 保存できなくても続行 */ }
}

// ---------- アプリの状態 ----------
const app = {
  state: null,    // ゲーム状態（engine が管理）
  data: null,     // テキストから変換したゲームデータ
  opt: { stats: true, logDetail: false, mapDetail: false, spoiler: false, instantMulti: true, noFlavor: false, autoDecide: false, pauseSlot: true, glossary: true, cutin: true, miseba: true, foldDaily: false, keyOnly: true },
  slotPaused: false, // 時間帯の終わりで止まっている
  diplomacy: '都度選ぶ',
  policy: '自動',
  textSize: 'ふつう',
  classic: false, // メイン画面：true＝クラシック（以前の形）／false＝シンプル
  life: '自動',      // 生活：自動／専念／日常優先
  battle: '都度指示する', // 戦闘：自動／都度指示する（2026-12-05 作者の決定：既定は都度指示する）
  difficulty: '普通',
  seenSig: {},       // タブごとに「最後に見た時の情報」（変わったらタブを光らせる）
  pairing: null,     // 検証用：マスターID → サーヴァントID（null なら初期値）
  starter: null,     // 「タップするとスタート」の英霊：{ servantId, exclude }（初回はチュートリアルで選ぶ・2回目からはランダム。docs/TUTORIAL_PLAN.md）
  starterPm: null,   // その英霊と組む主人公のマスターID
  npcMode: 'ランダム', // NPCのマスター：ランダム（毎回ちがう人物）／開発版（固定の見本のマスター）
  warSize: '7',      // 1回の聖杯戦争に出る英霊の数（主人公を含む）。'すべて' なら全員
  arcanaForce: [],   // 検証用：強制指定する大アルカナのID
  arcanaReveal: false, // ≡ メニューの「検証」で、今回のカードを見せる
  pairShuffle: 0,    // シャッフルした回数（同じシードでも、回数ごとに違う組み合わせ）
  encMode: '都度選ぶ', // 遭遇時：都度選ぶ／自動
  playerFactionId: null,
  // ログ再生（state.log の先頭から shown 件までを表示済みとする。残りが「キュー」）
  shown: 0,
  playing: false, // 再生中（ログを読み進め、尽きたら次のフェイズへ自動で進む）
  speed: '読書ペース',
  timer: null,
  unseen: 0,      // 上を読んでいる間に増えた新着の数
  sheet: null,    // 開いている引き出し
};

// ---------- テキスト → データ ----------
function buildData(seed = app.state?.seed || 'default') {
  const parts = [
    parseSettings($('txtServants').value, 'servant'),
    parseSettings($('txtMasters').value, 'master'),
    parseSettings($('txtLocations').value, 'location'),
    parseSettings($('txtJson').value, null),
  ];
  const data = { servants: [], masters: [], locations: [], companions: [], overseers: [], warnings: [], errors: [] };
  for (const p of parts) for (const k of Object.keys(data)) data[k].push(...(p[k] || []));
  // 同じIDは後から書いたもの（JSON）で上書き
  for (const k of ['servants', 'masters', 'locations', 'companions', 'overseers']) {
    const map = new Map(); data[k].forEach((x) => map.set(x.id, x)); data[k] = [...map.values()];
  }
  // 差分データ（P2）：設定テキストに差分が無い時（前に保存したテキスト）は、組み込みの差分を当てる。別の欄に書いた差分もここで
  const patches = [...($('txtServants').value.includes(PATCH_MARK) ? [] : parseSettings(SERVANT_PATCHES, 'servant').patches), ...parts.flatMap((p) => p.patches || [])];
  if (patches.length) applyPatches(data, patches, data.warnings);
  if (data.locations.length < 3) data.errors.push('ロケーションが3つ未満です（マップを作れません）');
  // 自作の主人公：選んだ英霊の元のマスターと入れ替えて参加
  if (app.custom?.on && app.custom.text) {
    const cm = parseSettings(app.custom.text, 'master').masters[0];
    if (cm) {
      data.masters = data.masters.filter((m) => m.id !== cm.id && m.servantId !== cm.servantId);
      data.masters.unshift(cm); app.customMasterId = cm.id;
    }
  } else app.customMasterId = null;
  // NPCのマスター：ランダム生成（開発版を選んだ時は見本のマスターのまま）
  if (app.npcMode !== '開発版') {
    const pm = app.customMasterId || data.masters.find((m) => m.servantId && !/^(なし|無し|none|-)$/i.test(m.servantId))?.id;
    const empress = drawArcana(seed, app.arcanaForce).ids.includes('empress'); // 大アルカナ「3 女帝」（シードだけで決まるので、ここで先に引く）
    app.starterPm = pm;
    randomizeNpcMasters(data, seed, pm, app.keepServants || [], [app.starter?.servantId || app.pairing?.[pm], app.reunionId, ...(app.starter?.exclude || [])].filter(Boolean), empress ? { femaleChance: ARCANA_FX.empress.femaleChance } : {});
    // 監督役もシードから作る（設定テキストで自分の監督役を書いた時は、それを使う）
    if (!data.overseers?.length || data.overseers[0].id === 'mido') data.overseers = [randomOverseer(seed)];
  }
  // 参加する英霊の数（既定は7騎）
  const pmw = app.customMasterId || data.masters.find((m) => m.servantId && !/^(なし|無し|none|-)$/i.test(m.servantId))?.id;
  limitWarSize(data, seed, app.warSize, pmw, app.keepServants || [], app.starter?.servantId || app.pairing?.[pmw] || app.reunionId || null);
  if (data.masters.length < 2) data.errors.push('マスターが2人未満です（聖杯戦争になりません）');
  return data;
}

/** タイトル画面に戻る：いまの続きをオートセーブしてから、ページを読み込み直す（タイトルの「つづきから」で再開できる） */
async function backToTitle() {
  const going = app.state && !app.state.over;
  if (!(await askConfirm(going ? 'タイトル画面に戻りますか？（いまの続きはオートセーブに保存され、タイトルの「つづきから」で再開できます）' : 'タイトル画面に戻りますか？', { ok: 'タイトルに戻る' }))) return;
  stopPlay();
  if (going && !autoSave({ quiet: true }) && !(await askConfirm('オートセーブができませんでした。タイトルに戻ると、ここまでの続きは残りません。それでも戻りますか？', { ok: '戻る' }))) return;
  location.reload();
}

/** 終わりの振り返り（1回だけ。結末のログを読み終えてから） */
function maybeEndRecap() {
  const s = app.state; if (!s?.over || queueLen() > 0 || s.pendingDecision) return;
  const key = `${s.seed}:${s.log.length}`; if (app.recapShown === key) return;
  if (!loadStore().cleared) saveStore({ cleared: true }); // 1周目が終わった（次にタイトルを開くと、キャラメイクを勧める）
  app.recapShown = key; showEndRecap(s); renderRecapVet(s);
}

// ---------- マスターの記録と引き継ぎ ----------
/** このマスターの元のテキスト（キャラメイク／引き継ぎ／開発版のマスター） */
function baseMasterText(s) {
  const me = s.factions.find((f) => f.id === s.playerId);
  if (app.custom?.on && app.custom.text) return app.custom.text;
  const blocks = $('txtMasters').value.split(/\n(?=\[マスター\])/);
  return blocks.find((b) => new RegExp(`^ID:\\s*${me.master.id}\\s*$`, 'm').test(b)) || '';
}
/** 終わりの振り返りに：記録する／記録を更新した／戦没 */
function renderRecapVet(s) {
  const box = $('recapVet'); box.innerHTML = '';
  const me = s.factions.find((f) => f.id === s.playerId); if (!me) return;
  const vet = me.master.veteran?.vetId;
  const done = (res) => {
    if (!res) return;
    box.innerHTML = res.lost ? `<p class="vet-note lost">${V.esc(res.rec.name)}は、聖杯戦争の中で命を落とした。記録は「戦没」として残る。</p>`
      : `<p class="vet-note">${V.esc(res.rec.name)}を記録した（聖杯戦争 ${res.rec.wars}回）。タイトル画面の「記録したマスターで始める」から、次の聖杯戦争に連れて行ける。</p>`;
    s.vetRecorded = true; refreshTitleVets();
  };
  if (s.vetRecorded) return;
  if (!me.masterAlive) { if (vet) done(recordWar(s, baseMasterText(s))); return; }
  if (vet) { done(recordWar(s, baseMasterText(s))); return; } // 引き継いだマスターは、自動で記録を更新
  box.innerHTML = `<p class="hint">${V.esc(me.master.name)}は聖杯戦争を生き延びた。成長・持ち物・記憶を持って、次の聖杯戦争に連れて行ける（お金は持ち越せない）。</p><div class="pairing-btns"><button id="btnVetRecord" class="primary">このマスターを記録する</button></div>`;
  $('btnVetRecord').addEventListener('click', () => done(recordWar(s, baseMasterText(s))));
}
function refreshTitleVets() { $('btnTitleVets').hidden = !loadVets().length; }
/** 記録したマスターで始める：前の英霊と再会するか（絆が高いほど・恋人なら起きやすい）は、ここで決める */
function startVeteran(id) {
  const rec = loadVets().find((r) => r.id === id); if (!rec || rec.status === 'lost') return;
  const seed = randomSeedString(); const rng = new RNG(`reunion::${seed}`);
  app.custom = { on: true, text: vetText(rec) }; saveStore({ custom: app.custom });
  app.reunionId = null; app.keepServants = []; app.starter = null;
  const P = rec.prev;
  const exists = P?.id && buildData(seed).servants.some((x) => x.id === P.id);
  if (exists) {
    const ch = 0.3 + (P.bond >= 70 ? 0.2 : 0) + (P.lover ? 0.2 : 0);
    if (rng.chance(ch)) app.reunionId = P.id; else if (rng.chance(0.5)) app.keepServants = [P.id]; // 再会できなくても、敵として出会うことがある
  }
  $('vetModal').hidden = true; $('titleScreen').hidden = true;
  app.playerFactionId = null; newGame(seed);
  if (!loadStore().difficulty) $('diffModal').hidden = false;
  showTab('battle'); renderCustomInfo();
}
// ---------- 「タップするとスタート」の英霊（docs/TUTORIAL_PLAN.md） ----------
/** 初めて：天の声のチュートリアル（3騎から1騎を選ぶ。選ばれなかった2騎は、その回に出ない） */
function startTutorial() {
  const d = app.data || buildData();
  openTutorial({
    servants: d.servants,
    masterName: d.masters.find((m) => m.id === app.starterPm)?.name || d.masters[0]?.name,
    diffHtml: document.querySelector('#diffModal .dec-options')?.innerHTML || '',
    onFinish: ({ servantId, exclude, difficulty }) => {
      if (difficulty) { app.difficulty = difficulty; $('difficultySelect').value = difficulty; saveStore({ difficulty }); }
      saveStore({ tutorialDone: true });
      $('titleScreen').hidden = true; $('diffModal').hidden = true;
      app.starter = servantId ? { servantId, exclude } : null;
      app.playerFactionId = null; newGame(randomSeedString());
      showTab('battle');
    },
  });
}
/** 2回目から：英霊は毎回ランダム（ルーラーは選ばない。キャラメイクの「縁に任せる」と同じ） */
function quickStart() {
  const seed = randomSeedString();
  const pool = (app.data?.servants || []).filter((x) => x.status !== 'はぐれ' && x.class !== 'ルーラー');
  app.starter = pool.length ? { servantId: new RNG(`starter::${seed}`).pick(pool).id, exclude: [] } : null;
  app.playerFactionId = null; newGame(seed);
  if (!loadStore().difficulty) $('diffModal').hidden = false; else startPlay();
  showTab('battle');
}
/** 1周目の後、タイトル画面でキャラメイクを勧める（キャラメイクで一度始めるまで） */
function showTitleVoice() {
  const s = loadStore(); const v = $('titleVoice'); if (!v) return;
  const on = !!(s.cleared && !s.charmakeDone);
  v.hidden = !on; if (on) v.querySelector('p').textContent = TITLE_CHARMAKE_VOICE;
  $('btnTitleCharmake').classList.toggle('recommend', on);
}
/** もう戦いに加われない時：結末まで一気に進める */
function fastToEnd() {
  if (!app.state || app.state.over) return;
  stopPlay();
  if (queueLen() > 0) revealAll();
  let guard = 0;
  while (!app.state.over && guard++ < 40) {
    stepTurns(app.state, 5, { ...inputOf(), autoDecide: true });
    while (app.state.pendingDecision) resolveDecision(app.state, app.state.pendingDecision.options[0].key);
  }
  autoSave(); revealAll(); maybeEndRecap();
}

/** ロードした状態を画面に反映する */
function applyLoaded(r) {
  stopPlay();
  const u = r.ui || {};
  app.data = r.data; app.state = r.state;
  for (const k of ['policy', 'life', 'battle', 'encMode', 'diplomacy', 'difficulty', 'pairing']) if (u[k] !== undefined && u[k] !== null) app[k] = u[k];
  app.playerFactionId = r.state.playerId;
  app.memo?.sync(); // ロードした聖杯戦争のメモに切り替える
  app.decSeen = null;
  $('lifeSelect').value = app.life; $('battleSelect').value = app.battle; $('encSelect').value = app.encMode; $('diploSelect').value = app.diplomacy;
  app.seenSig = {}; app.autoSavedLen = r.state.log.length;
  app.shown = r.state.log.length; // ロード時点までのログは既読として全部表示
  $('seedInput').value = r.state.seed;
  renderAll(); renderLogFull(true);
  const lv = $('logView'); lv.scrollTop = lv.scrollHeight;
  showTab('battle');
  if (r.state.pendingDecision) maybeShowDecision(); else showSynopsis(r.state); // 前回までのあらすじ
}

function newGame(seed) {
  seed ||= randomSeedString(); // NPCのマスターはシードから作るので、先に決める
  const data = buildData(seed);
  app.data = data;
  if (data.errors.length) {
    $('parseResult').innerHTML = V.parseResultHtml(data);
    $('statusLine').innerHTML = '<span class="over">設定にエラーがあります。「設定テキスト」タブの赤字を確認してください。</span>';
    return;
  }
  stopPlay();
  app.state = createGame(data, {
    seed,
    balance: $('balanceSelect').value,
    areaCount: $('areaCountSelect').value ? Number($('areaCountSelect').value) : undefined,
    mapMode: $('mapModeSelect').value,
    difficulty: app.difficulty,
    pairing: app.starter?.servantId && app.starterPm ? { ...(app.pairing || {}), [app.starterPm]: app.starter.servantId } // 「タップするとスタート」の英霊
      : app.reunionId && app.customMasterId ? { ...(app.pairing || {}), [app.customMasterId]: app.reunionId } : app.pairing, // 前の英霊との再会
    playerFactionId: app.playerFactionId,
    playerMasterId: app.customMasterId,
    arcanaForce: app.arcanaForce?.length ? app.arcanaForce : undefined, // 大アルカナの強制指定（検証用）
  });
  app.playerFactionId = app.state.playerId;
  app.seenSig = {};
  app.memo?.sync();
  app.decSeen = null; // おすすめの決断の「NEW」を数え直す
  app.shown = 0; // 開幕のログも1行ずつ再生する（タイトル画面を閉じたら自動で再生）
  $('seedInput').value = app.state.seed;
  saveStore({ seed: app.state.seed, balance: $('balanceSelect').value, areaCount: $('areaCountSelect').value, mapMode: $('mapModeSelect').value });
  $('parseResult').innerHTML = V.parseResultHtml(data, app.state.warnings);
  renderAll();
  maybeShowDecision();
  // タイトル画面・難易度選びが済んでいれば、開幕のログを自動で1行ずつ再生する
  if ($('titleScreen').hidden && $('diffModal').hidden) startPlay();
}

// ---------- 描画 ----------
const queueLen = () => (app.state ? app.state.log.length - app.shown : 0);

/** 日にち・時間帯と画面の色：いま読んでいる見出し（第1日・昼）に合わせる。区切りの記録を待つと、1つ前の時間帯のままになる */
function renderSlot(view, pending) {
  const s = app.state; let h = null;
  for (let i = app.shown - 1; i >= 0 && !h; i--) if (s.log[i].kind === 'header' && s.log[i].slot) h = s.log[i];
  const slot = h?.slot || view.slot || '朝';
  $('statusLine').innerHTML = V.statusLine(h ? { ...view, turn: h.turn, slot, phase: h.phase } : view, pending);
  document.documentElement.dataset.slot = slot; // style.css の data-slot
}

/** 陣営カード・マップ・状態行（表示済みログの最後の区切り時点で描く） */
function renderPanels() {
  const s = app.state; if (!s) return;
  const { view, pending } = V.displayStateOf(s, app.shown);
  renderSlot(view, pending);
  $('factionList').innerHTML = V.factionCards(view, app.opt);
  $('stageInfo').innerHTML = V.stageInfoHtml(view, app.opt);
  $('mapView').innerHTML = V.mapSvg(view, { ...app.opt, dest: s.playerDest });
  if (app.mapPick) $('areaInfo').innerHTML = V.areaInfoHtml(view, app.mapPick, app.opt);
  $('miniMap').innerHTML = V.mapSvg(view, { ...app.opt, dest: s.playerDest, mini: true });
  const dest = s.playerDest && s.map.byId[s.playerDest];
  const band = V.mapBand(view, s.playerDest);
  $('bandHere').dataset.kind = band.kind; $('bandHere').textContent = `◎ ${band.here}`; $('bandNear').innerHTML = band.near;
  $('destInfo').textContent = dest ? `移動先：${dest.name}（もう一度タップで解除）` : 'エリアをタップすると移動先に指定できます';
  $('mapDetail').innerHTML = app.opt.mapDetail ? V.mapDetailTable(view) : '';
  $('intelSheet').innerHTML = V.intelListHtml(view, app.opt);
  $('intelDebug').hidden = !app.opt.stats;
  $('intelDebug').innerHTML = V.intelDebugHtml(view, app.opt);
  $('relationDebug').hidden = !app.opt.stats;
  $('relationDebug').innerHTML = V.relationDebugHtml(view, app.opt) + V.actDebugHtml(view, app.opt) + V.wayDebugHtml(view, app.opt);
  $('policyDebug').hidden = !app.opt.stats;
  $('policyDebug').innerHTML = V.policyDebugHtml(view, app.opt);
  $('overseerInfo').innerHTML = V.overseerHtml(s, app.opt);
  $('arcanaDebug').innerHTML = arcanaDebugHtml(s, app.opt, app.arcanaReveal);
  renderDecisions();
  updateGlow(view);
}
/** タブごとの「中身の要点」。前に見た時と変わっていたらタブを光らせる */
function tabSigs(s) {
  const me = s.factions.find((f) => f.id === s.playerId); if (!me) return {};
  const o = s.overseer || {};
  return {
    factions: s.factions.map((f) => `${f.alive}${f.masterAlive}${s.pacts && Object.values(s.pacts).filter((p) => p.members.includes(f.id) && p.members.includes(me.id)).map((p) => p.type).join('')}${f.know ? f.know.fav.length + f.know.hate.length : ''}${s.seen?.[f.id] ? 's' : ''}${s.lover || ''}`).join('|'),
    _intel: Object.values(s.intel?.[me.id] || {}).map((r) => `${r.stage}${r.revealed}${(r.clues || []).length}`).join('|'),
    decisions: decisionStatus(app.state).filter((d) => d.available).map((d) => d.key).join('|'),
    map: `${o.bounty?.target || ''}${o.bountyCount}${o.warnings?.[me.id] || 0}${o.suspicion?.[me.id] || 0}${o.revealed}${o.dead}${o.coop}`,
  };
}
function updateGlow(view) {
  const sig = tabSigs(view); sig.factions = `${sig.factions}#${sig._intel}`; delete sig._intel;
  app.glow ||= {};
  for (const [tab, v] of Object.entries(sig)) {
    if (app.tab === tab || app.seenSig[tab] === undefined) { app.seenSig[tab] = v; app.glow[tab] = false; continue; }
    app.glow[tab] = app.seenSig[tab] !== v;
  }
  applyGlow();
}
/** 新しい情報のあるタブを光らせる（陣営・地図は「情報」タブの中なので、どちらかが光れば「情報」も光る） */
function applyGlow() {
  const g = app.glow || {};
  document.querySelector('.tab[data-tab="decisions"]')?.classList.toggle('glow', !!g.decisions);
  document.querySelector('.tab[data-tab="info"]')?.classList.toggle('glow', !!(g.factions || g.map));
  document.querySelectorAll('.subtab').forEach((x) => x.classList.toggle('glow', !!g[x.dataset.sub]));
}
// 「≡ メニュー」にしまった画面（遊ぶのには使わない）
const MENU_TABS = ['options', 'help', 'about', 'verify', 'settings'];
const TAB_LABEL = { battle: '戦況', decisions: '決断', factions: '情報（陣営）', map: '情報（地図・監督役）', records: '記録', options: '設定', help: '使い方', about: 'このゲームについて', verify: '検証', settings: '設定テキスト', guide: '指南' };
/** 初めての1日目だけ：「戦況」と「決断」だけで進められる、という天の声の案内 */
function renderTabCoach() {
  const st = loadStore(); const el = $('tabCoach'); if (!el) return;
  const on = !st.tabCoachDone && !!app.state && app.state.turn <= 1 && $('titleScreen').hidden && $('tutorial').hidden;
  if (!on && app.state?.turn > 1 && !st.tabCoachDone) saveStore({ tabCoachDone: true }); // 2日目になったら、もう出さない
  el.hidden = !on;
  document.querySelector('.tg-play')?.classList.toggle('coach', on);
}
/** 決断タブ（最新の状態で判定する） */
function renderDecisions() {
  const s = app.state; if (!s) return;
  const list = decisionStatus(s);
  const rec = {}; // まとめた決断の中のもの（道具を使う など）は、まとめた決断の名前で勧める
  for (const [k, why] of Object.entries(recommendDecisions(s))) { const g = groupOf(k); if (g) rec[g] ||= `${k}：${why}`; else rec[k] = why; }
  $('decisionList').innerHTML = V.decisionListHtml(list, s, rec);
  renderQuickDec(list, rec);
  const n = list.filter((d) => d.available).length;
  // 図鑑・実績・スコア、指南
  const R = queueLen() === 0 ? updateRecords(s, app.data?.servants || []) : null; // 図鑑・実績は、ログを読み終えてから
  for (const a of R?.newAch || []) toast(`実績「${a.name}」を達成：${a.desc}`);
  if (R?.result) { app.lastScore = R.result; toast(`スコア ${R.result.total}点（記録タブ）`); }
  if (app.tab === 'records' || !$('recordsView').innerHTML) $('recordsView').innerHTML = recordsHtml(app.data?.servants || []);
  $('guideView').innerHTML = guideHtml(s, app.lastScore);
  app.memo?.refresh(); // 手帳を開いていれば、情報・ヒントも新しく
  $('decBadge').hidden = !n; $('decBadge').textContent = n;
}

/**
 * おすすめの決断（操作欄）：決断タブを開かなくても、状況に合う決断を2〜3個だけボタンで出す。
 * 新しく使えるようになった決断は「NEW」で知らせ、押すと決断タブのその項目へ。
 */
function renderQuickDec(list, rec) {
  const s = app.state; const box = $('quickDec');
  const me = s.factions.find((f) => f.id === s.playerId);
  if (!me?.masterAlive || s.over || s.pendingDecision) { box.hidden = true; return; }
  const av = list.filter((d) => d.available);
  if (!app.decSeen) app.decSeen = new Set(av.map((d) => d.key)); // 始めた時に使えるものは「新しい」にしない
  const fresh = av.filter((d) => !app.decSeen.has(d.key)).slice(0, 1); // 新しい決断は1つずつ
  const picks = Object.keys(rec).filter((k) => av.some((d) => d.key === k) && !fresh.some((d) => d.key === k)).slice(0, 3 - fresh.length); // 合わせて3つまで
  if (!fresh.length && !picks.length) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<span class="qd-label">おすすめ</span>${fresh.map((d) => `<button class="mini-btn qd-new" data-qnew="${V.esc(d.key)}" title="新しく使えるようになった決断">NEW ${V.esc(d.key)}</button>`).join('')}${picks.map((k) => `<button class="mini-btn qd-btn" data-qdec="${V.esc(k)}" title="${V.esc(rec[k])}">${V.esc(k)}</button>`).join('')}<button class="mini-btn qd-more" data-qmore="1">決断一覧</button>`;
}
/** もう何も残っていないか（聖杯の選択・エピローグは、終結の後に出る。選び終えるまでは終わりにしない：作者 12-22） */
const finished = (s) => s.over && !queueLen() && !s.pendingDecision;
function renderControls() {
  const s = app.state; if (!s) return;
  const q = queueLen(); const ended = finished(s); const wait = !!s.pendingDecision && !q; // wait：選択を閉じて、ログを読み返している
  const info = $('queueInfo');
  info.textContent = app.slotPaused && !q ? `時間帯の終わり：方針と決断を確認して「再生」${talksLeft() > 0 ? `（${app.classic ? '' : '「…」の'}フキダシで英霊に相談できます）` : ''}` : ended ? '聖杯戦争は終結した' : s.pendingDecision && !q ? '選択待ち（「選択に戻る」で続きへ）' : q ? `未表示 ${q}件` : '次のフェイズへ';
  info.classList.toggle('has', q > 0);
  $('btnPlay').setAttribute('aria-pressed', String(app.playing));
  $('btnPlay').textContent = app.playing ? '❚❚ 一時停止' : wait ? '▶ 選択に戻る' : '▶ 再生';
  $('btnPlay').disabled = ended;
  $('btnNext').disabled = ended;
  $('btnToSep').disabled = ended;
  for (const id of ['btnPhase', 'btnTurn', 'btnMulti']) $(id).disabled = s.over;
  $('btnSkip').disabled = q === 0;
  $('tapHint').hidden = app.classic || app.playing || ended;
  $('btnFastEnd').hidden = !(V.observerMode(s) && !s.over);
  if (s.over && q === 0) maybeEndRecap(); // 結末を読み終えたら振り返り
  // フキダシ：時間帯の区切り（再生が止まっていて、読み残しがない時）だけ話しかけられる
  const ok = canTalk(); const left = talksLeft();
  $('btnTalk').disabled = !ok;
  $('btnTalk').classList.toggle('glow', ok && app.slotPaused && left > 0);
  const clue = ok && left > 0 && hasClue(s); // 噂・前触れを読み解ける時は「！」で強調
  $('btnTalk').classList.toggle('clue', clue);
  const shut = $('dockMore').hidden && !app.classic; // 「…」を閉じている時は、話せる合図を「…」に出す
  $('btnMore').classList.toggle('glow', shut && ok && app.slotPaused && left > 0);
  $('btnMore').classList.toggle('clue', shut && clue);
  $('btnTalk').closest('.talk-wrap')?.classList.toggle('clue', clue); // メニューの「相談する」にも印
  $('talkLeft').textContent = s.factions.find((f) => f.id === s.playerId)?.masterAlive ? String(left) : '';
  $('btnTalk').title = ok ? `サーヴァントと話す（今日あと${left}回）${clue ? '。気になる噂について、英霊が何か言いたそうだ（相談する）' : ''}` : '時間帯の区切りで再生が止まった時に話しかけられます';
  if (!ok) $('talkMenu').hidden = true;
}

const isNearBottom = (lv) => lv.scrollHeight - lv.scrollTop - lv.clientHeight < 60;

/** ログ全体を描き直す（トグル切替・新規ゲーム・スキップ時） */
function renderLogFull(scrollToEnd = true) {
  const lv = $('logView');
  lv.innerHTML = V.logHtml(app.state, app.opt, app.shown);
  if (scrollToEnd) { lv.scrollTop = lv.scrollHeight; hideNewPill(); }
}

function renderAll() {
  const s = app.state; if (!s) return;
  renderTabCoach();
  $('seedCurrent').textContent = s.seed;
  renderPairing();
  $('playerSelect').innerHTML = s.factions.filter((f) => !f.hidden).map((f) => `<option value="${f.id}" ${f.id === s.playerId ? 'selected' : ''}>${V.esc(f.master.name)} × ${V.esc(f.servant.class)}</option>`).join('');
  const meF = s.factions.find((f) => f.id === s.playerId);
  const polOk = (k) => !meF || isSpecialPolicyAllowed(s, meF, k) || k === app.policy;
  $('policySelect').innerHTML = V.policyOptions(app.policy, polOk, meF?.servant);
  const chips = V.policyChips(app.policy, polOk, meF?.servant, !$('policyMore').hidden);
  $('policyChips').innerHTML = chips.main; $('policyRest').innerHTML = chips.rest;
  $('policyNow').textContent = POLICIES[app.policy]?.label || '自動（AIに任せる）';
  const fitNote = meF ? (fitsStrategy(meF.servant, app.policy) ? ' ★英霊の得意な戦い方（攻撃・防御が少し上がる）' : '') : '';
  $('policyHint').textContent = (app.policy === '自動' ? '方針はマスターの性格と状況からAIが選びます（英霊の得意な戦い方も考えます）。' : POLICIES[app.policy]?.label || '') + fitNote + (meF ? `　★＝${strategyLabel(meF.servant)}に向いた方針` : '');
  renderPanels();
  const lv = $('logView');
  renderLogFull(isNearBottom(lv));
  $('calcPreview').innerHTML = V.calcPreviewHtml(s, app.opt);
  renderControls();
}

// ---------- ログ再生 ----------
function showNewPill() {
  const b = $('btnNewLogs');
  b.textContent = `▼ 新しいログ ${app.unseen}件`;
  b.hidden = false;
}
function hideNewPill() { app.unseen = 0; $('btnNewLogs').hidden = true; }

/**
 * キューから次の「見えるログ」を1件表示する（フィルタで隠れるログは飛ばす）。
 * 表示した項目を返す。キューが空なら null。
 */
function revealNext() {
  const s = app.state; if (!s) return null;
  const lv = $('logView');
  let shownEntry = null; let hitSnap = false; let html = '';
  const og = V.openingGroup(s, app.opt); // 開幕時の情報・ヒントは、折りたたんで1件として流す
  while (app.shown < s.log.length && !shownEntry) {
    const i = app.shown; const e = s.log[app.shown++];
    if (e.snap) hitSnap = true;
    if (!V.isLogVisible(e, s, app.opt)) continue;
    if (og?.set.has(i)) { if (i === og.first) { shownEntry = e; html = V.openingGroupHtml(s, app.opt, og); } continue; }
    shownEntry = e;
  }
  // 要点で読む（⑥）：しまう行が続くなら、まとめて「▷ くわしく読む（n行）」1つに
  lastGroup = null;
  if (shownEntry && !html && V.keyOnlyOn(app.opt)) {
    const i0 = app.shown - 1;
    let pv = i0 - 1; while (pv >= 0 && !V.isLogVisible(s.log[pv], s, app.opt)) pv--;
    const idxs = pv >= 0 ? [pv, i0] : [i0];
    for (let k = app.shown; k < s.log.length; k++) if (V.isLogVisible(s.log[k], s, app.opt)) idxs.push(k);
    const mask = V.moreMask(s, app.opt, idxs);
    const at = pv >= 0 ? 1 : 0;
    if (mask[at]) {
      const run = [];
      for (let j = at; j < idxs.length && mask[j]; j++) run.push(idxs[j]);
      for (let k = app.shown; k <= run[run.length - 1]; k++) if (s.log[k].snap) hitSnap = true;
      app.shown = run[run.length - 1] + 1;
      html = V.moreHtml(s, app.opt, run.map((k) => s.log[k]));
      shownEntry = { kind: 'more', text: '' };
    }
  }
  // 戦いの1合の地の文は、続けてまとめて出す（④）。待ち時間はまとめた分を読み終えるまで
  if (shownEntry?.rd && !html) {
    const grp = [shownEntry];
    while (app.shown < s.log.length) {
      const e2 = s.log[app.shown];
      if (!V.isLogVisible(e2, s, app.opt)) { if (e2.snap) hitSnap = true; app.shown++; continue; }
      if (e2.rd !== shownEntry.rd) break;
      grp.push(e2); app.shown++;
    }
    if (grp.length > 1) { lastGroup = grp; html = grp.map((x) => V.logEntryHtml(x, s, { ...app.opt, pace: app.speed, bulk: app.bulk }, true)).join(''); }
  }
  if (shownEntry?.kind === 'header') { const d = V.displayStateOf(s, app.shown); renderSlot(d.view, d.pending); }
  if (shownEntry) {
    // 上を読んでいる最中なら追いかけない。前の回にまとまりの頭へ合わせたまま（手で動かしていない）なら追いかける
    const follow = isNearBottom(lv) || (pinnedAt != null && Math.abs(lv.scrollTop - pinnedAt) < 4);
    lv.querySelectorAll('.log-recall .rc-in').forEach((x) => x.classList.remove('rc-in')); // 最高潮の回収の途中で先へ進んだ：残りの段落をすぐ出す
    const prevLast = lv.lastElementChild;
    lv.insertAdjacentHTML('beforeend', html || V.logEntryHtml(shownEntry, s, { ...app.opt, pace: app.speed, bulk: app.bulk }, true));
    while (lv.childElementCount > V.LOG_MAX_DOM) lv.firstElementChild.remove();
    const first = prevLast?.isConnected ? prevLast.nextElementSibling : lv.firstElementChild;
    pinnedAt = null;
    if (follow) {
      // 新しく出たまとまりが画面より高い時は、まとまりの頭を画面の上に合わせる（下だけ見えて上が読めない、を防ぐ・作者 12-15）
      const top = first ? first.getBoundingClientRect().top - lv.getBoundingClientRect().top + lv.scrollTop : lv.scrollHeight;
      if (lv.scrollHeight - top > lv.clientHeight) { lv.scrollTop = Math.max(0, top - 8); pinnedAt = lv.scrollTop; }
      else lv.scrollTop = lv.scrollHeight;
    }
    else { app.unseen++; showNewPill(); }
    if (shownEntry.cutin && app.opt.cutin && !app.bulk) showCutin(shownEntry.cutin);
  }
  if (hitSnap || queueLen() === 0) renderPanels(); // 区切りを越えたら陣営カード・マップを更新
  renderControls();
  return shownEntry;
}

/** 次の区切り（1つの状況の終わり）まで表示 */
function revealToSeparator() {
  if (choiceWaiting(app.state)) { maybeShowDecision(); return; }
  let e;
  app.bulk = true; // まとめて出す時はカットインを出さない
  try { do { e = revealNext(); } while (e && e.kind !== 'sep' && e.kind !== 'decision'); } finally { app.bulk = false; }
  if (!e && queueLen() === 0) proceed();
}

/** カットイン（DESIGN.md 131節・お試し）：宝具名（読みがあればルビに）・令呪・踏みとどまり。foe：主人公と戦う相手（赤く、右から） */
let cutinTimer = null;
function showCutin(c) {
  const el = $('cutin'); if (!el || !c) return;
  const kind = c.kind || 'np';
  const main = kind === 'np' ? c.np : c.text;
  const m = String(main || '').match(/^(.+?)[（(](.+)[）)]$/);
  const body = /｜.+《.+》/.test(main || '') ? V.rubyHtml(V.esc(main)) : m ? `<ruby>${V.esc(m[1])}<rt>${V.esc(m[2])}</rt></ruby>` : V.esc(main);
  el.querySelector('.cutin-np').innerHTML = kind === 'seal' ? body : `『${body}』`;
  const sub = el.querySelector('.cutin-sub'); if (sub) { sub.textContent = c.sub || ''; sub.hidden = !c.sub; }
  el.classList.toggle('foe', !!c.foe);
  for (const k of ['np', 'seal', 'endure']) el.classList.toggle(`k-${k}`, k === kind);
  el.hidden = false; el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
  clearTimeout(cutinTimer); cutinTimer = setTimeout(() => { el.hidden = true; el.classList.remove('play'); }, 1700);
}

/** 残りをすべて表示 */
function revealAll() {
  if (!app.state) return;
  app.shown = app.state.log.length;
  renderPanels(); renderLogFull(true); renderControls();
}

/**
 * 次のログまでの待ち時間。「読書ペース」系は、直前に表示したログの文字数に比例して長くなる
 * （長い文はじっくり、短い台詞はテンポよく）。
 */
const QUICK_KINDS = new Set(['sep', 'header', 'decision-head', 'bondsum', 'notes', 'status', 'unlock', 'move', 'chapterEnd', 'more']); // more：要点で読む（⑥）の「くわしく読む」
const QUICK_MS = 350;
let lastGroup = null; // 続けて出した戦いの1合のまとまり（④）
let pinnedAt = null; // まとまりの頭に合わせた時の位置（作者 12-15：まとまりの上が読めない）
function delayFor(e) {
  const sp = PLAYBACK_SPEEDS[app.speed] || PLAYBACK_SPEEDS.読書ペース;
  if (e && lastGroup && lastGroup[0] === e) return V.groupDelay(lastGroup, sp, delayFor1); // 1合のまとまり：まとめて読み終えるまで
  return delayFor1(e);
}
function delayFor1(e) {
  const sp = PLAYBACK_SPEEDS[app.speed] || PLAYBACK_SPEEDS.読書ペース;
  if (!e) return sp.fixed || sp.base;
  // 決まった形の行（区切り・見出し・決断の見出し・絆のまとめ・手帳・持ち物・解禁・移動・章の終わり）は待たずに続けて出す（UX_PLAN 12節①）
  if (QUICK_KINDS.has(e.kind)) return Math.min(sp.fixed || 99999, QUICK_MS);
  if (e.kind === 'recall') return V.recallPace(e, app.speed).total; // 最高潮の回収：段落を1つずつ出し終え、読み終えるまで待つ（上限なし）
  // 英霊の夢・昔語りのような大事な長文（⟪L⟫の引用・keep・important）は、上限なしで読み終えるまで待つ。
  // 引用のある文は、固定の秒数・速め でも読書ペースより速くしない（作者の要望 12-14：じっくり読ませる）
  const deep = /⟪L⟫/.test(e.text || '') || e.keep || e.important;
  const text = String(e.text || '').replace(/\{\{S:F\d+\}\}/g, '英霊名英霊名').replace(/⟪\/?L⟫/g, '') + (e.scene || '') + (e.lines || []).join('');
  if (sp.fixed) return /⟪L⟫/.test(e.text || '') ? Math.max(sp.fixed, Math.round(PLAYBACK_SPEEDS.読書ペース.base + text.length * PLAYBACK_SPEEDS.読書ペース.perChar)) : sp.fixed;
  return Math.min(deep ? 60000 : 12000, Math.round(sp.base + text.length * sp.perChar));
}

/**
 * 1歩進める：ログが残っていれば1件表示、尽きていれば次のフェイズを進める（ターンの切り替えも自動）。
 * 決断待ちなら決断の画面を出して止まる。
 */
let lastShown = null;
/** 選択が出ていて、その選択のログがもう表示済みか（＝今すぐ選んでもらうべき状態） */
function choiceWaiting(s) {
  const d = s?.pendingDecision; if (!d) return false;
  const idx = s.log.findIndex((e) => e.decisionId === d.id);
  return idx >= 0 && idx < app.shown;
}
function step() {
  const s = app.state; if (!s) return;
  // 選ばずに閉じた選択が残っていたら、先へ進めずに選択画面を出し直す（他のタブを見ていても）
  if (choiceWaiting(s)) { resumeAfterDecision = resumeAfterDecision || app.playing; pausePlay(); maybeShowDecision(); return; }
  if (queueLen() > 0) {
    const e = revealNext();
    if (e) lastShown = e;
    if (e?.kind === 'decision' && s.pendingDecision) { resumeAfterDecision = app.playing; pausePlay(); maybeShowDecision(); }
    return;
  }
  proceed();
}
/** ログが尽きた時：決断待ちなら提示、終結なら停止、それ以外は次のフェイズへ */
function proceed() {
  const s = app.state;
  if (app.autoSavedLen !== s.log.length) { app.autoSavedLen = s.log.length; autoSave(); } // 時間帯の区切りでオートセーブ
  if (s.pendingDecision) { resumeAfterDecision = resumeAfterDecision || app.playing; pausePlay(); maybeShowDecision(); return; }
  if (s.over) { stopPlay(); renderControls(); maybeEndRecap(); return; }
  // 時間帯の終わり：自動再生を止めて、方針・決断の選び忘れがないか確認してもらう
  const begun = s.log.some((l) => l.kind === 'header' && /^第\d+日/.test(l.text)); // 開幕直後は止めない
  if (app.playing && app.opt.pauseSlot && begun && !app.slotPaused && !app.slotGo && s.stage !== 'B') {
    app.slotPaused = true; pausePlay(); $('queueInfo').classList.add('pause'); return;
  }
  app.slotPaused = false; app.slotGo = false; $('queueInfo').classList.remove('pause');
  stepPhase(s, inputOf());
  $('calcPreview').innerHTML = V.calcPreviewHtml(s, app.opt);
  renderPanels();
  const e = revealNext(); // 見出しをすぐ出す
  if (e) lastShown = e;
}

function scheduleNext() {
  app.timer = setTimeout(() => {
    app.timer = null;
    if (!app.playing) return;
    step();
    if (app.playing) scheduleNext();
  }, delayFor(lastShown));
}
/** 再生：ログを読み進め、尽きれば次のフェイズ、決断が来れば一時停止 */
function startPlay() {
  if (!app.state || finished(app.state)) return;
  app.playing = true;
  if (app.timer) clearTimeout(app.timer);
  step();
  if (app.playing) scheduleNext();
  renderControls();
}
function pausePlay() { app.playing = false; if (app.timer) { clearTimeout(app.timer); app.timer = null; } renderControls(); }
function stopPlay() { app.playing = false; if (app.timer) { clearTimeout(app.timer); app.timer = null; } }
let resumeAfterDecision = false;

/** 一括進行など（≡ メニューの「検証」）：前のログを全部出してから進める */
function advance(fn, instant = false) {
  if (!app.state || app.state.over) return;
  stopPlay();
  if (queueLen() > 0) revealAll();
  fn(app.state, { ...inputOf(), autoDecide: app.opt.autoDecide });
  autoSave(); app.autoSavedLen = app.state.log.length;
  $('calcPreview').innerHTML = V.calcPreviewHtml(app.state, app.opt);
  if (instant) { revealAll(); maybeShowDecision(); return; }
  $('logView').scrollTop = $('logView').scrollHeight;
  hideNewPill();
  renderPanels();
  lastShown = revealNext();
  renderControls();
}

// ---------- 重大な決断 ----------
function maybeShowDecision() {
  const d = app.state?.pendingDecision;
  if (!d) { $('decisionModal').hidden = true; return; }
  // 決断のログが表示されるまでは出さない（再生中にログが追いつくのを待つ）
  const idx = app.state.log.findIndex((e) => e.decisionId === d.id);
  if (idx >= app.shown) return;
  $('decEyebrow').textContent = d.label || '選択';
  $('decLater').hidden = d.kind === 'encounter'; // 戦いの勝負どころでも、ログを読み返してから選べる（2026-12-05 作者の要望）
  $('decTitle').textContent = V.namesNowText(d.title || '', app.state);
  const mood = V.moodOf(d); const plain = mood ? V.stripMood : (t) => t || ''; // 態度の札は、題の横に1つだけ
  $('decMood').hidden = !mood; $('decMood').textContent = mood || ''; $('decMood').dataset.mood = mood || '';
  $('decisionModal').classList.toggle('np-alert', d.kind === 'miseba' && d.scene === 'np'); // 敵の宝具：画面の縁が静かに赤くなる
  $('decText').textContent = V.namesNowText(plain(d.text), app.state);
  $('decOptions').innerHTML = d.options.map((o) => `<button data-key="${V.esc(o.key)}"><b>${V.namesNow(app.state, plain(o.label))}</b>${o.desc ? `<small>${V.namesNow(app.state, o.desc)}</small>` : ''}</button>`).join('');
  $('decisionModal').hidden = false;
  $('decOptions').querySelector('button')?.focus();
}
function chooseDecision(key) {
  const s = app.state; if (!s?.pendingDecision) return;
  $('decisionModal').hidden = true;
  if (queueLen() > 0) revealAll(); // 決断より前のログは出し切ってから
  const before = s.log.length;
  resolveDecision(s, key);
  renderPanels();
  // 選んだ結果（英霊の反応など）はすぐに見せる
  const after = s.log.length;
  while (app.shown < after) { const e = revealNext(); if (e) lastShown = e; if (e?.kind === 'decision') break; }
  if (s.pendingDecision) { revealAll(); maybeShowDecision(); return; } // 続けて次の選択（召喚の問いかけ→… など）
  // 遭遇時の選択だった：止まっていたフェイズの続き（戦闘など）を進める。ログは順に再生する
  if (s.stage === 'B') { stepPhase(s, inputOf()); renderPanels(); if (s.pendingDecision && !resumeAfterDecision) { revealAll(); maybeShowDecision(); } }
  if (resumeAfterDecision) startPlay();
  renderControls();
}

// ---------- 検証：マスターとサーヴァントの組み合わせ ----------
/** 設定テキストのままの組み合わせ（マスターID → サーヴァントID） */
function defaultPairing() {
  const d = app.data; if (!d) return {};
  return Object.fromEntries(d.masters.filter((m) => m.servantId && !/^(なし|無し|none|-)$/i.test(m.servantId)).map((m) => [m.id, m.servantId]));
}
function renderPairing() {
  const s = app.state; const d = app.data; if (!s || !d) return;
  $('pairSeed').textContent = s.seed;
  $('pairState').textContent = app.pairing ? (app.pairShuffle ? `シャッフル ${app.pairShuffle}回目` : '手動で変更') : '初期値';
  const servants = d.servants.filter((x) => x.status !== 'はぐれ');
  const now = Object.fromEntries(s.factions.filter((f) => f.servant?.id && d.masters.some((m) => m.id === f.master.id)).map((f) => [f.master.id, f.servant.id])); // いまの聖杯戦争の実際の組み合わせ（「タップするとスタート」の英霊・審判のルーラーも）
  const cur = { ...defaultPairing(), ...(app.pairing || {}), ...now };
  // 他陣営のサーヴァントはネタバレ：「他陣営も表示」がONか、「ネタバレを表示」を押した時だけ見せる
  const meMid = s.factions.find((x) => x.id === s.playerId)?.master.id;
  const hide = !app.opt.spoiler && !app.pairReveal;
  const nHidden = hide ? d.masters.filter((m) => cur[m.id] && m.id !== meMid).length : 0;
  const rows = d.masters.filter((m) => cur[m.id]).map((m) => {
    const f = { master: m, servant: { id: cur[m.id] } };
    if (hide && m.id !== meMid) return `<div class="pair-row pair-hidden"><span class="pair-m">${V.esc(f.master.name)}</span><span class="pair-sep">┃</span><span class="pair-q">？？？（ネタバレのため非表示）</span></div>`;
    const opts = servants.map((x) => `<option value="${V.esc(x.id)}" ${x.id === f.servant.id ? 'selected' : ''}>${V.esc(x.class)}：${V.esc(x.name)}</option>`).join('');
    return `<div class="pair-row"><span class="pair-m">${V.esc(f.master.name)}</span><span class="pair-sep">┃</span><select data-master="${V.esc(f.master.id)}" aria-label="${V.esc(f.master.name)}のサーヴァント">${opts}</select></div>`;
  }).join('');
  const toggle = app.opt.spoiler ? '' : `<div class="pairing-btns"><button id="btnPairReveal">${hide ? `ネタバレを表示（他陣営 ${nHidden}人）` : 'ネタバレを隠す'}</button></div>`;
  $('pairingTable').innerHTML = `<div class="pair-row pair-title"><span class="pair-m">マスター</span><span class="pair-sep">┃</span><span>サーヴァント</span></div>${rows}${toggle}`;
}
function applyPairing(p, shuffleNo = 0) {
  app.pairing = p; app.pairShuffle = shuffleNo;
  saveStore({ pairing: p, pairShuffle: shuffleNo });
  app.playerFactionId = null;
  newGame(app.state?.seed);
}
/** シャッフル：シードと回数から決まる並べ替え（同じシード・同じ回数なら同じ結果） */
function shufflePairing() {
  const base = defaultPairing(); const ms = Object.keys(base); const ss = Object.values(base);
  const n = app.pairShuffle + 1;
  let h = 2166136261; for (const c of `${app.state?.seed}#${n}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return h / 4294967296; };
  for (let i = ss.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ss[i], ss[j]] = [ss[j], ss[i]]; }
  applyPairing(Object.fromEntries(ms.map((m, i) => [m, ss[i]])), n);
}

function renderCustomInfo() {
  const c = app.custom; $('optCustom').checked = !!c?.on;
  const nm = c?.text?.match(/名前:\s*(.+)/)?.[1];
  $('customInfo').textContent = c?.text ? `作った主人公：${nm || '（名前なし）'}${c.on ? '（使用中）' : '（使っていない）'}` : 'まだ作っていません。';
}

/** 画面の上の端に、細い一行の通知（実績など） */
function toast(text) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
  document.body.appendChild(t); setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 3200);
}

/** 欄を開け閉めしても、読んでいた一番下の行が隠れないように */
function keepBottom(fn) { const lv = $('logView'); const at = isNearBottom(lv); fn(); if (at) lv.scrollTop = lv.scrollHeight; }
/** 地図を広げる／細い帯だけにする */
function setMapOpen(open) { keepBottom(() => { $('mapFold').hidden = !open; }); $('btnMapToggle').textContent = open ? 'たたむ ▴' : '広げる ▾'; $('btnMapToggle').setAttribute('aria-expanded', String(open)); }
/** 右下の「…」（次へ・区切りまで・話す・速さ・メモ・セーブ） */
function setDockMore(open) { keepBottom(() => { $('dockMore').hidden = !open; }); $('btnMore').setAttribute('aria-expanded', String(open)); }
/** メイン画面の形（設定 ⚙ のスイッチ・作者 12-22）：クラシックでは、同じボタンを以前の並びへ移し、地図をいつも出す */
function applyLayout() {
  const old = app.classic;
  const talk = document.querySelector('.talk-wrap');
  $('battleMain').classList.toggle('classic', old);
  if (old) {
    $('dockStatus').append($('btnMemo'), $('btnSaveMenu'));
    $('btnPlay').after($('btnNext'), $('btnToSep')); $('dockPlay').append(talk, $('speedSelect'));
  } else $('dockMore').append($('btnNext'), $('btnToSep'), talk, $('speedSelect'), $('btnMemo'), $('btnSaveMenu'));
  $('policyOld').hidden = !old; $('policyChips').hidden = old; $('btnMore').hidden = old; $('policyMore').hidden = true;
  document.querySelector('.map-band').hidden = old; $('btnMapSmall').hidden = !old;
  const st = loadStore();
  setMapOpen(old || !!st.mapOpen); setMapSmall(old && !!st.mapSmall); setDockMore(!old && !!st.dockMore);
}
/** クラシックの「地図を小さく」 */
function setMapSmall(small) { $('miniMapCard').classList.toggle('collapsed', small); $('btnMapSmall').textContent = small ? '地図を大きく' : '地図を小さく'; $('btnMapSmall').setAttribute('aria-pressed', String(small)); }
/** 字の大きさ（設定 ⚙） */
const TEXT_SIZES = { 小さめ: 0.9, ふつう: 1, 大きめ: 1.15, 特大: 1.3 };
function applyTextSize() { document.documentElement.style.setProperty('--text-zoom', TEXT_SIZES[app.textSize]); }

/** フキダシで話しかけられるか：時間帯の区切りで止まっている（または読み残しが無く止まっている）時だけ */
function canTalk() {
  const s = app.state; if (!s || s.over || s.pendingDecision) return false;
  return !app.playing && queueLen() === 0;
}
/** 今日あと何回話してくれるか */
function talksLeft() {
  const s = app.state; if (!s) return 0;
  const used = s.chat && s.chat.day === s.turn ? s.chat.count : 0;
  return Math.max(0, CHAT_RULES.perDay - used);
}

/** 画面の設定から、エンジンへの入力をつくる */
function inputOf() {
  return { playerPolicy: app.policy, playerDiplomacy: app.diplomacy, playerLife: app.life, encounterMode: app.encMode, battleMode: app.battle, miseba: app.opt.miseba !== false, foldDaily: app.opt.foldDaily === true };
}

// ---------- 決断（確認ウインドウ → 実行） ----------
let confirmKey = null; let confirmTarget = null;
function openConfirm(key) {
  const s = app.state; if (!s || s.pendingDecision || s.over) return;
  const d = decisionStatus(s).find((x) => x.key === key); if (!d?.available) return;
  pausePlay();
  confirmKey = key; confirmTarget = null;
  $('cfTitle').textContent = `「${key}」を実行しますか？`;
  $('cfText').textContent = `${V.namesNowText(d.ask || d.desc, s)}${d.needsTarget ? '\n対象を選んでください。' : ''}`;
  const ts = d.needsTarget ? decisionTargets(s, key) || [] : [];
  $('cfTargets').innerHTML = ts.map((t) => `<button data-target="${V.esc(t.key)}"><b>${V.namesNow(s, t.label)}</b>${t.desc ? `<small>${V.namesNow(s, t.desc)}</small>` : ''}</button>`).join(''); // 名前の目印は名前に
  // 対象がエリアなら、地図からも選べる
  const areaPick = ts.length && ts.every((t) => s.map.byId[t.key]);
  $('cfMap').hidden = !areaPick;
  $('cfMap').innerHTML = areaPick ? V.mapSvg(V.displayStateOf(s, app.shown).view, { ...app.opt, mini: true, pick: new Set(ts.map((t) => t.key)) }) : '';
  $('cfRun').disabled = d.needsTarget;
  $('confirmModal').hidden = false;
}
function runConfirm() {
  const s = app.state; if (!s || !confirmKey) return;
  $('confirmModal').hidden = true;
  if (queueLen() > 0) revealAll(); // それまでのログを出し切ってから
  const r = executeDecision(s, confirmKey, confirmTarget);
  confirmKey = null;
  showTab('battle');
  if (!r.ok) { $('statusLine').innerHTML += ` <span class="reading">― 決断できなかった：${V.esc(r.reason)}</span>`; return; }
  renderPanels();
  while (queueLen() > 0) { const e = revealNext(); if (e) lastShown = e; if (e?.kind === 'decision') break; }
  resumeAfterDecision = false;
  maybeShowDecision();
  renderAll();
}

// ---------- 引き出し（シート） ----------
/** タブを切り替える（陣営・真名・地図・決断・監督役も、検証などと同じタブ） */
function closeTabMenu() { const m = $('tabMenu'); if (m && !m.hidden) { m.hidden = true; $('btnTabMenu').setAttribute('aria-expanded', 'false'); } }
function showTab(name) {
  if (name === 'info') name = app.infoSub || 'factions'; // 「情報」タブ：前に見ていた方（陣営／地図・監督役）
  if (name === 'factions' || name === 'map') app.infoSub = name;
  const group = name === 'factions' || name === 'map' ? 'info' : MENU_TABS.includes(name) ? 'menu' : name;
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('is-active', x.dataset.tab === group || (group === 'menu' && x.id === 'btnTabMenu')));
  document.querySelectorAll('.subtab').forEach((x) => x.classList.toggle('is-active', x.dataset.sub === name));
  closeTabMenu();
  document.querySelectorAll('.panel-page').forEach((p) => p.classList.toggle('is-active', p.id === `page-${name}`));
  app.tab = name;
  if (name === 'records') $('recordsView').innerHTML = recordsHtml(app.data?.servants || []);
  if (name === 'decisions' && app.state) { app.decSeen ||= new Set(); for (const d of decisionStatus(app.state)) if (d.available) app.decSeen.add(d.key); renderDecisions(); } // 決断タブを見たら「NEW」は消える
  if (app.state) { const sig = tabSigs(V.displayStateOf(app.state, app.shown).view); sig.factions = `${sig.factions}#${sig._intel}`; if (sig[name] !== undefined) app.seenSig[name] = sig[name]; (app.glow ||= {})[name] = false; applyGlow(); }
  if (name === 'battle') { const lv = $('logView'); lv.scrollTop = lv.scrollHeight; }
}
/** 地図のエリアをタップ：決断の対象選び中ならその対象を選ぶ。それ以外は移動先に指定（もう一度タップで解除） */
function onMapTap(areaId) {
  const s = app.state; if (!s || !areaId) return;
  if (!$('confirmModal').hidden) {
    const b = $('cfTargets').querySelector(`button[data-target="${CSS.escape(areaId)}"]`);
    if (b) b.click();
    return;
  }
  if (queueLen() > 0) revealAll();
  setDestination(s, s.playerDest === areaId ? null : areaId);
  renderAll();
  while (queueLen() > 0) { const e = revealNext(); if (e) lastShown = e; }
}

// ---------- イベント ----------
function bind() {
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  document.querySelectorAll('.subtab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.sub)));
  // 陣営ページ：グループを畳んだ・開いたを覚える（toggle は泡立たないので捕捉で拾う）
  $('factionList')?.addEventListener('toggle', (e) => { const d = e.target; if (d?.dataset?.fg) V.rememberGroupToggle(d.dataset.fg, d.open); }, true);
  // ≡ メニュー（使い方・このゲームについて・投稿・検証・設定テキスト）
  $('btnTabMenu').addEventListener('click', (e) => { e.stopPropagation(); const open = $('tabMenu').hidden; $('tabMenu').hidden = !open; $('btnTabMenu').setAttribute('aria-expanded', String(open)); });
  $('tabMenu').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-go]'); if (!b) return;
    if (b.dataset.go === 'title') { closeTabMenu(); backToTitle(); return; } // タイトル画面に戻る（2026-12-05 感想「最初の画面に戻る方法がわからなかった」）
    if (b.dataset.go === 'post') { showTab('verify'); document.querySelector('.sf-card')?.scrollIntoView({ block: 'start' }); return; } // サーヴァントを投稿＝データ作成の画面
    showTab(b.dataset.go);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.tab-menu-wrap')) closeTabMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTabMenu(); });
  $('btnToTitle')?.addEventListener('click', () => { $('saveModal').hidden = true; backToTitle(); });
  $('btnTabCoach').addEventListener('click', () => { saveStore({ tabCoachDone: true }); renderTabCoach(); });
  // 地図：エリアのタップ
  $('miniMap').addEventListener('click', (e) => { const g = e.target.closest('[data-area]'); if (g) onMapTap(g.dataset.area); });
  // 情報タブの「地図」：タップで場所の説明。ボタンで移動先に
  $('mapView').addEventListener('click', (e) => { const g = e.target.closest('[data-area]'); if (!g || !app.state) return; app.mapPick = g.dataset.area; $('areaInfo').innerHTML = V.areaInfoHtml(V.displayStateOf(app.state, app.shown).view, app.mapPick, app.opt); });
  $('areaInfo').addEventListener('click', (e) => { const b = e.target.closest('[data-area-dest]'); if (b) { onMapTap(b.dataset.areaDest); $('areaInfo').innerHTML = V.areaInfoHtml(V.displayStateOf(app.state, app.shown).view, b.dataset.areaDest, app.opt); } });
  $('btnMapToggle').addEventListener('click', () => {
    const open = $('mapFold').hidden; setMapOpen(open); saveStore({ mapOpen: open });
  });
  $('bandNear').addEventListener('click', (e) => { const b = e.target.closest('[data-area]'); if (b) onMapTap(b.dataset.area); });
  $('btnMore').addEventListener('click', () => { const open = $('dockMore').hidden; setDockMore(open); saveStore({ dockMore: open }); renderControls(); });
  $('policySelect').addEventListener('change', () => { app.policy = $('policySelect').value; saveStore({ policy: app.policy }); renderAll(); });
  $('uiSimple').checked = !app.classic;
  $('uiSimple').addEventListener('change', () => { app.classic = !$('uiSimple').checked; saveStore({ classic: app.classic }); applyLayout(); if (app.state) renderAll(); });
  $('btnMapSmall').addEventListener('click', () => { const c = !$('miniMapCard').classList.contains('collapsed'); setMapSmall(c); saveStore({ mapSmall: c }); });
  $('textSizeSelect').value = app.textSize;
  $('textSizeSelect').addEventListener('change', () => { app.textSize = $('textSizeSelect').value; applyTextSize(); saveStore({ textSize: app.textSize }); });

  $('btnSeedApply').addEventListener('click', () => newGame($('seedInput').value.trim() || randomSeedString()));
  $('seedInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnSeedApply').click(); });
  $('btnSeedRandom').addEventListener('click', () => newGame(randomSeedString()));
  $('balanceSelect').addEventListener('change', () => newGame(app.state?.seed));
  $('areaCountSelect').addEventListener('change', () => newGame(app.state?.seed));
  $('mapModeSelect').addEventListener('change', () => newGame(app.state?.seed));

  const toggles = { optStats: 'stats', optLogDetail: 'logDetail', optMapDetail: 'mapDetail', optInstantMulti: 'instantMulti', optAutoDecide: 'autoDecide', optPauseSlot: 'pauseSlot', optGlossary: 'glossary', optCutin: 'cutin', optMiseba: 'miseba', optNoFlavor: 'noFlavor', optSpoiler: 'spoiler', optQuietFull: 'quietFull', optFoldDaily: 'foldDaily', optKeyOnly: 'keyOnly' };
  for (const [id, key] of Object.entries(toggles)) {
    $(id).checked = !!app.opt[key];
    $(id).addEventListener('change', () => { app.opt[key] = $(id).checked; saveStore({ opt: app.opt }); renderAll(); });
  }

  $('diploSelect').value = app.diplomacy;
  $('diploSelect').addEventListener('change', () => { app.diplomacy = $('diploSelect').value; saveStore({ diplomacy: app.diplomacy }); });
  $('playerSelect').addEventListener('change', () => {
    // 主人公を切り替えたら、同じシードで最初からやり直す（召喚の問いかけなども新しい主人公で）
    app.playerFactionId = $('playerSelect').value;
    newGame(app.state?.seed);
  });
  for (const id of ['policyChips', 'policyRest']) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.matches('[data-policy-more]')) { const m = $('policyMore'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); return; }
      app.policy = b.dataset.policy; $('policyMore').hidden = true; saveStore({ policy: app.policy }); renderAll();
      (document.querySelector(`#policyChips [data-policy="${CSS.escape(app.policy)}"]`) || document.querySelector('#policyChips .pol-more'))?.focus({ preventScroll: true }); // 札を描き直しても、選んだ所にとどまる
    });
  }

  // 再生・一時停止・次へ（ターンの切り替えは自動。決断が来れば止まる）
  // 時間帯の終わりで止まっている時は、「次へ」「再生」で次の時間帯へ進み、再生を再開する
  const resumeSlot = () => { app.slotPaused = false; app.slotGo = true; startPlay(); };
  $('btnPlay').addEventListener('click', () => { if (app.slotPaused) resumeSlot(); else if (app.playing) pausePlay(); else startPlay(); });
  const nextOne = () => { if (app.slotPaused) { resumeSlot(); return; } pausePlay(); step(); };
  $('btnNext').addEventListener('click', nextOne);
  const tapNext = () => {
    if (finished(app.state)) return;
    const lv = $('logView');
    if (!isNearBottom(lv)) { // まだ下に続きがある：先に、読んでいない所まで送る（読み返している時に、うっかり進めない）
      lv.scrollTop = pinnedAt != null ? lv.scrollTop + lv.clientHeight * 0.85 : lv.scrollHeight; return;
    }
    nextOne();
  };
  $('tapHint').addEventListener('click', () => { if (app.state && !app.playing) tapNext(); });
  // 用語の「？」
  document.querySelectorAll('.qm-slot').forEach((el) => { el.outerHTML = V.qm(el.dataset.q); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.qm');
    const pop = $('glossPop');
    if (!b) { if (!e.target.closest('#glossPop')) pop.hidden = true; return; }
    e.preventDefault(); e.stopPropagation();
    const g = GLOSSARY[b.dataset.term]; if (!g) return;
    $('glossTerm').textContent = b.dataset.term; $('glossText').textContent = g.text;
    pop.hidden = false;
    const r = b.getBoundingClientRect(); const w = Math.min(320, window.innerWidth - 32);
    pop.style.width = `${w}px`;
    pop.style.left = `${Math.max(16, Math.min(window.innerWidth - w - 16, r.left - w / 2))}px`;
    const below = r.bottom + 8; pop.style.top = `${below + pop.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - pop.offsetHeight - 8) : below}px`;
  }, true);
  $('btnToSep').addEventListener('click', () => { pausePlay(); revealToSeparator(); maybeShowDecision(); });
  if (!PLAYBACK_SPEEDS[app.speed]) app.speed = '読書ペース';
  $('speedSelect').value = app.speed;
  $('speedSelect').addEventListener('change', () => { app.speed = $('speedSelect').value; saveStore({ speed: app.speed }); });
  $('btnNewLogs').addEventListener('click', () => { const lv = $('logView'); lv.scrollTop = lv.scrollHeight; hideNewPill(); });
  $('logView').addEventListener('scroll', () => { if (isNearBottom($('logView'))) hideNewPill(); });
  // 自動再生の途中でログをタップすると、残りの待ち時間をとばして次の行へ（UX_PLAN 12節②）
  $('logView').addEventListener('click', (e) => {
    const s = app.state; if (!s) return;
    if (e.target.closest('a, button, input, select, summary, details, .qm, [data-term], [data-fid], [data-sid]')) return;
    if (String(window.getSelection?.() || '').length) return; // 文字を選んでいる時は進めない
    if (!app.playing) { if (!app.classic) tapNext(); return; } // 止まっている時：押すと1つ進む（作者 12-22。クラシックでは今まで通り進めない）
    if (!app.timer || s.pendingDecision && choiceWaiting(s)) return;
    clearTimeout(app.timer); app.timer = null;
    step();
    if (app.playing) scheduleNext();
    renderControls();
  });

  // 決断
  $('decOptions').addEventListener('click', (e) => { const b = e.target.closest('button[data-key]'); if (b) chooseDecision(b.dataset.key); });
  $('btnOptToActs')?.addEventListener('click', () => { showTab('decisions'); $('battleSelect')?.closest('.card')?.scrollIntoView({ block: 'start' }); }); // 設定 ⚙ → 行動の設定
  $('decLater').addEventListener('click', () => { $('decisionModal').hidden = true; resumeAfterDecision = false; renderControls(); });

  // フキダシ：サーヴァントと話す（相談・日常会話・独り言）
  $('btnTalk').addEventListener('click', (e) => { e.stopPropagation(); if (!canTalk()) return; const m = $('talkMenu'); m.hidden = !m.hidden; $('btnTalk').setAttribute('aria-expanded', String(!m.hidden)); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.talk-wrap')) { $('talkMenu').hidden = true; $('btnTalk').setAttribute('aria-expanded', 'false'); } });
  $('talkMenu').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-talk]'); const s = app.state; if (!b || !s || !canTalk()) return;
    const now = Date.now(); const rapid = now - (app.lastTalk || 0) < CHAT_RULES.rapidMs; app.lastTalk = now;
    $('talkMenu').hidden = true; $('btnTalk').setAttribute('aria-expanded', 'false');
    if (queueLen() > 0) revealAll(); // それまでのログを出し切ってから
    servantTalk(s, b.dataset.talk, { rapid });
    while (queueLen() > 0) { const x = revealNext(); if (x) lastShown = x; }
    const lv = $('logView'); lv.scrollTop = lv.scrollHeight;
    renderControls();
  });
  // 生活・遭遇時
  $('lifeSelect').value = app.life;
  $('lifeSelect').addEventListener('change', () => { app.life = $('lifeSelect').value; saveStore({ life: app.life }); });
  $('battleSelect').value = app.battle;
  $('battleSelect').addEventListener('change', () => { app.battle = $('battleSelect').value; saveStore({ battle: app.battle }); });
  $('difficultySelect').value = app.difficulty;
  $('difficultySelect').addEventListener('change', () => { app.difficulty = $('difficultySelect').value; saveStore({ difficulty: app.difficulty }); newGame(app.state?.seed); });
  $('diffModal').addEventListener('click', (e) => { const b = e.target.closest('button[data-diff]'); if (!b) return; app.difficulty = b.dataset.diff; $('difficultySelect').value = app.difficulty; saveStore({ difficulty: app.difficulty }); $('diffModal').hidden = true; newGame(app.state?.seed); });
  $('encSelect').value = app.encMode;
  $('encSelect').addEventListener('change', () => { app.encMode = $('encSelect').value; saveStore({ encMode: app.encMode }); });
  // 決断タブと確認ウインドウ
  $('decisionList').addEventListener('click', (e) => { const b = e.target.closest('button[data-dec]'); if (b) openConfirm(b.dataset.dec); });
  $('cfTargets').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-target]'); if (!b) return;
    confirmTarget = b.dataset.target;
    $('cfTargets').querySelectorAll('button').forEach((x) => x.classList.toggle('picked', x === b));
    $('cfRun').disabled = false;
  });
  $('cfRun').addEventListener('click', runConfirm);
  $('cfMap').addEventListener('click', (e) => { const g = e.target.closest('[data-area]'); if (g) onMapTap(g.dataset.area); });
  $('cfCancel').addEventListener('click', () => { $('confirmModal').hidden = true; confirmKey = null; });

  // 引き出し
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') showTab('battle');
    if (e.key === ' ' && e.target === document.body && document.querySelector('#page-battle.is-active')) { e.preventDefault(); $('btnPlay').click(); }
  });

  // ≡ メニューの「検証」
  $('btnPhase').addEventListener('click', () => advance(stepPhase));
  $('btnTurn').addEventListener('click', () => advance(stepTurn));
  $('btnSkip').addEventListener('click', () => { revealAll(); maybeShowDecision(); });
  $('btnMulti').addEventListener('click', () => {
    const n = Math.max(1, Math.min(50, Number($('multiTurns').value) || 1));
    advance((s, input) => stepTurns(s, n, input), app.opt.instantMulti);
  });
  $('btnReset').addEventListener('click', () => newGame(app.state?.seed));
  // キャラメイク
  bindCharmake();
  bindArcana({ $, getForce: () => app.arcanaForce, setForce: (v) => { app.arcanaForce = v; saveStore({ arcanaForce: v }); }, restart: () => newGame(app.state?.seed), rerender: renderPanels, toggleReveal: () => { app.arcanaReveal = !app.arcanaReveal; } });
  bindServantForm();
  // NPCのマスター：ランダム生成／開発版
  $('npcModeSelect').value = app.npcMode;
  $('warSizeSelect').value = app.warSize;
  $('warSizeSelect').addEventListener('change', (e) => { app.warSize = e.target.value; saveStore({ warSize: app.warSize }); app.playerFactionId = null; newGame(app.state?.seed); });
  $('npcModeSelect').addEventListener('change', (e) => { app.npcMode = e.target.value; saveStore({ npcMode: app.npcMode }); app.pairing = null; app.pairShuffle = 0; saveStore({ pairing: null, pairShuffle: 0 }); app.playerFactionId = null; newGame(app.state?.seed); });
  // おすすめの決断（操作欄）
  $('quickDec').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.qdec) { openConfirm(b.dataset.qdec); return; }
    const key = b.dataset.qnew;
    if (key) { app.decSeen?.add(key); openConfirm(key); return; } // NEW も、押したらすぐ確認の画面（作者 12-21：おすすめに出てもすぐ実行できない）
    showTab('decisions');
    if (key) {
      const el = document.querySelector(`#decisionList [data-dec="${CSS.escape(key)}"]`)?.closest('.dec-item, li, div');
      if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('dec-flash'); setTimeout(() => el.classList.remove('dec-flash'), 1800); }
    }
    renderDecisions();
  });
  // メモ：聖杯戦争ごとに書き留める（操作欄の下に開く）
  app.memo = bindMemo({
    getSeed: () => app.state?.seed,
    getWhen: () => (app.state ? `第${app.state.turn}日・${app.state.slot || PHASE[app.state.phase]?.label || ''}` : ''),
    entries: () => (app.state ? app.state.log.slice(0, app.shown).filter((e) => V.isLogVisible(e, app.state, { ...app.opt, logDetail: true })) : []),
    entryHtml: (e) => V.logEntryHtml(e, app.state, app.opt),
    guideHtml: () => (app.state ? guideHtml(app.state, app.lastScore) : ''),
  });
  app.memo.sync();
  // 登録フォームの「このサーヴァントで遊ぶ」：設定テキストに足して（同じIDなら差し替え）、主人公の相棒にして始める
  document.addEventListener('sf-play', (e) => {
    const { text, id, name } = e.detail;
    const blocks = $('txtServants').value.split(/\n(?=\[サーヴァント\])/).filter((b) => !new RegExp(`^ID:\\s*${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(b));
    $('txtServants').value = `${blocks.join('\n').trimEnd()}\n\n${text.trim()}\n`;
    saveStore({ texts: { s: $('txtServants').value, m: $('txtMasters').value, l: $('txtLocations').value, j: $('txtJson').value } });
    app.data = buildData();
    const pm = app.customMasterId || app.data.masters.find((m) => m.servantId && !/^(なし|無し|none|-)$/i.test(m.servantId))?.id;
    app.pairing = { ...(app.pairing || {}) };
    for (const [m, sv] of Object.entries(app.pairing)) if (sv === id) delete app.pairing[m];
    if (pm) app.pairing[pm] = id;
    saveStore({ pairing: app.pairing, pairShuffle: 0 }); app.pairShuffle = 0; app.starter = null;
    app.playerFactionId = null; $('titleScreen').hidden = true;
    newGame(randomSeedString());
    showTab('battle');
    toast(`「${name}」を相棒にして、新しい聖杯戦争を始めました（このブラウザの中だけ）`);
  });
  bindRecap();
  $('btnFastEnd').addEventListener('click', async () => { if (await askConfirm('結末まで一気に進めます。よろしいですか？')) fastToEnd(); });
  const saveHandlers = {
    getState: () => app.state,
    getUi: () => ({ policy: app.policy, life: app.life, battle: app.battle, encMode: app.encMode, diplomacy: app.diplomacy, difficulty: app.difficulty, playerFactionId: app.playerFactionId, pairing: app.pairing }),
    onLoad: applyLoaded,
    startKind: () => { const st = loadStore(); return `${app.custom?.on ? 'キャラメイクの主人公' : app.starter ? '英霊を選んで（天の声・2回目からのおまかせ）' : 'そのほか'} ／ 天の声の案内：${st.tutorialDone ? '見た' : st.basicsDone ? '遊び方だけ見た' : '見ていない'}`; }, // 感想・不具合の報告に添える（2026-12-05）
    isSampleData: () => app.npcMode === '開発版' && app.warSize === 'すべて' && !app.custom?.on && $('txtServants').value === SAMPLE_SERVANTS && $('txtMasters').value === SAMPLE_MASTERS && $('txtLocations').value === SAMPLE_LOCATIONS && $('txtJson').value === SAMPLE_JSON,
    plainLog: (n) => (app.state ? app.state.log.slice(Math.max(0, app.shown - n), app.shown).map((e) => `[${e.kind}] ${String(e.text || '').replace(/\{\{S:(F\d+)\}\}/g, (m, id) => app.state.factions.find((f) => f.id === id)?.servant?.class || m)}`) : []),
    where: () => ({ tab: TAB_LABEL[app.tab] || app.tab, policy: app.policy }),
  };
  bindSaveUi(saveHandlers);
  bindFeedback(saveHandlers); // 感想を送る（ベータ版）
  // 英霊図鑑：名前をタップでステータス画面（見られる英霊だけを◀▶で巡回）
  const openDex = (row) => {
    const sv = app.data?.servants || []; const nos = dexNumbers(sv);
    const list = [...sv].sort((a, b) => nos[a.id].localeCompare(nos[b.id]))
      .map((x) => ({ s: x, lv: app.opt.spoiler ? 3 : dexLevel(x.id), no: nos[x.id] }))
      .filter((x) => x.lv >= 1);
    const i = list.findIndex((x) => x.s.id === row.dataset.sv);
    if (i >= 0) openSheet(list, i);
  };
  $('recordsView').addEventListener('click', (e) => {
    const tag = e.target.closest('[data-dextag]');
    if (tag) { setDexFilter(tag.dataset.dextag); $('recordsView').innerHTML = recordsHtml(app.data?.servants || []); return; }
    const row = e.target.closest('.dex-row[data-sv]'); if (row) openDex(row);
  });
  $('recordsView').addEventListener('keydown', (e) => { const row = e.target.closest('.dex-row[data-sv]'); if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDex(row); } });
  const openCM = () => openCharmake({
    servants: (app.data?.servants || []).filter((x) => x.status !== 'はぐれ').map((x) => ({ id: x.id, name: x.name, class: x.class, alias: x.deduction?.alias || x.deduction?.epithet || '' })), // 選ぶ画面では真名を出さず、仮称で（2026-12-02 作者の要望）
    onCopy: (text) => { try { navigator.clipboard.writeText(text); } catch { /* 使えない環境 */ } showText('キャラシート（[マスター]）です。コピーして使ってください', text); },
    onStart: (text) => {
      app.custom = { on: true, text }; saveStore({ custom: app.custom, charmakeDone: true }); app.reunionId = null; app.keepServants = []; app.starter = null; // キャラメイクで一度始めたら、タイトルで勧めない
      app.playerFactionId = null; $('titleScreen').hidden = true;
      newGame(randomSeedString());
      const st0 = loadStore();
      if (!st0.tutorialDone && !st0.basicsDone) { // 初めての人がキャラメイクから始めた：遊び方の基本だけ天の声で（2026-12-05 感想から）
        stopPlay();
        openBasics({
          diffHtml: st0.difficulty ? '' : (document.querySelector('#diffModal .dec-options')?.innerHTML || ''),
          onFinish: ({ difficulty }) => {
            saveStore({ basicsDone: true });
            if (difficulty) { app.difficulty = difficulty; $('difficultySelect').value = difficulty; saveStore({ difficulty }); newGame(app.state.seed); } // 作り直すと、そのまま再生が始まる
            else startPlay();
          },
        });
      } else if (!st0.difficulty) $('diffModal').hidden = false;
      showTab('battle'); renderCustomInfo();
    },
  });
  $('btnCharmake').addEventListener('click', openCM);
  $('btnTitleCharmake').addEventListener('click', (e) => { e.stopPropagation(); openCM(); });
  // 記録したマスター（引き継ぎ）
  refreshTitleVets();
  const openVets = () => { $('vetList').innerHTML = vetListHtml(); $('vetModal').hidden = false; };
  $('btnTitleVets').addEventListener('click', (e) => { e.stopPropagation(); openVets(); });
  $('btnVetClose').addEventListener('click', () => { $('vetModal').hidden = true; });
  $('vetList').addEventListener('click', (e) => {
    const st = e.target.closest('[data-vet-start]'); if (st) { startVeteran(st.dataset.vetStart); return; }
    const del = e.target.closest('[data-vet-del]');
    if (del) askConfirm('このマスターの記録を消しますか？（元に戻せません）', { ok: '消す' }).then((yes) => { if (yes) { removeVet(del.dataset.vetDel); openVets(); refreshTitleVets(); } });
  });
  $('optCustom').addEventListener('change', () => {
    if (!app.custom?.text) { $('optCustom').checked = false; openCM(); return; }
    app.custom.on = $('optCustom').checked; saveStore({ custom: app.custom }); app.reunionId = null; app.keepServants = []; app.playerFactionId = null; newGame(app.state?.seed); renderCustomInfo();
  });
  renderCustomInfo();
  // 組み合わせ
  $('btnPairShuffle').addEventListener('click', shufflePairing);
  $('btnPairReset').addEventListener('click', () => applyPairing(null, 0));
  $('pairingTable').addEventListener('click', (e) => { if (e.target.closest('#btnPairReveal')) { app.pairReveal = !app.pairReveal; renderPairing(); } });
  $('pairingTable').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-master]'); if (!sel) return;
    const p = { ...defaultPairing(), ...(app.pairing || {}) };
    const mid = sel.dataset.master; const sid = sel.value;
    const other = Object.keys(p).find((k) => p[k] === sid && k !== mid); // その英霊を持っていたマスターと入れ替え
    if (other) p[other] = p[mid];
    p[mid] = sid;
    applyPairing(p, 0);
  });

  // 設定テキスト
  const saveTexts = () => saveStore({ texts: { s: $('txtServants').value, m: $('txtMasters').value, l: $('txtLocations').value, j: $('txtJson').value } });
  ['txtServants', 'txtMasters', 'txtLocations', 'txtJson'].forEach((id) => $(id).addEventListener('input', saveTexts));
  $('btnApplyText').addEventListener('click', () => { saveTexts(); newGame(app.state?.seed); });
  // 確認ダイアログ（confirm）は環境によって使えないので、2回押しで確定する
  let sampleArmed = false;
  $('btnSample').addEventListener('click', () => {
    if (!sampleArmed) {
      sampleArmed = true;
      $('btnSample').textContent = 'もう一度押すとサンプルに戻します';
      setTimeout(() => { sampleArmed = false; $('btnSample').textContent = 'サンプルに戻す'; }, 4000);
      return;
    }
    sampleArmed = false; $('btnSample').textContent = 'サンプルに戻す';
    fillSamples(); saveTexts(); newGame(app.state?.seed);
  });
}

function fillSamples() {
  $('txtServants').value = SAMPLE_SERVANTS;
  $('txtMasters').value = SAMPLE_MASTERS;
  $('txtLocations').value = SAMPLE_LOCATIONS;
  $('txtJson').value = SAMPLE_JSON;
}

const ARTS_TABLE = `<table class="arts-table"><thead><tr><th>流派</th><th>特徴</th><th>合う得物</th></tr></thead><tbody>${Object.entries(ARTS).map(([k, a]) => `<tr><td><b>${k}</b></td><td>${a.note}</td><td>${a.weapon.join('・')}</td></tr>`).join('')}</tbody></table>`;
const HELP_HTML = `
<p><button id="btnTutorialAgain">天の声の案内をもう一度見る</button>（3騎から英霊を選ぶところから。新しい聖杯戦争が始まります）</p>
<h3>このゲームでできること</h3>
<ul>
  <li><b>戦況タブ</b>：自陣営と行動方針を選び、「1フェイズ」「1ターン（昼＋夜）」「複数ターン一括」で聖杯戦争を進めます。他の陣営はAIが方針を選んで勝手に動きます（群像劇）。</li>
  <li><b>≡ メニューの「設定テキスト」</b>：サーヴァント・マスター・ロケーションをテキストで書き換えて「反映」すると、強さ重み・魔力消費重み・口調などを自動算出して、新しい戦争を始めます。</li>
  <li><b>上部の検証バー</b>：シード値の確認・入力・ランダム発行、内部数値／ログの計算根拠／マップ詳細の表示ON/OFF。</li>
</ul>
<h3>今回の追加（自動の決断・呼び名・データ作成）</h3>
<ul>
  <li><b>方針「自動」なら決断も自動</b>：決断タブで「★おすすめ」になっている決断を、時間帯の始めに自動で使います（時間を使う決断は1つまで）。降りる・魂喰い・暗殺・裏切り・告白・決戦・真名の推測など、取り返しのつかないものは自動では使いません。自動で使った決断はログに「（方針：自動）」と出ます。</li>
  <li><b>呼び名</b>：正体がわかる前の英霊は「山伏のキャスター」のように呼び名つきで表示されます。まだ何も判明していない同じクラスは「キャスター（未判明・甲／乙）」で区別します。</li>
  <li><b>ステータス画面</b>：記録タブの英霊図鑑で名前をタップすると、原作ゲーム風のステータス画面が開きます（◀▶で切り替え）。遭遇＝クラス・容姿、判明＝属性・パラメータ・クラススキル、看破＝真名・保有スキル・宝具・来歴まで見えます。≡ メニューの「検証」の「他陣営も表示」がONなら全部見えます。看破した英霊には<b>図鑑タグ</b>（将軍・反英雄・日本出身など）が付き、図鑑の上のボタンで絞り込めます。</li>
  <li><b>サーヴァントデータ作成</b>（≡ メニューの「検証」の一番下）：鯖鱒wikiのテンプレートを貼り付けて「読み取る」→ 足りない項目を埋める → 「コピー」か「.txt で保存」。「ステータス画面で見る」で仕上がりを確かめられます。できたテキストを開発者に渡すと、ゲームに組み込めます。空いている項目はやさしく教えてくれます（空いたままでも書き出せます）。</li>
</ul>
<h3>1日＝1章（遊ぶ時間の目安：1回およそ1〜1.5時間）</h3>
<ul>
  <li>毎朝「第N章」が始まり、夜の終わりに<b>今日のまとめ</b>と次の日への引きが出ます。ここで中断しても大丈夫です（オートセーブ）。続きから始めると<b>前回までのあらすじ</b>が流れます。</li>
  <li>何も起きなかった時間帯は、細かいログを畳んで<b>1行の要約</b>にします（≡ メニューの「検証」の「静かな時間帯も全文を表示」で全部見られます）。戦いや脱落があった時は、<b>余韻の一文</b>が強調して流れます。</li>
  <li>英霊は、数日前のあなたの決断を思い出して話すことがあります。</li>
  <li>英霊を失って戦いに加われなくなったら、「結末まで早送り」で一気に結末へ進めます。終わると<b>あなたの聖杯戦争</b>の振り返りが出ます。</li>
</ul>
<h3>英霊固有の仕組み</h3>
<ul>
  <li>サーヴァントデータの「固有:」に書かれた英霊だけが使える仕組みです（例：カエサルの「英雄議事録」「カメオ物販」）。</li>
  <li><b>英雄議事録</b>：毎朝、朝刊が届き、昨日の出来事と2区画以内の陣営の居場所が分かります。決断「議事録を検閲・配布する」で、検閲（敵が手がかりを得にくくなる）・民衆に配る（友好度＋、ただし居場所が知れ渡る）・偽の記事を敵に送る（その陣営の追跡を断ち、推理を後退させる）ができます。</li>
  <li><b>カメオ物販</b>：決断「支度を整える」の【作る】で礼装のカメオ／インタリオ（低ランクの対魔力・幸運／策謀）を作り、「物販をする」で所持金を稼ぎます（敵にも売るので顔が知られることも）。</li>
  <li><b>ライブ</b>（カエサル）：決断「ミニライブをする」（野外の演壇。開けた場所・市街地）と「劇場でライブを開く」（宝具の大展開。1日1回）。人が集まるほど観客から魔力が戻り、<b>話題度</b>（すぐ冷める）と<b>人気度</b>（たまる）が上がって、次はもっと人が集まります。近くの陣営には居場所が知られます。ライブの後の物販はよく売れ、お金か魔力を選べます。話題度・人気度は情報タブの「陣営」に出ます。</li>
</ul>
<h3>絆の上下・お金持ちの英霊・場を作る宝具</h3>
<ul>
  <li><b>絆の上下</b>は、時間帯の終わりに「主従の絆 45→41（方針『防衛』が気に入らない −3／…）」のように理由つきで出ます。方針「自動」は英霊の好き嫌いを考えて選び、同じ方針への好き嫌いは1日1回までです。</li>
  <li><b>お金持ちの英霊</b>（「固有: パトロン」や黄金律などのスキル）は、朝に主へお金を下賜したり、買い物をしてきたり、勝手に買い食いしたりします。</li>
  <li><b>場を作る宝具</b>：固有結界はその戦いの間だけ世界を塗り替えます（使い手が大きく有利）。結界・対陣・陣地型の宝具は、そのエリアにしばらく残り（地図に金色の点線）、使い手が有利になります。地形が変わったり、「殺さない」などの誓約が働くものもあります。</li>
</ul>
<h3>英霊の単独行動</h3>
<ul>
  <li>縛られるのを嫌う英霊（自由・奔放・豪放・傲慢などの口調、混沌、願い「自由」、単独行動のスキル）は、絆が低い・方針が気に入らない・独自の狙いがある・自信がある時に、ひとりで動こうとします。礼儀のある英霊や絆のある英霊は先に提案してきます（断ると機嫌を損ねることも）。</li>
  <li>主を預けられる相手（同盟者・同行者）がいない時は、よほどクセのある英霊でなければ控えます。</li>
  <li>単独行動中、主は拠点で無防備です。敵が拠点に来ると、英霊が隣にいれば駆けつけ、間に合わなければ令呪で呼び戻します（令呪がなければ襲われます）。決断「合流する」や令呪「来い」でいつでも呼び戻せます。</li>
  <li>戻ってきた英霊は「引き留めて、腹を割って話す」で絆を深められます（成功すると数日は出ていきません）。</li>
</ul>
<h3>マスターの引き継ぎ・NPCのマスター</h3>
<ul>
  <li>聖杯戦争を生き延びると、終わりの振り返りで「このマスターを記録する」を選べます。成長・持ち物・記憶を持って、次の聖杯戦争に連れて行けます（お金は持ち越せません）。タイトル画面の「記録したマスターで始める」から選びます。</li>
  <li>前の英霊と、また巡り会えることがあります（絆が高いほど・恋人だと起きやすい）。巡り会えなくても、敵として参加していることも。</li>
  <li>引き継いだマスターが命を落とすと、記録は「戦没」になり、もう連れて行けません。記録はこのブラウザの中に保存されます。</li>
  <li>NPCのマスターは、毎回ランダムに作られます（登録した自作の英霊も、敵として出てきます）。≡ メニューの「検証」の「NPCのマスター」で、開発版の固定のマスターに戻せます。</li>
</ul>
<h3>自作サーヴァントの登録</h3>
<ul>
  <li>鯖鱒wikiのデータを貼るときは、アスキーアート（AA）の部分を消してください。AAらしき文字があると「確認」タブで注意が出ます。</li>
  <li>タグはどこに書けばよいか迷ったら「タグ（まとめて）」欄にまとめて書けばOK。開発側で図鑑タグ・所属タグ・願いタグなどに振り分けます。</li>
  <li>語尾は見本のボタンを押すと入ります。下に、その語尾を入れた見本の台詞が出ます。二人称は「お前|貴様」のように複数書けます。</li>
  <li>「登場歴」は、鯖鱒wikiの作中にもう登場しているか（既出）、まだか（未出）です。</li>
  <li>固有の仕組み：「特攻」（特定の相手に強い）・「覚醒」（一度だけ踏みとどまって大幅に強くなり、戦いの後に消える）・「陣地を進言する地形」（召喚した場所が得意な地形なら陣地を勧める）も、欄に書くだけで効きます。</li>
</ul>
<h3>籠城の攻略・同盟者への同行</h3>
<ul>
  <li>陣地のある拠点や確保した霊地に2日以上こもっている陣営があると、他の陣営が一時的な共闘を組んで攻め込みます（主人公が誘われることも、狙われることもあります）。</li>
  <li>攻略に成功したら、残された霊地を「取る（相手との友好度が下がり共闘は終わる）／同盟を結んで分け合う（同盟相手も半分の恵み）／譲る」から選びます。</li>
  <li>英霊を失った時や、英霊が別行動中の時は、決断「同盟者の同行者になる」で同盟相手のマスターに同行できます。拠点で無防備にならず、毎朝情報を分け合えます。英霊を失っても、マスターが生きていれば協定は続きます。</li>
</ul>
<h3>同盟の恵みとエピローグ</h3>
<ul>
  <li>同盟を結ぶと、得られる恵み（加勢・情報の共有・霊地の共有・同行者・盟約の果て）がログに出ます。</li>
  <li>親しい相手ほど裏切りにくくなります（友好度・親愛、恋人なら裏切らない）。陣営カードの「裏切りやすさ×」で確認できます。</li>
  <li>生き残りがあなたと同盟者だけになると「盟約の果てに」：共に聖杯を手にする／共に聖杯を壊す／盟約を解いて決着をつける。</li>
  <li>聖杯の選択のあと、英霊が残っていれば「契約を続けて現界させる／座に還す」を選べます（受肉は聖杯の選択で）。結末はエンディング図鑑に記録されます。</li>
</ul>
<h3>魔力の回復</h3>
<ul>
  <li><b>眠る</b>と魔力が大きく戻ります。<b>霊地</b>（地図で太く縁取られたエリア）や<b>拠点</b>（陣地があればさらに）で眠るほど多く戻り、ログに内訳が出ます。</li>
  <li><b>令呪</b>は魔力の塊です。1画使うたびにマスターの魔力が最大の3割戻ります（「魔力供給」の命令なら6割＋英霊の蓄えが満タン）。</li>
  <li>魔力が3割を切ると、状態の行に回復のヒントが出ます。</li>
  <li>使い魔は、魔術の心得があるマスターだけが放てます（キャスターの英霊や使い魔の装備があれば、一般人でも可）。</li>
</ul>
<h3>因縁・縁者・所持金・お出かけ</h3>
<ul>
  <li><b>因縁</b>：最初からマスター同士の因縁（家の確執・親の仇・かつての恋人など）があることも。知っているものは開幕で、隠れているものは出会った時に判明します。</li>
  <li><b>遭遇の態度</b>：遭遇時の選択肢に【敵対的】【中立的】【友好的】が付き、選べることが変わります（敵対的なら話し合いはできない、中立的なら「牽制して手の内を探る」など）。</li>
  <li><b>所持金</b>：日常生活（仕事・学校）や家柄で増えます。お出かけ・贈り物・縁者の疎開に使います。</li>
  <li><b>出かける</b>（決断）：自分の英霊や、他陣営のマスター・英霊（敵の英霊とも）と出かけます。今いる場所で一緒に過ごし、好きなものが分かると次からもっと仲良くなれます。敵の英霊と過ごすと、互いに手がかりが漏れます。</li>
  <li><b>縁者</b>：マスターの家族や近しい人。ふだんは知らせや差し入れで支えてくれますが、悪辣な陣営に狙われることがあります（守りに行く・英霊を護衛に付ける・疎開させる）。</li>
  <li><b>デートの思い出</b>：出かけた回数・同じ場所・前の贈り物・好物を相手が覚えていて、台詞が変わります（英霊ごとの「デート台詞」）。相手がいなくなると思い出す独白も。終わりの振り返りに「思い出」が載ります。</li>
  <li><b>ハニートラップ</b>：打算的・狡猾なマスターや魅惑的な英霊は、あなたを籠絡しようとします（成人同士のみ）。誘いに乗るかは自由。会うたびに「あなたの心」が傾き、深まるほど情報が漏れ、待ち伏せ・深手・縁者の連れ去りに近づきます。身内・同行者・絆の深い英霊が止めてくれることも。相手も会うたびに情が移り、手加減するようになります。</li>
  <li><b>色仕掛け</b>（決断・暗躍）：自分で、または自分の英霊に、敵を誘惑させます。相手の心が傾くほど、居場所・縁者・秘密を引き出し、最後は待ち伏せや寝返りも。自分で仕掛けると、自分の心も揺れていきます。</li>
  <li><b>ダーティな手</b>：決断「敵の縁者を狙う」「人質を使う」。強力ですが、監督役の警告・他陣営の非難・英霊の失望を招き、相手は仇として執着します。</li>
</ul>
<h3>セーブ／ロードと不具合の報告</h3>
<ul>
  <li><b>セーブ</b>：戦況タブの右下「セーブ」から。スロットが3つと、時間帯の区切りごとに自動で上書きされるオートセーブがあります。タイトル画面の「つづきから」で、オートセーブから再開できます。</li>
  <li>記録はこのブラウザの中にだけ保存されます（別の端末やブラウザには引き継がれません）。ゲームの更新でルールが変わると、ロードした時に少し違う展開になることがあります。</li>
  <li><b>不具合の報告</b>：「セーブ」→「不具合を報告する」（または「このゲームについて」タブ）。何が起きたかを書いて「報告文をコピー」を押すと、状況と再現用の記録が添えられた文章ができます。</li>
</ul>
<h3>主人公視点と真名看破</h3>
<ul>
  <li>戦況ログは<b>主人公陣営の視点</b>で流れます（主人公陣営が関わる出来事だけ）。主人公陣営が脱落すると、自動で全陣営のログが流れる観戦モードになります。他陣営の動きや位置・霊基も見たいときは「他陣営も表示（ネタバレ）」を押してください。ネタバレ分のログは少し薄く表示されます。</li>
  <li>敵の英霊は最初「ランサー（未判明）」と表示されます。接触すると仮称・通り名（例：ライダー「港湾の蒼き影」）になり、看破ゲージが100%に達すると真名が判明します。</li>
  <li>判明度 低（〜39%）：雰囲気と戦い方の傾向 ／ 中（40〜79%）：出典の気配・属性・得意戦法・魔力傾向 ／ 看破（100%）：真名・宝具・弱点・対策・因縁。</li>
  <li>手がかりは、遭遇・交戦・宝具の目撃・戦場跡の痕跡・噂・気配から得られます。因縁のある相手や、マスターの観察・策謀・魔術が高いほど速く進みます。</li>
  <li>方針「痕跡調査」「使い魔偵察」「気配探り」は、戦闘を避けながら推理を進める方針です（昼ほど効果的）。</li>
  <li>真名を見抜くと、相手の宝具ダメージを軽減し、こちらの攻撃が通りやすくなります（弱点タグが噛み合えばさらに上乗せ）。対面中に見抜くと、その場で正体を突きつける掛け合いが起き、相手も「正体が割れた」と知ります。割れた英霊は堂々と名乗りを上げることもあります。</li>
  <li>主人公陣営（霧島）には同行者「柊 司」がいます。推理が速く奇襲を受けにくい反面、目立って遭遇しやすく、戦闘に巻き込まれることがあります。</li>
  <li>「内部数値」ONで、実際の真名・判明度・点数の内訳・残りの手がかり・全陣営の判明度表が見られます。</li>
</ul>
<h3>主従の絆と陣営の関係</h3>
<ul>
  <li><b>主従の絆</b>（-100〜100）：マスターと英霊の<b>属性（アライメント）・願いタグ・性格×口調</b>の相性で初期値が決まります。段階は 破綻／反目／冷淡／協調／信頼／絆。</li>
  <li>絆は、<b>日常会話</b>（幕間）、方針の好き嫌い（英霊が好む方針なら上がり、嫌う方針なら下がる）、共に戦うこと、令呪の使い方などで変わります。願いの話題では、願いが衝突していると大きく下がります。</li>
  <li>絆が高いと戦闘で力を発揮し（最大+8%）、令呪の回復量も増えます。低いと力が落ち、<b>命令を無視して勝手な方針で動く</b>ことがあります。台詞も段階で変わります。</li>
  <li><b>陣営の友好度</b>：同じ場所に居合わせた陣営は、戦う前に話し合うことがあります（方針「交渉」で起きやすい）。友好度に応じて、舌戦 → 牽制 → <b>情報交換</b>（他陣営の真名推理が進む）→ <b>拠点の開示</b>（地図に位置が出る）→ <b>休戦協定</b>と真名の明かし合い、へ進みます。休戦は終盤に裏切られることも。</li>
  <li>「内部数値」ONで、絆の初期値の内訳と、全陣営の友好度表が見られます。</li>
</ul>
<h3>外交・好み・フレーバー省略</h3>
<ul>
  <li><b>外交</b>：各陣営のマスターは「思考回路」（義理堅い／打算的／好戦的／慎重／孤高／博愛）と友好度・戦況から、<b>休戦・同盟・一時共闘</b>を申し出ます。一度でも接触した相手とだけ交渉できます。</li>
  <li><b>同盟</b>：互いに戦わず、定期的に情報を共有し、近くで戦闘があれば<b>援軍</b>に来ます。<b>一時共闘</b>：自分たちより明らかに強い陣営を標的に手を組み、標的を追い、標的への攻撃が+10%。<b>休戦</b>：期限まで戦わない。</li>
  <li>打算的・好戦的なマスターは、終盤や友好度が下がった時に<b>裏切る</b>ことがあります（次に会った時に必ず奇襲）。秩序・誇り高い英霊は、主の裏切りに失望します。英霊の宿敵と手を組むのも嫌がります。</li>
  <li>主人公陣営への申し出を受けるかは「申し出」で選べます（自動＝マスターの思考回路で判断）。方針「交渉」で申し出が増えます。</li>
  <li><b>友好度は戦闘にも効きます</b>：敵視の相手には容赦なく（×1.05）、友好的な相手には手加減し（最大×0.85）、撤退も見逃されやすくなります。</li>
  <li><b>好物・嫌いなもの・趣味・所属</b>：全キャラに設定してあり、日常会話で少しずつ判明します（陣営カードの「英霊について分かったこと」）。判明した好物を用意すると喜び、知らずに嫌いなものを出すと怒ります。趣味に付き合うと絆が上がり、絆が高いと英霊もマスターの趣味を知ろうとします。所属が同じ・縁があると絆が上がり、因縁があると下がります。他陣営のマスターの所属は、交流した時に判明し、所属同士の因縁（魔術協会×聖堂教会など）で友好度が動きます。</li>
  <li><b>フレーバー省略</b>：ログ欄のボタンで、情景描写・日常会話・戦闘中の台詞・心の声を隠します。移動・戦闘の結果・手がかり・看破・外交・判明した好みなど、進行に関わるログは残ります。自動再生中も省略分は飛ばします。</li>
</ul>
<h3>画面の使い方（戦況）</h3>
<ul>
  <li><b>上：地図の帯</b>。今いる場所（◎）と、となりの場所が並びます。場所を押すと<b>移動先</b>に指定でき、方針より優先してそこへ向かいます（もう一度押すと解除）。「広げる」で地図の全体が開きます。</li>
  <li><b>中央：ログ</b>。時間帯の始めに、主人公の状態（霊基・魔力・戦意・令呪）と、居場所の分かっている敵が1行で表示されるので、タブを開かなくても状況が分かります。</li>
  <li><b>下：時間帯・方針・再生</b>。方針は札を押して選びます（残りの方針は札の「…」）。▶ 再生で読み進め、時間帯の終わりで止まります。<b>文章を押しても、1つずつ進みます。</b>「次へ」「区切りまで」・英霊と話す・再生の速さ・メモ・セーブは、右下の「…」の中です。</li>
  <li><b>画面の色</b>は、朝・昼・夕・夜で移ろいます。<b>字の大きさ</b>と、<b>メイン画面の形</b>（シンプル／クラシック）は「設定 ⚙」で選べます。ここの説明はシンプルの形のものです。</li>
  <li>上のタブは 戦況・決断・指南・陣営（真名・推理のまとめも）・地図・監督役（エリアをタップすると説明）・記録 の順です。地図には自分の拠点（拠・陣）、使い魔（使）、別行動中のマスター（主）の印が出ます。申し出・生活・遭遇時の設定は「決断」タブにあります。使い魔など場所を選ぶ決断は、確認ウインドウの地図をタップしても選べます。</li>
  <li>フレーバー省略・他陣営も表示・シード・<b>難易度</b>などは<b>検証</b>タブにまとめました。内部数値は最初から表示されます（真名や他陣営の秘密は「他陣営も表示」の時だけ）。</li>
  <li>タブの中身が更新されると、そのタブが<b>水色に光ります</b>。開くと消えます。</li>
  <li>決断には<b>⏳時間を使う</b>もの（次の時間帯はその行動に専念し、移動や戦闘に出ない。1つの時間帯に1つまで）と、<b>⚡時間を使わない</b>もの（すぐ終わる）があります。</li>
  <li>奇襲・暗殺の選択肢には、<b>成功率の目安</b>が表示されます。</li>
  <li><b>隊列</b>：マスターを強化する力を持つ英霊（テストデータ：久遠寺 迅×鬼一法眼）と組むと、マスターが前衛に立って戦い、英霊は後衛から強化と援護射撃をします。敵の攻撃はまずマスターへ（強化で大きく軽減）。素早い敵は回り込んで後衛を、範囲の宝具は両方を狙います。陣地の中ではマスターの攻撃も強くなります。</li>
  <li><b>知名度</b>（低・中・高・極）：有名な英霊は他陣営から一目置かれ（友好度↑）、マスターとの絆も少し高めから始まりますが、外見や得物から正体を見抜かれやすくなります。推理する側の出身地と英霊の地域が同じなら、伝承をよく知っているので推理が進みやすくなります。</li>
  <li>決断<b>「真名を推測する」</b>：看破の前に真名に当たりをつけます。当たっていれば推理が進みやすく、攻撃も少し通りやすく、看破した時にボーナス。外れていると推理が鈍ります（いずれ気づきます）。</li>
  <li>決断<b>「正体を隠す」</b>：一度戦った後、策謀C以上・伝手（傭兵・名門の当主・土地の管理者など）・同行者のどれかがあると解禁。変装と得物の持ち替えで、3日間正体を見抜かれにくくなります。誇り高い英霊は嫌がります。</li>
  <li>時間帯の終わりには、他の通知のあと、再生が止まる直前に主人公の状態（生命・魔力・敵の気配）が表示されます。魔力が少ない時は「眠る」を検討しましょう。</li>
  <li>主人公のマスターが倒れると観戦モードになります。<b>同行者</b>がいれば、同行者に契約を引き継いで主人公として続けられます。</li>
  <li>高名なマスター（名門の当主・土地の管理者など）には、一方的に支持してくれる陣営がいることも。友好的な陣営は自分から会いに来たり、差し入れや情報をくれたりします。</li>
</ul>
<h3>一日の流れ（朝・昼・夕・夜）と夢</h3>
<ul>
  <li>1日は<b>朝・昼・夕・夜</b>の4つの時間帯に分かれます。マスターは時間帯ごとに「聖杯戦争（移動・偵察・戦闘）」「睡眠」「日常生活（仕事・学校）」のどれかをします。</li>
  <li>夜が明ける前のまどろみの中で、マスターは英霊の記憶を<b>夢</b>に見ることがあります（絆が深まる）。英霊と共に戦った翌朝や、絆が深い時ほど見やすくなります。</li>
  <li>仕事や学校があるマスターは、昼間は日常生活に出ます。日常ばかりで戦いをおろそかにすると、特に戦い好きの英霊は<b>愛想を尽かし</b>て絆が下がります。日常を続けるかどうかは、マスターの人物像で決まり（日常を守る・隠れ蓑にする・休んで打ち込む）、英霊との衝突や自分が狙われたなどの転機で、聖杯戦争に打ち込むようになります。自分で決めたい時は「生活」の設定で「聖杯戦争に専念」「日常生活を優先」を選べます。</li>
  <li>マスターの<b>役職</b>（土地の管理者・傭兵・研究者 など）は、魔力や情報収集などにボーナスを与えます（開幕のログで表示）。</li>
</ul>
<h3>選択と決断</h3>
<ul>
  <li><b>戦闘は、最初は「戦い方を都度指示する」</b>：戦う・奇襲を選んだ後に、全力・慎重・マスター援護・令呪で強化 から戦い方を選べます。戦いの勝負どころ（敵が宝具を構えた・霊基が危うい）でも止まって選べます。決断タブの<b>「戦闘」を「自動（おまかせ）」</b>にすると、戦い方は英霊とマスターにまかせます。</li>
  <li><b>遭遇</b>：主人公が敵と居合わせると、戦う・奇襲する・話しかける・避ける・様子を見る を毎回選べます（「遭遇時」を「自動で判定」にすると選びません）。</li>
  <li><b>選択／重大な選択</b>：状況が変わると提示され、選ぶまでゲームは止まります（以前の「重大な決断」はこちらに名前が変わりました）。</li>
  <li><b>決断</b>：条件を満たすと<span style="color:#4fd1c5">水色の特別なログ</span>で「解禁」が知らされ、<b>決断</b>ボタンの引き出しから自分のタイミングで実行できます。実行前に確認ウインドウが出ます。仕事を休む・拠点を移す・サーヴァントと修行する・陣地を作成する・罠を仕掛ける・狙撃・暗殺・魂喰い・監督役に会いに行く・令呪を使う・決戦を申し込む・同盟相手を裏切る・聖杯戦争を降りる など。クラスや技能、絆によって<b>解禁・封印</b>され、デメリットしかないものもあります。</li>
  <li><b>令呪</b>は「強化」「回復」「魔力供給」「転移」「宝具解放」「服従」「真名」「自害」などを命じられます。<b>強化</b>は3ラウンドの間、英霊の全パラメーターを1段階上げ、宝具とスキルの威力を1.2倍にします（続いている間にもう1画使うと2段階まで重なります）。</li>
</ul>
<h3>魔力と燃費</h3>
<ul>
  <li>英霊は自分の<b>魔力の蓄え</b>を持ち、マスターが供給します。現界しているだけで維持費がかかり、行動や宝具でさらに減ります。蓄えが減ると性能が落ち（充足→やや不足→不足→枯渇寸前→赤字）、赤字が続くとマスターの生命が吸われ、最悪<b>魔力枯渇で死亡</b>します。</li>
  <li>陣営カードの「燃費」で、その英霊がどれだけ魔力を食うか（霊格の高さ・クラス・宝具など）が文章で分かります。宝具の燃料は 軽・中・重・極 の段階です。</li>
  <li>クラスには得意・苦手があります（例外持ちの英霊もいます）。陣営カードに表示されます。</li>
</ul>
<h3>戦意・因縁・マスター戦</h3>
<ul>
  <li><b>戦意</b>：相手の属性・クラス相性・強さの雰囲気・霊基の残り・因縁で、相手ごとに変わります。高いと撤退する敵を<b>追撃</b>し、低すぎると戦わずに退きます。戦闘の始めにログで表示されます。</li>
  <li><b>因縁</b>：大きな傷を負わされる・退かされる・マスター戦などで、キャラクターによっては相手に<b>執着</b>します。執着した相手は追いかけ、出会いやすく、攻撃も少し上がります。</li>
  <li><b>マスター戦</b>：遭遇時の選択で「マスター戦を挑む」を選ぶと、英霊同士が牽制し合う間にマスター同士で戦います。勝てば相手マスターを退かせるか倒せますが、自分の生命も賭けることになります。</li>
</ul>
<h3>武術（戦闘術）と、その素養</h3>
<ul>
  <li><b>戦闘術</b>：マスターの武術の流派と段位（初伝・中伝・奥伝・皆伝）。マスター戦で返し技・崩しが出て、英霊に狙われても生き延びやすくなります。持っている武器が流派に合うと、さらに強くなります。</li>
  <li><b>武術の素養</b>：キャラメイクで決まる隠れた才（なし・並・あり・天賦）。素養があれば、マスター戦・戦いへの介入・英霊との修行を重ねるうちに武術が<b>開花</b>し、段位も上がっていきます。素養が高いほど早く、上の段位まで伸びます。開花や上達が近いと、ログに一言出ます。</li>
  <li>素養が「なし」でも、武術を教えられる英霊（中国・日本の武人など）との修行で身につくことがあります。</li>
  <li><b>敵のマスターの武術</b>：マスター戦で拳を交えた・戦いの中で技を見た・初めて話して身の上を知った時に分かり、情報タブの「陣営」の関係の欄と、決断「決戦を申し込む」に出ます。</li>
  <li>戦いで身につけた武術は、記録したマスターに引き継がれます。</li>
</ul>
${ARTS_TABLE}
<h3>マスターの技能と指揮</h3>
<p>陣営ページのマスターの欄に「技能」と「指揮」が出ます。●が多いほど得意です。</p>
<ul>
  <li><b>技能</b>：戦わずに退く時などに、技能を使った選択肢が出ます。「確実」「成功60%」「成功30%・危ない橋」と書いてあります。英霊が手を貸すと1段上がりますが、相手に手の内を見せることになります。</li>
  <li><b>指揮</b>：後ろにいても戦いに効きます。戦術が高いと「陣形を組む」などの戦い方が選べ、連携が高いと「息を合わせる」が選べます。連携は、絆を深めて共に戦うほど育ちます。</li>
  <li><b>英霊の得意技能</b>：英霊が手伝える技能です（陣営ページの英霊の欄）。師弟になると手伝いが大きくなり、修行で教わることもあります。</li>
</ul>
<h3>新しい決断</h3>
<ul>
  <li><b>眠る</b>（1〜3時間帯）：魔力がよく回復し、生命・戦意も戻ります。英霊の記憶を夢に見ることも。眠りすぎると英霊につっこまれます。</li>
  <li><b>別行動する／合流する</b>：マスターは拠点に残り、英霊だけが動きます（同行者をどちらに付けるか選べます）。単独行動を持たない英霊はやや弱ります。</li>
  <li><b>魔術工房を構える／陣地を強化する</b>：結界→工房→要塞→神殿と段階的に強化。拠点での戦いが有利になります。</li>
  <li><b>使い魔を放つ</b>：好きなエリアを見張らせます。敵に勘付かれると破壊されます。</li>
  <li><b>英霊に師事する</b>（一度きり）：英霊に弟子入りを願い出ます。英霊ごとに構え（歓迎／普通／厳しい／拒否）があり、必要な絆と「主への評価」（英霊の好む方針をとる・戦いに勝つと上がる）を満たすと挑戦でき、見込みの確率で認められます（断られると絆が少し下がる）。厳しい英霊ほど認められにくい代わりに、ボーナスが大きくなります。認められるとその場で大きく成長し、以後の<b>サーヴァントと修行する</b>の効率が大きく上がります。</li>
  <li><b>英霊の判断</b>：英霊は性格（主を守りたい／資格を求める／戦場では誰もが戦士 など）と戦況（主が傷ついている・敵のマスターの方が強い・残りの陣営が少ない・主を前衛に立たせる戦い方・年若い主）から「主を強くすべきか」を考えます。そう感じているほど弟子入りが認められやすく、強く感じている時は必要な絆・評価の条件も緩み、英霊の側から持ちかけてくることもあります。</li>
  <li><b>修行の出来</b>：始める前の調子（霊基・魔力・戦意）で、会心／上々／今ひとつ／空回り にムラが出ます。万全なほど良い結果が出やすくなります。</li>
  <li><b>会いに行く／想いを告げる</b>：他陣営のマスター・英霊との親愛を深めます。成人どうしなら恋人になれ、エンディングが変わります（未成年のキャラクターとは友情・家族のような関係になります）。</li>
  <li><b>監督役を暗殺する</b>：条件を満たすと解禁。監督役との面会では「協力を申し出る」「後始末を手伝う」も選べます。</li>
</ul>
<h3>その他</h3>
<ul>
  <li>痕跡調査・気配探りの方針は<b>偵察</b>に統合されました。</li>
  <li>得意な<b>地形・天候</b>、押さえた霊地、自分の拠点で戦うと有利です（<b>地の利</b>）。</li>
  <li>観察・策謀が高いマスターや、土地の管理者・傭兵は<b>情報網</b>で敵の居場所をつかみやすく、好戦的・自信過剰な陣営は索敵にこだわります。</li>
  <li>時間帯が終わるたびに再生が止まります（≡ メニューの「検証」で切り替え可）。方針や決断を確認して「再生」で進みます。</li>
  <li>用語の横の<b>？</b>を押すと、ゲームの中での意味が表示されます。</li>
  <li><b>手帳の「指南」</b>（「メモ」ボタンから）：今の状況を数値で見られます（魔力があと何日持つか・撤退の成功率・敵ごとの「正面で勝つ見込み」「奇襲の成功」「判明度」）。おすすめの決断と、聖杯戦争の心得、前回のスコアの振り返りもあります。</li>
  <li><b>おすすめの決断</b>：決断タブの先頭に「★おすすめ」として、今の状況に合った決断が理由つきで並びます。時間帯の終わりには、英霊（情報のことは同行者）が成功しやすい行動を数値の見込みつきで教えてくれます。</li>
  <li><b>記録タブ</b>：英霊図鑑（No.1xxxセイバー〜No.8xxxエクストラ）・装備図鑑・エンディング・実績・スコア（このブラウザの上位10件）。遊ぶたびに引き継がれます。</li>
  <li><b>装備</b>：マスターは武器・防具・礼装2つと道具袋を持ちます（情報タブの「陣営」で確認）。レアリティは 並→良品→逸品→秘宝→伝説。決断「支度を整える」の【装備】【道具】で入れ替え・使用、【作る】（礼装を作る＝魔術師・工作／英霊に作らせる＝キャスター／武器を鍛えてもらう＝鍛冶の心得がある英霊）と【調達】（財産・伝手）で増やせます。マスターの作成はマスターの手が、英霊の作成は英霊の手が塞がるので、別行動と組み合わせると効率的です。</li>
  <li><b>クラスの得意</b>：英霊は一日目の夕方に、自分の得意を語ってくれます。アーチャーは近くの敵を先に見つけ（決断「高所から見張る」）、ライダーは2区画進めて（「騎乗で駆け抜ける」）、アサシンは偵察が強く（「気配を消して偵察」）、キャスターは使い魔が多く見つかりにくく、陣地や道具を作れます。バーサーカーは「狂化を解き放つ」。</li>
  <li><b>キャラメイク</b>：タイトル画面の「主人公を作る」か、≡ メニューの「検証」から。ダイスを振ってキャラシート（生まれ・魔術回路・能力・役割・追加ロール・スキル・運命・内面）を埋め、自分だけの主人公を作れます。振り直しは3回まで（運がB以上なら4回）、どこにもAが出なければ1つだけAにできます。完成したら、選んだ英霊の元のマスターと入れ替わって参加します。各段階の「天の声を聞く」で、項目の意味と出た結果への一言が聞けます。名前は日本人風／出身地に合わせるから選べ、容姿・願い・来歴は下書きが自動で入ります（消して書き換えられます）。</li>
  <li><b>フキダシボタン</b>（右下の「…」の中）：時間帯の区切りで再生が止まった時（「…」が光ります）に、自分の英霊に「相談する」（状況に応じた助言）・「話しかける」（日常会話）・「様子を見る」（独り言）。英霊の口調で話します。1日6回まで（その日最初の会話で絆+1）。話しすぎたり、続けて押しすぎたりするとツッコミが入ります。</li>
  <li><b>宝具の真名解放</b>：英霊の真名を知っていて絆が「協調」以上（真名を明かしていない英霊なら「信頼」以上）になると、英霊が宝具の性質を語り、使いどころを主に委ねてくれます。以後、英霊は主の命令か、追い詰められた時にだけ宝具を使います。決断「宝具の真名解放を命じる」（次の戦い・1日以内）か、戦い方の指示「宝具の真名解放を命じる」で使わせます。対人宝具は一騎打ちで、対軍・対城宝具は乱戦で強く、街中で範囲の宝具を使うと騒ぎが大きくなります。</li>
  <li>聖杯戦争が終わると、主人公の結末（<b>エンディング</b>）と後日談が表示されます。</li>
</ul>
<h3>召喚時の問いかけ</h3>
<ul>
  <li>聖杯戦争の開幕時、英霊に最初にかける言葉を選びます（「願いは？」「真名は？」「何者だ？」「よろしく」「令呪で従わせる」）。英霊ごとに反応が違い、<b>絆の初期値が大きく変わります</b>。「真名は？」に名乗りたがりの英霊は答え、隠したがる英霊は嫌がります。令呪で従わせれば真名も言わせられますが、絆は大きく下がります。</li>
  <li>状況が変わると<b>重大な選択</b>が提示されます：協定の申し出（「申し出」を「都度選ぶ」にした場合）、強敵の正体判明（決戦を挑む／避ける／手を組む）、主従の危機（令呪で従わせる／腹を割って話す）、願いの衝突、監督役の討伐令、英霊を失った後の身の振り方、はぐれサーヴァントとの再契約、監督役への疑念（告発／取引）。</li>
  <li>選択肢の画面は「ログを見てから選ぶ」で一旦閉じられます。もう一度「再生」か文章を押すと、再び表示されます。</li>
</ul>
<h3>監督役</h3>
<ul>
  <li>教会にいる監督役は、脱落を全陣営に通達し、騒乱度の高い戦いの当事者に警告し、警告が重なった陣営には<b>討伐令</b>（倒した陣営に、監督役が預かる<b>預託令呪</b>から一画）を出します。討伐令は1回の聖杯戦争で<b>3回まで</b>。監督役は<b>霊器盤</b>で現界中のクラスを把握しており、決断「監督役に会いに行く」で情報を聞き出したり、保護を求めたりできます。</li>
  <li>監督役には裏の顔があることも：<b>裏マスター</b>（主を失ったはぐれサーヴァントと密かに契約し、隠れた陣営として潜伏。終盤に正体を現して参戦）／<b>聖杯狙い</b>（都合のいい陣営を討伐令の標的にし、情報を横流しし、保護したマスターの令呪を回収する）。</li>
  <li>不審な兆候を見るたびに「疑念」が溜まり（「情報」タブの「地図・監督役」で確認できます）、一定を超えると告発・取引の選択が来ます。</li>
</ul>
<h3>召喚形式・真名の開示・はぐれと再契約</h3>
<ul>
  <li><b>召喚形式</b>：触媒召喚（聖遺物で狙った英霊を呼ぶ。真名は最初から分かるが、触媒の噂が他陣営に漏れる）／縁召喚（真名は英霊が明かすまで分からない。絆は高めから）／偶発召喚（事故のような召喚。真名はなかなか明かされない）。</li>
  <li>真名を知らないうちは、自分の英霊も「セイバー（真名未開示）」と表示され、願いも語られず、宝具の支援にも踏み切りにくくなります。絆が召喚形式ごとのしきい値を超える、宝具の真名解放を目の当たりにする、敵に真名を突きつけられる――のいずれかで<b>真名開示</b>が起きます。</li>
  <li><b>出自</b>：巻き込まれマスター（一般人。戦いに不慣れで、偶発召喚になりやすい。英霊は「守ってやらねば」と思う）。サンプルでは朝倉 灯と宝蔵院胤栄の組です。</li>
  <li>英霊が倒れてもマスターが生きていれば<b>英霊を失ったマスター</b>に、マスターが倒れれば英霊は<b>はぐれサーヴァント</b>になります。両者が同じか隣のエリアで出会うと、令呪が残っていれば<b>再契約</b>できます（主人公も英霊を失った後に復帰できます）。再契約できないまま時間が経つと、マスターは教会に保護を求めて退場します。</li>
  <li>設定テキストで、マスターを「サーヴァント: なし」にすると英霊を持たずに参加し、英霊を「出自: はぐれ」にするとマスター不在で参加します。</li>
</ul>
<h3>舞台のランダム生成</h3>
<ul>
  <li>聖杯戦争の舞台となる街は、シードからランダムに生成されます（上部の「舞台」で、設定テキストのロケーションを使う従来の方式にも切り替えられます）。</li>
  <li>街の骨格は 港湾都市／山間の盆地／川沿いの城下町／島の町／湖畔の古都。海岸線・川筋・山並みの形はシードで揺らぐので、同じ骨格でも毎回違う地形になります。市の名前と地名もランダムです。</li>
  <li>区画は地形（海岸・河川・山地・森林・湖沼・市街・郊外・工業地帯・平野）に合ったものが置かれます。マスターの拠点は地形の合う場所に組み込まれ、家名の入った屋敷以外はこの街の地名で付け直されます。</li>
  <li><b>接続（道）</b>には種類があります：大通り・道路・路地・橋・地下道・山道・海沿いの道・海路・産業道路。移動のしやすさ、援軍・途中参戦の来やすさ、剣戟の聞こえやすさ、撤退時の逃げやすさが変わります（「マップ詳細」ONで道の種類が地図に出ます）。</li>
  <li><b>気候</b>（濃霧・豪雪・長雨・猛暑・晴天・冴えた月夜）は、見晴らし・奇襲・遭遇率・魔力回復・痕跡の残り方・撤退などに効きます。</li>
  <li><b>騒乱度</b>は、区画の<b>見晴らし</b>（開けた場所・高所は目立ち、地下・森・路地は目立たない。気候でも変化）と<b>霊地の格</b>で溜まりやすさ・静まりやすさが決まり、戦った英霊の<b>霊格</b>が高いほど大きく上がります。霊格の高い英霊は居座るだけで騒乱を呼び、静まりにくくします。</li>
  <li><b>年齢</b>：人間キャラの年齢層（少年少女・若者・壮年・老練）で練度に補正がかかり、英霊との相性や会話の台詞も変わります。</li>
</ul>
<h3>乱戦（混戦）</h3>
<ul>
  <li>戦闘が起きたエリアには<b>騒乱度</b>が溜まり、戦域図に赤い波紋で表示されます。フェイズごとに少しずつ静まります。</li>
  <li>近く（2マス以内）にいる陣営は、方針（攻勢・気配探り・暗躍・痕跡調査・偵察）と性格に応じて、騒ぎに<b>引き寄せられます</b>。</li>
  <li>同じエリアに居合わせた第三陣営は、性格・方針・宿敵の有無で<b>乱入</b>するかを決めます。隣のエリアからは2ラウンド目に<b>途中参戦</b>することも。三つ巴以上の<b>乱戦</b>になります。</li>
  <li>乱戦では、各英霊が毎回狙う相手を選び直します（弱った相手・強敵・宿敵・敵視している相手）。強い相手がいると、敵同士がその場限りで<b>即席共闘</b>することもあります。乱入の口上、横槍への怒り、狙いの切り替え、漁夫の利などの掛け合いが入ります。</li>
  <li>戦闘の近く（1マス以内）にいる陣営は剣戟を聞きつけ、方針「使い魔偵察」なら2マス先まで、交戦した英霊の<b>手がかり</b>を得ます。直前に戦った英霊の噂も集めやすくなります。</li>
  <li>残り2騎になると、協定はすべて解消され、話し合いもなくなります（聖杯は一つ）。</li>
</ul>
<h3>ログの読み方</h3>
<ul>
  <li>「1ターン進行」で生まれたログは、すぐには全部出ません。<b>文章を押す</b>と1件ずつ、「…」の<b>区切りまで</b>で1つの状況（交戦や移動など）の終わりまで、<b>すべて表示</b>で残りを一気に表示します。</li>
  <li><b>自動再生</b>をONにすると自動で進みます。「読書ペース」「ゆっくり読む」は文章の長さに合わせて待ち時間が伸びます（長い地の文はじっくり、短い台詞はテンポよく）。ONのまま次のターンを進めると、そのまま自動で流れます。<b>読み終えたら、ログをタップすると待たずに次の行へ進めます。</b>区切り・見出しなど決まった形の行は、待たずに続けて出ます。</li>
  <li>点線の区切りは「1つの状況の終わり」、金色の帯は「昼／夜フェーズの終わり」です。「内部数値」ONでは、そこまでの霊基・魔力・令呪などの増減が併記されます。</li>
  <li>陣営カードと戦域図は、区切りが表示された時点の状態で更新されます（ログより先に結果が見えないように）。</li>
  <li>ログを上にさかのぼって読んでいる間は自動で下へ飛びません。「▼ 新しいログ」を押すと最新へ戻ります。</li>
</ul>
<h3>シード値について</h3>
<p>同じシード・同じ設定・同じ方針の操作なら、マップも戦闘結果もログも完全に同じになります。気になる展開があったらシードをメモしておけば、何度でも再現できます。</p>
<h3>行動方針</h3>
<ul>
  <li><b>攻勢</b>：近い敵へ向かう。遭遇率アップ。</li>
  <li><b>偵察</b>：未踏エリアを巡る。撤退しやすい。</li>
  <li><b>防衛</b>：拠点へ戻る。防御と回復アップ。</li>
  <li><b>霊地確保</b>：格の高い霊地へ向かい、誰もいなければ霊脈を押さえる（毎フェイズ魔力ボーナス）。</li>
  <li><b>温存</b>：動かず魔力を大きく回復。宝具は使わない。</li>
  <li><b>暗躍</b>：マスター自らが策を巡らす。人間の介入率・奇襲率アップ。</li>
</ul>
<h3>人間と英霊の格差</h3>
<p>生身のマスターの攻撃は、基本的に英霊へ0.08倍程度しか通りません。ただし<b>奇襲の成立・地の利・策謀・魔術（相手の対魔力で減衰）・英霊の消耗や魔力不足</b>が重なると、補正は最大1.0倍まで上がり、肉薄や逆転が起こり得ます。「ログに計算根拠」をONにすると、格差補正の内訳が見られます。</p>
<h3>テキスト設定の書き方（抜粋）</h3>
<ul>
  <li><code>[サーヴァント]</code> <code>[マスター]</code> <code>[ロケーション]</code> の見出しで区切り、<code>キー: 値</code> で書きます。</li>
  <li>能力値は <code>パラメータ: 筋力A 耐久B 敏捷B 魔力C 幸運B 宝具A+</code> のように1行で書けます。</li>
  <li>宝具は <code>宝具: 名前 | ランク | 種別 | 説明</code>。説明文の「対軍」「対城」「召喚」「固有結界」などのキーワードが強さ・燃費に反映されます。</li>
  <li>因縁は <code>因縁: 相手ID=宿敵(メモ), 相手ID=敬意</code>。無い場合は出典タグの対立・一致から自動で関係が決まります。</li>
  <li>固有の台詞は <code>dialogue.関係タイプ.状況: 「台詞」|「別の台詞」</code>（状況＝遭遇/攻撃/宝具/劣勢/勝利/脱落）。無ければ口調に合った汎用台詞で補完されます。</li>
  <li>JSON欄には <code>{"servants":[…],"masters":[…],"locations":[…]}</code> の形でAI生成データをそのまま貼れます。</li>
</ul>`;

// ---------- 起動 ----------
function init() {
  renderChangelog(); // バージョン情報と更新履歴
  const st = loadStore();
  if (st.texts) {
    $('txtServants').value = st.texts.s ?? SAMPLE_SERVANTS;
    $('txtMasters').value = st.texts.m ?? SAMPLE_MASTERS;
    $('txtLocations').value = st.texts.l ?? SAMPLE_LOCATIONS;
    $('txtJson').value = st.texts.j ?? SAMPLE_JSON;
  } else fillSamples();
  if (st.opt) { Object.assign(app.opt, st.opt); delete app.opt.logMine; }
  if (!st.optV2) { app.opt.stats = true; saveStore({ opt: app.opt, optV2: true }); } // 内部数値は既定で表示（真名は別）
  if (!st.optV3) { app.opt.foldDaily = false; saveStore({ opt: app.opt, optV3: true }); } // 日常の場面は省略しない（作者 12-17：聖杯戦争の追体験）。まとめたい人は設定で
  if (st.policy) app.policy = POLICIES[st.policy] ? st.policy : '自動'; // 統合された方針（痕跡調査・気配探り）は自動に戻す
  if (st.diplomacy) app.diplomacy = st.diplomacy;
  if (st.life) app.life = st.life;
  if (st.encMode) app.encMode = st.encMode;
  if (st.npcMode) app.npcMode = st.npcMode;
  if (Array.isArray(st.arcanaForce)) app.arcanaForce = st.arcanaForce;
  if (st.warSize) app.warSize = st.warSize;
  if (st.battle) app.battle = st.battle;
  if (st.custom) app.custom = st.custom;
  if (st.pairing) { app.pairing = st.pairing; app.pairShuffle = st.pairShuffle || 0; }
  if (st.difficulty) app.difficulty = st.difficulty;
  if (st.speed) app.speed = st.speed;
  app.classic = !!st.classic;
  applyLayout();
  if (TEXT_SIZES[st.textSize]) app.textSize = st.textSize;
  applyTextSize();
  if (st.balance) $('balanceSelect').value = st.balance;
  if (st.areaCount !== undefined) $('areaCountSelect').value = st.areaCount;
  if (st.mapMode) $('mapModeSelect').value = st.mapMode;
  $('helpView').innerHTML = HELP_HTML;
  bind();
  $('btnTutorialAgain')?.addEventListener('click', async () => { // ≡ メニューの「使い方」：天の声の案内をもう一度
    if (app.state && !app.state.over && app.state.log.length > 30 && !(await askConfirm('いまの聖杯戦争をやめて、天の声の案内から新しく始めます。よろしいですか？（セーブした記録は、あとからロードできます）', { ok: '案内を見る' }))) return;
    stopPlay(); app.custom = { ...(app.custom || {}), on: false }; saveStore({ custom: app.custom }); renderCustomInfo?.();
    startTutorial();
  });
  newGame(st.seed || randomSeedString());
  // タイトル画面：タップでゲームへ（初回はそのあと難易度を選んでもらう）
  const start = () => {
    const t = $('titleScreen'); if (t.hidden) return;
    t.classList.add('leaving');
    setTimeout(() => {
      t.hidden = true;
      const s2 = loadStore();
      if (app.custom?.on) { app.starter = null; if (!s2.difficulty) $('diffModal').hidden = false; else startPlay(); return; } // 自作の主人公：今までどおり
      if (!s2.tutorialDone) { startTutorial(); return; } // 初めて：天の声のチュートリアル
      // 2回目から：英霊は毎回ランダム（ルーラーは除く）
      quickStart();
    }, 350);
  };
  const last = saveInfo('auto');
  if (last) {
    const c = $('btnTitleContinue'); c.hidden = false;
    c.textContent = `つづきから（第${last.day}日・${last.slot}${last.over ? '・終結' : ''} ／ ${last.master}）`;
    c.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = $('titleScreen'); t.classList.add('leaving');
      setTimeout(() => { if (loadDirect('auto')) t.hidden = true; else t.classList.remove('leaving'); }, 350); // 開けない時は、黙って新しいゲームを始めずタイトルに残る
    });
  }
  $('titleScreen').addEventListener('click', start);
  $('titleScreen').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } });
  $('titleScreen').focus();
  $('titleVoice')?.addEventListener('click', (e) => e.stopPropagation());
  showTitleVoice();
}
init();
