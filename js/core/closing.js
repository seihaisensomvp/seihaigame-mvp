// 場面の結び（C・作者 12-15）：自分の陣営が戦った後、区切り線の直前に「どうなったか」と「こちらの様子」を1行ずつ
const S = (f) => `{{S:${f.id}}}`;

export const CLOSING = {
  foeDown: ['{敵}の気配が、消えた。残る英霊が、一騎減った。', '勝った。{敵}はもう、この戦争のどこにもいない。'],
  foeFled: ['{敵}は退いた。手傷を負わせたまま、逃がした。', '背を向けたのは{敵}のほうだった。深追いはしなかった。'],
  weFled: ['退いた。{英霊}も{主人公}も、生きてここを離れた。', '退くしかなかった。{敵}との勝負は、持ち越しになった。'],
  draw: ['決着はつかなかった。{敵}の真名は、まだ分からない。'],
  drawKnown: ['決着はつかなかった。だが、{敵}の真名は、もうこちらの手にある。'], // 整え直し①（作者 OK 12-16）：何が変わったかを言う
  meleeDown: ['乱戦の果てに、{敵}が落ちた。{英霊}は、まだ立っている。', '混戦の中で一騎が消えた。生き残った者たちは、互いを測りながら散っていった。'],
  hp: [[0.7, '{英霊}の霊基には、まだ余裕がある。'], [0.35, '{英霊}は、浅くない手傷を負った。'], [0, '{英霊}の霊基が軋んでいる。次に戦えば、持ちこたえられるか分からない。']],
};

/** 結末の種類（決まらなければ null） */
export function closingKind(me, foes, areaId, melee) {
  if (!me?.alive) return null;
  const down = foes.filter((f) => !f.alive);
  if (down.length) { // 自分が討った相手を先に。ほかの陣営が討っただけなら others（「討った」とは語らない）
    const foe = down.find((f) => f.killedBy === me.id) || down.find((f) => !f.killedBy) || down[0];
    return { kind: melee ? 'meleeDown' : 'foeDown', foe, ...(foe.killedBy && foe.killedBy !== me.id ? { others: true } : {}) };
  }
  if (me.location !== areaId) return { kind: 'weFled', foe: foes[0] };
  const stay = foes.filter((f) => f.alive && f.location === areaId);
  if (!stay.length) return { kind: 'foeFled', foe: foes[0] };
  return { kind: 'draw', foe: foes[0] };
}

/** 結びの2行（文字列の配列）。選び分けは乱数を使わない（勝率などの道筋を変えない） */
export function closingLines(state, me, foes, areaId, melee, cause = null, recall = null) {
  const k = closingKind(me, foes, areaId, melee);
  if (!k) return [];
  const fill = (t) => t.replace(/\{敵\}/g, S(k.foe)).replace(/\{英霊\}/g, S(me)).replace(/\{主人公\}/g, me.master.name);
  const pool = CLOSING[k.kind === 'draw' && state.intel?.[me.id]?.[k.foe?.id]?.revealed ? 'drawKnown' : k.kind];
  const pick = pool[((state.phaseIndex || 0) + areaId.length + (state.turn || 0)) % pool.length];
  const r = me.sMaxHp ? me.sHp / me.sMaxHp : 1;
  const hp = CLOSING.hp.find(([min]) => r >= min)[1];
  const c = !k.others && ['foeDown', 'foeFled', 'meleeDown'].includes(k.kind) && cause ? cause(k.foe) : null; // 勝った時だけ、勝負を分けたもの（語り部 段階3）
  const head = (!k.others && recall?.(k.kind, k.foe)) || fill(pick); // 前の出来事を呼び戻す（語り部 段階4）
  return [head, ...(c ? [c] : []), fill(hp)];
}
