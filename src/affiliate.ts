// ==========================================
// アフィリエイトID設定（取得したものを入力してください）
// ==========================================

// ① 本家サービスを直接使う場合
const AMAZON_TAG = '';           // 例: 'kagotto-22'
const RAKUTEN_AFFILIATE_ID = '5ad8f0a9.60ae2480.5ad8f0aa.e4cb2370'; // 例: '12345678.abcdef12.12345678.abcdef12'

// ② もしもアフィリエイト経由で使う場合（入力するとこちらが優先されます）
const MOSHIMO_AMAZON_AID = '';   // 例: '1234567'（Amazon提携のa_id）
const MOSHIMO_RAKUTEN_AID = '';  // 例: '1234567'（楽天提携のa_id）

// ==========================================
// 検索キーワード整形＆リンク生成ロジック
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