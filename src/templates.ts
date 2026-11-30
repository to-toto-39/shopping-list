export type EventType = 'bbq' | 'glamping' | 'party';

export type TemplateItem = {
  name: string;
  category: 'food' | 'gear'; // 食材か備品か（後でアフィリエイト導線に活かせます）
};

export const EVENT_OPTIONS: { id: EventType; label: string; emoji: string }[] = [
  { id: 'bbq', label: 'BBQ', emoji: '🍖' },
  { id: 'glamping', label: 'グランピング', emoji: '⛺' },
  { id: 'party', label: 'ホムパ', emoji: '🎉' },
];

// イベント種別と人数から、目安量つきのリストを自動計算する関数
export const generateTemplateItems = (type: EventType, people: number): TemplateItem[] => {
  const meatKg = ((people * 250) / 1000).toFixed(1); // 1人250g目安
  const drinkLiters = Math.ceil(people * 1.5);       // 1人1.5L目安
  const charcoalKg = Math.ceil(people / 2) * 1.5;    // 2人で1.5kg目安

  if (type === 'bbq') {
    return [
      { name: `お肉（目安 ${meatKg}kg）`, category: 'food' },
      { name: `焼きそば（${Math.ceil(people * 0.7)}玉）`, category: 'food' },
      { name: `野菜セット（${people}人分）`, category: 'food' },
      { name: `飲み物（目安 ${drinkLiters}L）`, category: 'food' },
      { name: '焼肉のタレ・塩コショウ', category: 'food' },
      { name: `紙皿・紙コップ・割り箸（${people * 2}セット）`, category: 'gear' },
      { name: `炭（目安 ${charcoalKg}kg）＆着火剤`, category: 'gear' },
      { name: 'トング・アルミホイル', category: 'gear' },
      { name: 'ゴミ袋・ウェットティッシュ', category: 'gear' },
    ];
  }

  if (type === 'glamping') {
    return [
      { name: `お酒・ソフトドリンク（目安 ${drinkLiters}L）`, category: 'food' },
      { name: `おつまみ・スナック（${Math.ceil(people * 1.5)}袋）`, category: 'food' },
      { name: `翌朝のパン・コーヒー（${people}人分）`, category: 'food' },
      { name: 'マシュマロ・クラッカー（焚き火用）', category: 'food' },
      { name: '虫除けスプレー', category: 'gear' },
      { name: 'モバイルバッテリー・延長コード', category: 'gear' },
      { name: 'ボードゲーム・トランプ', category: 'gear' },
      { name: 'ウェットティッシュ・ゴミ袋', category: 'gear' },
    ];
  }

  // party（ホームパーティー）
  return [
    { name: `メイン料理・ピザ等（${people}人分）`, category: 'food' },
    { name: `お酒・ソフトドリンク（目安 ${drinkLiters}L）`, category: 'food' },
    { name: `お菓子・おつまみ（${Math.ceil(people * 1.5)}袋）`, category: 'food' },
    { name: '氷（ロックアイス 1〜2袋）', category: 'food' },
    { name: `紙皿・紙コップ・割り箸（${people * 2}セット）`, category: 'gear' },
    { name: 'キッチンペーパー・ゴミ袋', category: 'gear' },
    { name: 'ボードゲーム・カードゲーム', category: 'gear' },
  ];
};