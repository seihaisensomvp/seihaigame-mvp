// =============================================================
// roleDetail.js — 追加ロールの詳細（所属・宗派・扱う品など）と、戦う人の得物
//   効果（fx）は data/mystic.js と同じ形（prof・power・intelMul・homeDef・bondMul・areaTags・retreat・heal）
//   items：最初の持ち物に足す品／fighter：得物の種類を選べる（WEAPON_SETS のキー）
// =============================================================
export const ROLE_DETAIL = {
  学生: {
    高校・運動部: { prof: { body: 0.3 }, note: '鍛えた身体。走るのも、殴り合いも、少しは自信がある' },
    高校・文化部: { prof: { observe: 0.2, scheme: 0.1 }, note: '観察と工夫が得意。人の話をよく聞いている' },
    大学・研究室: { prof: { observe: 0.3 }, intelMul: 1.05, note: '調べることが仕事。伝承の裏取りも苦にならない' },
    魔術の学び舎: { prof: { magic: 0.3 }, note: '表の学校とは別に、魔術を学ぶ場所に籍を置いている' },
  },
  軍人: {
    歩兵: { prof: { body: 0.3 }, items: ['bulletVest'], fighter: '軍人', note: '基本に忠実な兵士。体力と規律がある' },
    特殊部隊: { prof: { ambush: 0.4, body: 0.2 }, items: ['bulletVest', 'smokeBomb'], fighter: '軍人', note: '潜入と奇襲の訓練を受けている' },
    衛生兵: { heal: 1, items: ['medkit', 'medkit'], fighter: '軍人', note: '傷の手当てに慣れている' },
  },
  宗教家: {
    '聖堂教会（代行者）': { prof: { body: 0.3 }, items: ['stabVest'], fighter: '代行者', note: '教会の戦う信徒。異端と怪異を狩る' },
    '聖堂教会（神父・修道女）': { bondMul: 1.05, overseer: true, note: '祈りと告解を務める。監督役とは同じ教会の人間だ' },
    神道の神職: { areaTags: ['神社'], prof: { observe: 0.1 }, note: '社を守る家の者。神社では心が澄む' },
    仏門の僧: { prof: { observe: 0.2 }, fearGuard: true, note: '修行を積んだ心は、恐れに揺らぎにくい' },
    新しい教団: { prof: { scheme: 0.3 }, intelMul: 1.05, note: '信徒の伝手で、噂がよく集まる' },
  },
  商人: {
    骨董: { items: ['luckyCharm', 'familiarCatalyst'], note: '古い品の目利き。曰く付きの品も扱う' },
    薬: { items: ['medkit', 'healCharm'], heal: 1, note: '薬と治療の品に通じている' },
    武器: { items: ['pistol'], fighter: '傭兵', note: '表に出せない品も扱う。得物には困らない' },
    情報: { intelMul: 1.1, note: '情報こそが商品。噂の出どころを辿るのが得意' },
    宝石: { items: ['jewel', 'jewel'], note: '宝石を扱う。魔力を溜めるのに向いた石も手元にある' },
  },
  公務員: {
    警察官: { prof: { observe: 0.2 }, items: ['pistol'], note: '捜査の心得と、支給の拳銃がある' },
    役所勤め: { intelMul: 1.05, note: '書類と記録から、人の動きが見える' },
    自衛官: { prof: { body: 0.3 }, items: ['bulletVest'], fighter: '軍人', note: '鍛えられた身体と、規律' },
  },
  雇われ: {
    魔術使いの傭兵: { prof: { ambush: 0.3 }, items: ['bulletVest'], fighter: '傭兵', note: '金で雇われて戦う、魔術使いの傭兵' },
    用心棒: { prof: { body: 0.3 }, fighter: '用心棒', note: '腕っぷしで食べている' },
    秘書: { prof: { scheme: 0.3 }, note: '段取りと根回しが得意' },
  },
  アウトロー: {
    裏社会の顔役: { prof: { scheme: 0.3 }, items: ['pistol'], note: '裏の伝手が広い' },
    情報屋: { intelMul: 1.1, note: '売り物は噂と秘密' },
    運び屋: { retreat: 0.04, items: ['smokeBomb'], note: '逃げ足と抜け道には自信がある' },
  },
};

/** 戦う人の得物（キャラメイクで選ぶ）。最初の武器になる */
export const WEAPON_SETS = {
  執行者: ['enchantedBlade', 'runeDaggers', 'shotgun', 'gandRing', 'grimoire'],
  代行者: ['kokuken', 'blessedBlade', 'combatKnife', 'throwingKnives'],
  傭兵: ['pistol', 'shotgun', 'rifle', 'combatKnife', 'revolver', 'crossbow', 'throwingKnives'],
  軍人: ['pistol', 'rifle', 'combatKnife', 'revolver'],
  用心棒: ['combatKnife', 'pipe', 'pistol', 'bokken', 'baton', 'spear', 'katana'],
};
