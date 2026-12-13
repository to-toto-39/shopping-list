// ==========================================
// アフィリエイトID設定
// ==========================================

// ① 本家サービスを直接使う場合
const AMAZON_TAG = ''; // 例: 'kagotto-22'
const RAKUTEN_AFFILIATE_ID = '5ad8f0a9.60ae2480.5ad8f0aa.e4cb2370';

// ② もしもアフィリエイト経由で使う場合（入力するとこちらが優先されます）
const MOSHIMO_AMAZON_AID = ''; // 例: '1234567'（Amazon提携のa_id）
const MOSHIMO_RAKUTEN_AID = ''; // 例: '1234567'（楽天提携のa_id）

// ==========================================
// 検索キーワード整形＆表示判定ロジック
// ==========================================

// 「炭（目安 3kg）＆着火剤」→「炭 着火剤」のように検索ヒットしやすい文字列に整える
const cleanKeyword = (rawName: string): string => {
  return rawName
    .replace(/（.*?）/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[＆&・/／]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

// 生鮮・冷蔵キーワードを含んでいてもネット購入対象として優先表示するワード
const NET_FRIENDLY_KEYWORDS = [
  '缶', '瓶', 'ボトル', 'ペットボトル', 'ケース', '箱',
  'チップス', 'せんべい', 'えびせん', 'スナック', '菓子', 'チョコ', 'グミ', 'クッキー', 'ビスケット',
  'ジュース', 'サワー', 'チューハイ', 'ハイボール', 'ビール', '酒', 'ワイン', '茶', 'コーラ', 'コーヒー',
  '炭酸水', 'ミネラルウォーター', '天然水',
  'スープ', 'みそ汁', '味噌汁', 'たれ', 'タレ', 'ソース', 'ドレッシング', 'ポン酢', 'つゆ', 'だし', '出汁',
  'コンソメ', 'チューブ', 'フレーク', '粉末', 'パウダー', 'ミックス', '素', 'ルー', 'レトルト', 'インスタント',
  'カップ', '乾麺', 'パスタ', 'そうめん', '米', 'お米', 'パン粉', '小麦粉', '片栗粉',
  '油', 'オイル', '塩', '砂糖', '醤油', 'しょうゆ', 'みそ', '味噌', 'マヨネーズ', 'ケチャップ',
  'フライパン', 'ペーパー', 'ティッシュ', '洗剤', 'スポンジ', 'ホイル', 'ラップ',
  'ゴミ袋', 'ポリ袋', 'レジ袋', '保存袋', 'ジップロック', '皿', 'コップ', '箸', '炭', '網', '器', '機',
];

// スーパーで直接買う生鮮食品・冷蔵/冷凍品・日配品の除外ワード
const FRESH_FOOD_KEYWORDS = [
  // 肉類
  '肉', '牛', '豚', '鶏', 'ひき肉', '挽肉', 'ミンチ', 'カルビ', 'ロース', 'バラ', 'もも', 'むね',
  'ささみ', '手羽', 'タン', 'ホルモン', 'レバー', 'ハラミ', 'ベーコン', 'ハム', 'ウインナー',
  'ソーセージ', 'フランクフルト', 'ステーキ', '焼き鳥', 'やきとり', 'スペアリブ', '生ハム',
  // 魚介類
  '魚', '刺身', 'さしみ', 'マグロ', 'まぐろ', 'サーモン', '鮭', 'しゃけ', 'サケ', 'ブリ', 'ぶり',
  'タイ', '鯛', 'カツオ', 'かつお', 'アジ', 'あじ', 'サバ', 'さば', 'サンマ', 'さんま',
  'エビ', 'えび', '海老', 'イカ', 'いか', 'タコ', 'たこ', 'ホタテ', 'ほたて', '貝', 'あさり', 'しじみ',
  '牡蠣', 'カニ', 'かに', '蟹', 'しらす', '明太子', 'たらこ', 'いくら', '干物', '切り身', '海鮮',
  // 野菜・果物
  '野菜', 'キャベツ', 'レタス', '白菜', 'はくさい', 'ネギ', 'ねぎ', '玉ねぎ', 'たまねぎ', '玉葱',
  'じゃがいも', 'ジャガイモ', '人参', 'にんじん', 'ニンジン', '大根', 'だいこん', 'もやし', 'モヤシ',
  'きゅうり', 'キュウリ', 'トマト', 'ピーマン', 'パプリカ', 'なす', 'ナス', '茄子', 'かぼちゃ', 'カボチャ',
  'ほうれん草', '小松菜', '水菜', 'ニラ', 'にら', 'きのこ', 'キノコ', 'しいたけ', '椎茸',
  'えのき', 'エノキ', 'しめじ', 'シメジ', 'まいたけ', '舞茸', 'エリンギ', 'にんにく', 'ニンニク',
  'しょうが', '生姜', 'アボカド', 'ブロッコリー', '枝豆', 'えだまめ', 'とうもろこし', 'トウモロコシ',
  '果物', 'フルーツ', 'りんご', 'リンゴ', 'バナナ', 'ばなな', 'みかん', 'ミカン', 'いちご', 'イチゴ',
  'ぶどう', 'ブドウ', 'スイカ', 'すいか', 'メロン', '桃', '梨', 'キウイ', 'レモン',
  // 冷蔵・日配・冷凍・惣菜
  '牛乳', '卵', 'たまご', 'タマゴ', '豆腐', 'とうふ', '納豆', 'なっとう', 'ヨーグルト', 'チーズ',
  'バター', 'マーガリン', '生クリーム', 'ちくわ', 'かまぼこ', 'はんぺん', 'つみれ', 'こんにゃく',
  'しらたき', '油揚げ', '厚揚げ', 'キムチ', '漬物', '惣菜', 'サラダ', '弁当', 'おにぎり', 'サンドイッチ',
  '寿司', '生麺', 'うどん玉', '中華麺', '焼きそば麺', '餃子の皮', '食パン', 'ロールパン', 'バゲット',
  'アイス', '氷', '冷凍',
];

// Amazon・楽天ボタンを表示すべきアイテムか判定する（生鮮食品以外はtrue）
export const shouldShowAffiliateLinks = (
  itemName: string,
  category?: 'food' | 'gear'
): boolean => {
  if (category === 'gear') return true;

  const cleaned = cleanKeyword(itemName);
  if (!cleaned) return false;

  // 単体の「パン」は日配品として除外
  if (cleaned === 'パン') return false;

  // 加工品・飲料・お菓子・調味料・日用品ワードが含まれていれば表示する
  if (NET_FRIENDLY_KEYWORDS.some((kw) => cleaned.includes(kw))) {
    return true;
  }

  // 生鮮食品・冷蔵品ワードが含まれていれば非表示にする
  if (FRESH_FOOD_KEYWORDS.some((kw) => cleaned.includes(kw))) {
    return false;
  }

  return true;
};

// Amazon検索リンクを生成
export const getAmazonSearchUrl = (itemName: string): string => {
  const keyword = encodeURIComponent(cleanKeyword(itemName));
  const baseSearchUrl = `https://www.amazon.co.jp/s?k=${keyword}`;

  if (MOSHIMO_AMAZON_AID) {
    return `https://af.moshimo.com/af/c/click?a_id=${MOSHIMO_AMAZON_AID}&p_id=170&pc_id=185&pl_id=4062&url=${encodeURIComponent(baseSearchUrl)}`;
  }

  const tagParam = AMAZON_TAG ? `&tag=${AMAZON_TAG}` : '';
  return `${baseSearchUrl}${tagParam}`;
};

// 楽天市場検索リンクを生成
export const getRakutenSearchUrl = (itemName: string): string => {
  const keyword = encodeURIComponent(cleanKeyword(itemName));
  const searchUrl = `https://search.rakuten.co.jp/search/mall/${keyword}/`;

  if (MOSHIMO_RAKUTEN_AID) {
    return `https://af.moshimo.com/af/c/click?a_id=${MOSHIMO_RAKUTEN_AID}&p_id=54&pc_id=54&pl_id=616&url=${encodeURIComponent(searchUrl)}`;
  }

  if (!RAKUTEN_AFFILIATE_ID) return searchUrl;
  return `https://hb.afl.rakuten.co.jp/hgc/${RAKUTEN_AFFILIATE_ID}/?pc=${encodeURIComponent(searchUrl)}&m=${encodeURIComponent(searchUrl)}`;
};