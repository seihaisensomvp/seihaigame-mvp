// stills.js — 場所の絵の表：場所の種類（geo.js の AREA_TYPES の名前）→ 絵の名前（img/stills/名前_0〜3.jpg）
//   増やす時は、tools/stills/ で絵を作り、ここに1行足すだけ。無い種類は、絵を出さない（今までの細い帯のまま）
export const STILLS = {
  神社: 'shrine',
  裏路地: 'alley',
  学園: 'school',
  廃工場: 'factory',
  教会: 'church',
  洋館: 'mansion',
  城跡: 'castle',
  駅前: 'station',
  港湾倉庫街: 'harbor',
  廃病院: 'hospital',
  霊園: 'cemetery',
};
/** 名前を残した拠点（「霧島邸」など。種類は「ランドマーク」）は、名前の終わりで見分ける */
export const BY_NAME = [[/(邸|洋館)$/, 'mansion']];
export const SLOT_NO = { 朝: 0, 昼: 1, 夕: 2, 夜: 3 };

export function stillName(kind, name, slot) {
  const k = STILLS[kind] || BY_NAME.find(([re]) => re.test(name || ''))?.[1];
  return k && slot in SLOT_NO ? `${k}_${SLOT_NO[slot]}.jpg` : null;
}
