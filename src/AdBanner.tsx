import { useEffect } from 'react';

// ※Google AdSense審査通過後に、発行されたIDをここに入力すると本番広告に切り替わります
const ADSENSE_CLIENT_ID = ''; // 例: 'ca-pub-1234567890123456'
const ADSENSE_SLOT_ID = '';   // 例: '1234567890'

export function AdBanner() {
  useEffect(() => {
    if (!ADSENSE_CLIENT_ID || !ADSENSE_SLOT_ID) return;
    try {
      // @ts-ignore
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // 広告ブロック環境などでのエラーを無視
    }
  }, []);

  // IDが未設定のときは、レイアウト確認用のダミー枠を表示
  if (!ADSENSE_CLIENT_ID || !ADSENSE_SLOT_ID) {
    return (
      <div
        style={{
          margin: '32px 0 24px',
          padding: '24px 16px',
          borderRadius: '10px',
          border: '1px dashed #ccc',
          backgroundColor: '#fafafa',
          textAlign: 'center',
          color: '#888',
          fontSize: '12px',
        }}
      >
        <div style={{ fontWeight: 'bold', marginBottom: '4px', color: '#666' }}>スポンサーリンク（広告枠）</div>
        <div>※AdSense審査通過後、ここに広告が表示されます</div>
      </div>
    );
  }

  // 本番のGoogle AdSense広告枠
  return (
    <div style={{ margin: '32px 0 24px', textAlign: 'center', overflow: 'hidden' }}>
      <div style={{ fontSize: '10px', color: '#999', marginBottom: '4px' }}>スポンサーリンク</div>
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADSENSE_CLIENT_ID}
        data-ad-slot={ADSENSE_SLOT_ID}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}