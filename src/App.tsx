import { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from './firebase';

type Item = {
  id: string;
  name: string;
  assignee: string;
  color: string;
  completed: boolean;
};

// 【新規追加】URLから部屋IDを取得する（無ければ新しく作ってURLを書き換える）関数
const getOrCreateRoomId = (): string => {
  // 1. 現在のURLの「?room=〇〇」の部分を読み取る
  const params = new URLSearchParams(window.location.search);
  const existingRoomId = params.get('room');

  // 2. すでにURLに部屋IDがあれば、それをそのまま使う
  if (existingRoomId) {
    return existingRoomId;
  }

  // 3. 部屋IDが無ければ、ランダムな7文字の英数字を生成する（例: "k9x2p1a"）
  const newRoomId = Math.random().toString(36).substring(2, 9);

  // 4. ページを再読み込みせずに、ブラウザのURLバーに「?room=〇〇」をくっつける
  const newUrl = `${window.location.pathname}?room=${newRoomId}`;
  window.history.replaceState(null, '', newUrl);

  return newRoomId;
};

function App() {
  const colors = {
    orange: '#F07D0D',
    cyan: '#38FEDB',
    yellow: '#F5F557',
    gray: '#E0E0E0',
  };

  const members = [
    { name: '未定', color: colors.gray },
    { name: 'Aさん', color: colors.orange },
    { name: 'Bさん', color: colors.cyan },
    { name: 'Cさん', color: colors.yellow }
  ];

  // 【新規追加】アプリ起動時に1回だけ部屋IDを確定させる
  const [roomId] = useState<string>(() => getOrCreateRoomId());

  const [items, setItems] = useState<Item[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [selectedMember, setSelectedMember] = useState(members[0]);
  // 【新規追加】URLをコピーした時のフィードバック表示用
  const [copied, setCopied] = useState(false);

  // Firebaseのデータをリアルタイムに監視して読み込む
  useEffect(() => {
    // 【変更】保存先を 'bbq-items' から 'rooms / 部屋ID / items' に変更！
    // これで部屋IDごとにデータが完全に独立します
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    
    const unsubscribe = onSnapshot(itemsCollection, (snapshot) => {
      const firebaseItems = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          name: data.name,
          assignee: data.assignee,
          color: data.color,
          completed: data.completed
        } as Item;
      });
      setItems(firebaseItems);
    });

    return () => unsubscribe();
  }, [roomId]); // roomId を監視対象に含める

  // データをFirebaseに追加する
  const handleSave = async () => {
    if (!inputText) return;
    
    // 【変更】追加先もこの部屋のフォルダを指定
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    await addDoc(itemsCollection, {
      name: inputText,
      assignee: selectedMember.name,
      color: selectedMember.color,
      completed: false,
      createdAt: Date.now()
    });
    
    setInputText('');
    setSelectedMember(members[0]);
    setIsModalOpen(false);
  };

  // 完了状態を更新する
  const toggleComplete = async (id: string, currentCompleted: boolean) => {
    // 【変更】更新対象もこの部屋の中のアイテムを指定
    const itemRef = doc(db, 'rooms', roomId, 'items', id);
    await updateDoc(itemRef, {
      completed: !currentCompleted
    });
  };

  // データを削除する
  const deleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('このアイテムを削除しますか？')) {
      // 【変更】削除対象もこの部屋の中のアイテムを指定
      const itemRef = doc(db, 'rooms', roomId, 'items', id);
      await deleteDoc(itemRef);
    }
  };

  // 【新規追加】現在のURLをクリップボードにコピーする関数
  const copyShareUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    // 2秒後にボタンの文字を元に戻す
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', padding: '20px', fontFamily: 'sans-serif', minHeight: '100vh', position: 'relative' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ fontSize: '24px', margin: 0, borderBottom: '2px solid #333', paddingBottom: '5px' }}>BBQ買い出し班</h1>
        {/* 【変更】「使い方」ボタンを「URLコピー」ボタンに変更 */}
        <button 
          onClick={copyShareUrl}
          style={{ 
            padding: '8px 12px', borderRadius: '20px', border: 'none', 
            backgroundColor: copied ? '#4CAF50' : '#eee', 
            color: copied ? 'white' : '#333',
            fontWeight: copied ? 'bold' : 'normal',
            cursor: 'pointer', transition: 'all 0.2s'
          }}
        >
          {copied ? 'コピー完了！' : 'URLコピー'}
        </button>
      </div>

      <div style={{ display: 'flex', gap: '15px', marginBottom: '30px' }}>
        {members.filter(m => m.name !== '未定').map(member => (
          <div key={member.name} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <div style={{ width: '20px', height: '20px', backgroundColor: member.color, borderRadius: '4px' }}></div>
            <span>{member.name}</span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '80px' }}>
        {items.map((item) => (
          <div 
            key={item.id} 
            onClick={() => toggleComplete(item.id, item.completed)} 
            style={{ 
              display: 'flex', alignItems: 'center', gap: '15px', paddingBottom: '10px', 
              borderBottom: '1px solid #eee', cursor: 'pointer', 
              opacity: item.completed ? 0.5 : 1, transition: 'opacity 0.2s' 
            }}
          >
            <div style={{ width: '30px', height: '30px', backgroundColor: item.color, borderRadius: '6px', flexShrink: 0 }}></div>
            <div style={{ flexGrow: 1 }}>
              <div style={{ fontWeight: 'bold', fontSize: '18px', textDecoration: item.completed ? 'line-through' : 'none' }}>{item.name}</div>
              <div style={{ fontSize: '12px', color: '#666' }}>今日 18:00 / 担当: {item.assignee}</div>
            </div>
            <button 
              onClick={(e) => deleteItem(item.id, e)} 
              style={{ background: 'none', border: 'none', fontSize: '18px', color: '#999', cursor: 'pointer', padding: '5px', borderRadius: '50%' }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      <button 
        onClick={() => setIsModalOpen(true)} 
        style={{ position: 'fixed', bottom: '30px', right: '30px', width: '60px', height: '60px', borderRadius: '30px', backgroundColor: colors.orange, color: 'white', fontSize: '30px', border: 'none', boxShadow: '0 4px 10px rgba(0,0,0,0.2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        ＋
      </button>

      {isModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', width: '100%', maxWidth: '350px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)' }}>
            <h2 style={{ marginTop: 0, fontSize: '18px', marginBottom: '15px' }}>買うものを追加</h2>
            
            <input 
              type="text" 
              placeholder="例：焼きそば 3玉" 
              value={inputText} 
              onChange={(e) => setInputText(e.target.value)} 
              style={{ width: '100%', padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc', marginBottom: '20px', boxSizing: 'border-box' }} 
            />
            
            <h3 style={{ fontSize: '14px', marginBottom: '10px', color: '#666' }}>担当者を選択</h3>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '25px', flexWrap: 'wrap' }}>
              {members.map(member => (
                <button 
                  key={member.name} 
                  onClick={() => setSelectedMember(member)} 
                  style={{ 
                    padding: '8px 12px', borderRadius: '20px', cursor: 'pointer', 
                    border: selectedMember.name === member.name ? `2px solid ${member.color}` : '2px solid transparent', 
                    backgroundColor: selectedMember.name === member.name ? '#fff' : '#f5f5f5', 
                    fontWeight: selectedMember.name === member.name ? 'bold' : 'normal', 
                    display: 'flex', alignItems: 'center', gap: '5px' 
                  }}
                >
                  <div style={{ width: '12px', height: '12px', backgroundColor: member.color, borderRadius: '3px' }}></div>
                  {member.name}
                </button>
              ))}
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button onClick={() => setIsModalOpen(false)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>キャンセル</button>
              <button onClick={handleSave} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: colors.orange, color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>追加する</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;