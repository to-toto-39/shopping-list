import { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { Footer } from './Footer';

type Member = {
  name: string;
  color: string;
};

type Props = {
  colorPalette: string[];
  onEnterRoom: (roomId: string) => void;
};

const FAQ_ITEMS = [
  {
    q: '本当に無料で使えますか？アプリのダウンロードは必要ですか？',
    a: 'はい、すべて無料・登録不要で使えます。ブラウザだけで動くため、アプリのダウンロードやアカウント作成は一切不要です。',
  },
  {
    q: '何人まで参加できますか？',
    a: '人数の上限はありません。16色のカラーパレットに対応しているため、サークルやゼミなどの大人数イベントでも担当者が一目で分かります。',
  },
  {
    q: 'URLを知っている人以外にもリストは見られますか？',
    a: 'いいえ、発行された専用URLを知っているメンバーだけがアクセスできます。ただし、個人情報やパスワードなどの機密情報は入力しないようご注意ください。',
  },
  {
    q: 'AI自動生成はどんなイベントに対応していますか？',
    a: 'BBQやキャンプ、鍋パ、スノボ旅行、宅飲みなど、イベント名と人数を自由に入力するだけで必要な買い出しリストを自動提案します。',
  },
];

export function Onboarding({ colorPalette, onEnterRoom }: Props) {
  const [step, setStep] = useState<'top' | 'create' | 'created'>('top');
  const [groupName, setGroupName] = useState('');
  const [memberInput, setMemberInput] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  const [createdRoomId, setCreatedRoomId] = useState('');
  const [createdTitle, setCreatedTitle] = useState('');
  const [createdUrl, setCreatedUrl] = useState('');
  const [copied, setCopied] = useState(false);

  // FAQアコーディオンの開閉状態
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  // メンバーを追加
  const handleAddMember = () => {
    const trimmed = memberInput.trim();
    if (!trimmed) return;
    const nextColor = colorPalette[members.length % colorPalette.length];
    setMembers([...members, { name: trimmed, color: nextColor }]);
    setMemberInput('');
  };

  // メンバーを削除
  const handleRemoveMember = (index: number) => {
    setMembers(members.filter((_, i) => i !== index));
  };

  // グループを作成してURLを発行
  const handleCreateGroup = async () => {
    if (isCreating) return;
    setIsCreating(true);

    try {
      const newRoomId = Math.random().toString(36).substring(2, 9);
      const finalTitle = groupName.trim() || '買い出しリスト';
      const finalMembers =
        members.length > 0
          ? members
          : [
              { name: 'Aさん', color: colorPalette[0] },
              { name: 'Bさん', color: colorPalette[1] },
            ];

      await setDoc(doc(db, 'rooms', newRoomId), {
        title: finalTitle,
        members: finalMembers,
        createdAt: Date.now(),
      });

      const shareUrl = `${window.location.origin}${window.location.pathname}?room=${newRoomId}`;
      window.history.replaceState(null, '', `${window.location.pathname}?room=${newRoomId}`);

      setCreatedRoomId(newRoomId);
      setCreatedTitle(finalTitle);
      setCreatedUrl(shareUrl);
      setStep('created');
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(createdUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 3500);
  };

  const handleShareLine = () => {
    const text = `「${createdTitle}」の買い出しリストをKagotto!で共有します🛒\n${createdUrl}`;
    const lineUrl = `https://line.me/R/share?text=${encodeURIComponent(text)}`;
    window.open(lineUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      style={{
        maxWidth: '400px',
        margin: '0 auto',
        padding: step === 'top' ? '40px 20px 20px' : '24px 20px',
        fontFamily: 'sans-serif',
        minHeight: '100vh',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: step === 'top' ? 'flex-start' : 'center',
      }}
    >
      {/* 1. トップ画面（LP） */}
      {step === 'top' && (
        <div>
          {/* ファーストビュー */}
          <div style={{ textAlign: 'center' }}>
            <img
              src="/logo.jpg"
              alt="Kagotto!"
              style={{ width: '240px', maxWidth: '80%', height: 'auto', margin: '0 auto 12px', display: 'block' }}
            />
            <p style={{ fontSize: '13px', fontWeight: 'bold', color: '#F07D0D', margin: '0 0 12px', letterSpacing: '0.05em' }}>
              みんなで買い出しリスト
            </p>
            <p style={{ fontSize: '14px', color: '#666', lineHeight: 1.7, margin: '0 0 28px' }}>
              登録不要・URLを共有するだけ。<br />
              BBQや旅行、宅飲みの買い出しを<br />
              AI提案＆リアルタイム同期でサクッと分担！
            </p>

            <button
              onClick={() => setStep('create')}
              style={{
                width: '100%',
                padding: '16px',
                borderRadius: '30px',
                border: 'none',
                backgroundColor: colorPalette[0],
                color: 'white',
                fontSize: '16px',
                fontWeight: 'bold',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(240, 125, 13, 0.35)',
              }}
            >
              グループを作成してはじめる
            </button>

            <div style={{ marginTop: '32px', display: 'flex', flexDirection: 'column', gap: '10px', textAlign: 'left', backgroundColor: '#fafafa', padding: '16px', borderRadius: '12px', border: '1px solid #eee', fontSize: '13px', color: '#555' }}>
              <div>✨ <strong>AI自動生成</strong>：イベント名から買うものを一括提案</div>
              <div>🎲 <strong>ランダム割り振り</strong>：未定の買い出しを公平に担当決め</div>
              <div>🔗 <strong>URL共有のみ</strong>：アプリDL・ログインは一切不要</div>
            </div>
          </div>

          {/* 使い方 3ステップ */}
          <section style={{ marginTop: '48px' }}>
            <h2 style={{ fontSize: '18px', textAlign: 'center', margin: '0 0 20px', color: '#222' }}>
              かんたん3ステップ
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[
                {
                  num: '1',
                  title: 'グループを作ってURLをシェア',
                  desc: 'イベント名とメンバーを入れてURLを発行。LINEグループに貼るだけで全員が参加できます。',
                },
                {
                  num: '2',
                  title: '買うものをAI提案・手入力で追加',
                  desc: '「たこパ 6人」のように入れるだけでAIがリストを自動作成。個数指定の手入力もOK。',
                },
                {
                  num: '3',
                  title: '担当を決めてリアルタイムチェック',
                  desc: '色分けで担当が一目瞭然。買い終わったものをタップすると全員の画面に即座に反映されます。',
                },
              ].map((item) => (
                <div
                  key={item.num}
                  style={{
                    display: 'flex',
                    gap: '12px',
                    alignItems: 'flex-start',
                    padding: '14px',
                    backgroundColor: '#fff',
                    borderRadius: '12px',
                    border: '1px solid #eee',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                  }}
                >
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      backgroundColor: '#FFF3E0',
                      color: '#E65100',
                      fontWeight: 'bold',
                      fontSize: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {item.num}
                  </div>
                  <div>
                    <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#222', marginBottom: '4px' }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: '12px', color: '#666', lineHeight: 1.6 }}>
                      {item.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* よくある質問（FAQ） */}
          <section style={{ marginTop: '48px' }}>
            <h2 style={{ fontSize: '18px', textAlign: 'center', margin: '0 0 18px', color: '#222' }}>
              よくある質問
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {FAQ_ITEMS.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      border: '1px solid #eee',
                      borderRadius: '10px',
                      backgroundColor: '#fff',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      style={{
                        width: '100%',
                        padding: '14px',
                        background: 'none',
                        border: 'none',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: 'bold',
                        color: '#222',
                      }}
                    >
                      <span>Q. {faq.q}</span>
                      <span style={{ color: '#999', fontSize: '14px', flexShrink: 0 }}>
                        {isOpen ? '−' : '＋'}
                      </span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: '0 14px 14px', fontSize: '12px', color: '#555', lineHeight: 1.7, borderTop: '1px solid #f5f5f5', paddingTop: '10px' }}>
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 下部CTA */}
          <div style={{ marginTop: '40px', textAlign: 'center' }}>
            <button
              onClick={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setStep('create');
              }}
              style={{
                width: '100%',
                padding: '15px',
                borderRadius: '30px',
                border: 'none',
                backgroundColor: colorPalette[0],
                color: 'white',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(240, 125, 13, 0.3)',
              }}
            >
              さっそくグループを作成する →
            </button>
          </div>

          <Footer />
        </div>
      )}

      {/* 2. グループ作成画面 */}
      {step === 'create' && (
        <div>
          <button
            onClick={() => setStep('top')}
            style={{ background: 'none', border: 'none', color: '#666', fontSize: '13px', cursor: 'pointer', padding: 0, marginBottom: '16px' }}
          >
            ← 戻る
          </button>

          <h2 style={{ fontSize: '22px', margin: '0 0 24px', color: '#222' }}>グループを作成</h2>

          {/* グループ名 */}
          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#444', marginBottom: '8px' }}>
              グループ名（イベント名）
            </label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="例：秋のBBQ、忘年会、スノボ旅行"
              style={{ width: '100%', padding: '12px', fontSize: '16px', borderRadius: '8px', border: '1px solid #ccc', boxSizing: 'border-box' }}
            />
          </div>

          {/* メンバー追加 */}
          <div style={{ marginBottom: '28px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#444', marginBottom: '8px' }}>
              メンバーの名前を追加
            </label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <input
                type="text"
                value={memberInput}
                onChange={(e) => setMemberInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleAddMember();
                  }
                }}
                placeholder="例：しょう"
                style={{ flexGrow: 1, minWidth: 0, padding: '10px 12px', fontSize: '16px', borderRadius: '8px', border: '1px solid #ccc' }}
              />
              <button
                type="button"
                onClick={handleAddMember}
                style={{ padding: '10px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#333', color: 'white', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
              >
                追加
              </button>
            </div>

            {members.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#888', margin: '4px 0 0' }}>
                ※あとから編集・追加もできます
              </p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {members.map((member, index) => (
                  <div
                    key={index}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px', backgroundColor: '#f5f5f5', borderRadius: '20px', fontSize: '13px' }}
                  >
                    <div style={{ width: '12px', height: '12px', backgroundColor: member.color, borderRadius: '3px' }}></div>
                    <span>{member.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(index)}
                      style={{ background: 'none', border: 'none', color: '#999', cursor: 'pointer', fontSize: '14px', padding: '0 2px' }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={handleCreateGroup}
            disabled={isCreating}
            style={{
              width: '100%',
              padding: '15px',
              borderRadius: '30px',
              border: 'none',
              backgroundColor: isCreating ? '#ccc' : colorPalette[0],
              color: 'white',
              fontSize: '16px',
              fontWeight: 'bold',
              cursor: isCreating ? 'default' : 'pointer',
              boxShadow: '0 4px 12px rgba(240, 125, 13, 0.3)',
            }}
          >
            {isCreating ? '作成中...' : 'グループを作成'}
          </button>
        </div>
      )}

      {/* 3. URL発行完了画面 */}
      {step === 'created' && (
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '42px', marginBottom: '10px' }}>🎉</div>
          <h2 style={{ fontSize: '20px', margin: '0 0 8px', color: '#222' }}>
            グループを作成しました！
          </h2>
          <p style={{ fontSize: '13px', color: '#666', margin: '0 0 20px', lineHeight: 1.6 }}>
            LINEグループやインスタのDMでメンバーに共有して、<br />
            みんなで買い出しリストを編集しましょう！
          </p>

          <div style={{ backgroundColor: '#f7f7f7', padding: '12px', borderRadius: '10px', border: '1px solid #e0e0e0', marginBottom: '20px', wordBreak: 'break-all', fontSize: '12px', color: '#333', textAlign: 'left' }}>
            {createdUrl}
          </div>

          <button
            type="button"
            onClick={() => onEnterRoom(createdRoomId)}
            style={{
              width: '100%',
              padding: '15px',
              borderRadius: '30px',
              border: 'none',
              backgroundColor: colorPalette[0],
              color: 'white',
              fontSize: '16px',
              fontWeight: 'bold',
              cursor: 'pointer',
              marginBottom: '12px',
              boxShadow: '0 4px 12px rgba(240, 125, 13, 0.3)',
            }}
          >
            グループページに進む →
          </button>

          <button
            type="button"
            onClick={handleCopyUrl}
            style={{
              width: '100%',
              padding: '13px',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: copied ? '#4CAF50' : '#333',
              color: 'white',
              fontSize: '14px',
              fontWeight: 'bold',
              cursor: 'pointer',
              marginBottom: '8px',
              transition: 'background-color 0.2s',
            }}
          >
            {copied ? '✓ コピーしました！' : '🔗 URLをコピーする'}
          </button>

          <p
            style={{
              fontSize: '11px',
              color: copied ? '#2E7D32' : '#777',
              fontWeight: copied ? 'bold' : 'normal',
              margin: '0 0 14px',
              transition: 'color 0.2s',
            }}
          >
            {copied
              ? 'LINEやインスタのDMに貼り付けて招待しよう！'
              : 'インスタのDMやDiscordに貼りたい場合はこちら'}
          </p>

          <button
            type="button"
            onClick={handleShareLine}
            style={{
              width: '100%',
              padding: '14px',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: '#06C755',
              color: 'white',
              fontSize: '15px',
              fontWeight: 'bold',
              cursor: 'pointer',
              boxShadow: '0 3px 10px rgba(6, 199, 85, 0.25)',
            }}
          >
            💬 LINEでメンバーに送る
          </button>
        </div>
      )}
    </div>
  );
}