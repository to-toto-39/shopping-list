// ※アフィリエイト登録後に、自分のIDに書き換えてください
const AMAZON_TAG = ''; // 例: 'your-id-22'
const RAKUTEN_AFFILIATE_ID = ''; // 例: '12345678.abcdef12...'

// 「炭（目安 3kg）＆着火剤」のような文字列から、検索に不要なカッコ書きを除去する
const cleanKeyword = (rawName: string): string => {
  return rawName
    .replace(/（.*?）/g, '')
    .replace(/\(.*?\)/g, '')
    .trim();
};

// Amazon検索リンクを生成
export const getAmazonSearchUrl = (itemName: string): string => {
  const keyword = encodeURIComponent(cleanKeyword(itemName));
  const tagParam = AMAZON_TAG ? `&tag=${AMAZON_TAG}` : '';
  return `https://www.amazon.co.jp/s?k=${keyword}${tagParam}`;
};

// 楽天市場検索リンクを生成
export const getRakutenSearchUrl = (itemName: string): string => {
  const keyword = encodeURIComponent(cleanKeyword(itemName));
  const searchUrl = `https://search.rakuten.co.jp/search/mall/${keyword}/`;
  if (!RAKUTEN_AFFILIATE_ID) return searchUrl;
  return `https://hb.afl.rakuten.co.jp/hgc/${RAKUTEN_AFFILIATE_ID}/?pc=${encodeURIComponent(searchUrl)}`;
};