import { useState } from 'react';

type LegalModalType = 'privacy' | 'terms' | null;

const FEEDBACK_FORM_URL = 'https://forms.gle/P14bUDuM9Tbuf8XKA';

export function Footer() {
  const [modalType, setModalType] = useState<LegalModalType>(null);

  return (
    <>
      {/* フッター本体（Walica風のダーク背景） */}
      <footer
        style={{
          marginTop: '40px',
          marginLeft: '-20px',
          marginRight: '-20px',
          marginBottom: '-20px',
          padding: '28px 20px 90px', // 右下の「＋」ボタンと重ならないよう下余白を確保
          backgroundColor: '#1a1a2e',
          color: '#ccc',
          fontSize: '12px',
        }}
      >
        {/* フィードバックボタン */}
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <a
            href={FEEDBACK_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-block',
              padding: '8px 18px',
              borderRadius: '20px',
              border: '1px solid rgba(255,255,255,0.25)',
              backgroundColor: 'rgba(255,255,255,0.08)',
              color: '#fff',
              textDecoration: 'none',
              fontSize: '12px',
              fontWeight: 'bold',
            }}
          >
            💬 ご意見・バグ報告はこちら
          </a>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '20px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => setModalType('privacy')}
            style={{ background: 'none', border: 'none', color: '#eee', cursor: 'pointer', fontSize: '12px', padding: 0, textDecoration: 'underline' }}
          >
            プライバシーポリシー
          </button>
          <button
            type="button"
            onClick={() => setModalType('terms')}
            style={{ background: 'none', border: 'none', color: '#eee', cursor: 'pointer', fontSize: '12px', padding: 0, textDecoration: 'underline' }}
          >
            利用規約
          </button>
          <a
            href={window.location.pathname}
            style={{ color: '#eee', textDecoration: 'underline' }}
          >
            新しいグループを作成
          </a>
        </div>
        <div style={{ textAlign: 'center', color: '#888', fontSize: '11px' }}>
          © 2026 Kagotto
        </div>
      </footer>

      {/* プライバシーポリシー・利用規約モーダル */}
      {modalType && (
        <div
          onClick={() => setModalType(null)}
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px', zIndex: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: 'white', padding: '22px', borderRadius: '12px',
              width: '100%', maxWidth: '380px', maxHeight: '80vh', overflowY: 'auto',
              color: '#333', fontSize: '13px', lineHeight: 1.7,
            }}
          >
            {modalType === 'privacy' ? (
              <>
                <h2 style={{ marginTop: 0, fontSize: '17px', borderBottom: '1px solid #eee', paddingBottom: '8px' }}>
                  プライバシーポリシー
                </h2>
                <p><strong>1. データの取り扱い</strong><br />
                  当サービスで作成された買い出しリストおよびメンバー名は、URLを知っているユーザー間で共有・同期するためにデータベース（Firebase）へ保存されます。個人情報や機密情報の入力はお控えください。</p>
                <p><strong>2. 広告の配信について</strong><br />
                  当サービスでは、第三者配信の広告サービス（Google AdSense等）およびアフィリエイトプログラム（Amazonアソシエイト、楽天アフィリエイト等）を利用する場合があります。広告配信事業者は、ユーザーの興味に応じた広告を表示するためにCookieを使用することがあります。</p>
                <p><strong>3. アクセス解析について</strong><br />
                  当サービスでは、サービス改善のためにGoogle Analyticsを利用しています。データ収集のためにCookieが使用されますが、個人を特定する情報は含まれません。</p>
                <p><strong>4. 免責事項</strong><br />
                  当サービスの利用によって生じた損害等について、運営者は一切の責任を負いかねます。</p>
              </>
            ) : (
              <>
                <h2 style={{ marginTop: 0, fontSize: '17px', borderBottom: '1px solid #eee', paddingBottom: '8px' }}>
                  利用規約
                </h2>
                <p><strong>1. サービス内容</strong><br />
                  当サービスは、ユーザー間で買い出しリストを共有・編集できる無料Webツールです。</p>
                <p><strong>2. 禁止事項</strong><br />
                  法令または公序良俗に違反する内容の入力、サーバーに過度な負荷をかける行為、その他運営者が不適切と判断する行為を禁止します。</p>
                <p><strong>3. サービスの変更・停止</strong><br />
                  運営者は、事前の通知なくサービスの内容変更や提供の停止を行うことができるものとします。</p>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button
                onClick={() => setModalType(null)}
                style={{ padding: '8px 18px', borderRadius: '6px', border: 'none', backgroundColor: '#333', color: 'white', cursor: 'pointer', fontWeight: 'bold' }}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}