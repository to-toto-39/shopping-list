import { useState, useEffect } from 'react';
// 【追加】ドキュメント作成・上書き用の setDoc を追加
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

type Item = {
  id: string;
  name: string;
  assignee: string;
  color: string;
  completed: boolean;
  createdAt?: number;
};

// 【新規追加】メンバーの型定義
type Member = {
  name: string;
  color: string;
};

// メンバーに自動で割り当てるカラーパレット（見分けやすい色）
const COLOR_PALETTE = [
  '#F07D0D', // オレンジ
  '#38FEDB', // シアン
  '#F5F557', // イエロー
  '#FF6B9D', // ピンク
  '#7BED9F', // ライム
  '#A29BFE', // パープル
];

const UNDECIDED_MEMBER: Member = { name: '未定', color: '#E0E0E0' };

const DEFAULT_MEMBERS: Member[] = [
  { name: 'Aさん', color: COLOR_PALETTE[0] },
  { name: 'Bさん', color: COLOR_PALETTE[1] },
  { name: 'Cさん', color: COLOR_PALETTE[2] },
];

const getOrCreateRoomId = (): string => {
  const params = new URLSearchParams(window.location.search);
  const existingRoomId = params.get('room');
  if (existingRoomId) return existingRoomId;

  const newRoomId = Math.random().toString(36).substring(2, 9);
  const newUrl = `${window.location.pathname}?room=${newRoomId}`;
  window.history.replaceState(null, '', newUrl);
  return newRoomId;
};

function App() {
  const [roomId] = useState<string>(() => getOrCreateRoomId());

  // 【新規追加】部屋タイトルとメンバー一覧をstateで管理
  const [roomTitle, setRoomTitle] = useState('買い出しリスト');
  const [members, setMembers] = useState<Member[]>(DEFAULT_MEMBERS);

  const [items, setItems] = useState<Item[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [selectedMember, setSelectedMember] = useState<Member>(UNDECIDED_MEMBER);
  const [copied, setCopied] = useState(false);

  // 【新規追加】部屋設定モーダル用のstate
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editMembers, setEditMembers] = useState<Member[]>([]);
  const [newMemberName, setNewMemberName] = useState('');

  // 1. 【新規追加】部屋情報（タイトル＆メンバー）をリアルタイム監視
  useEffect(() => {
    const roomRef = doc(db, 'rooms', roomId);
    const unsubscribe = onSnapshot(roomRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data.title) setRoomTitle(data.title);
        if (data.members) setMembers(data.members);
      }
    });
    return () => unsubscribe();
  }, [roomId]);

  // 2. アイテム一覧をリアルタイム監視
  useEffect(() => {
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    const unsubscribe = onSnapshot(itemsCollection, (snapshot) => {
      const firebaseItems = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          name: data.name,
          assignee: data.assignee,
          color: data.color,
          completed: data.completed,
          createdAt: data.createdAt || 0,
        } as Item;
      });
      // 追加した順に並び替え
      firebaseItems.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      setItems(firebaseItems);
    });
    return () => unsubscribe();
  }, [roomId]);

  // アイテムを追加
  const handleSave = async () => {
    if (!inputText.trim()) return;
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    await addDoc(itemsCollection, {
      name: inputText.trim(),
      assignee: selectedMember.name,
      color: selectedMember.color,
      completed: false,
      createdAt: Date.now()
    });
    setInputText('');
    setSelectedMember(UNDECIDED_MEMBER);
    setIsModalOpen(false);
  };

  // 完了状態を切り替え
  const toggleComplete = async (id: string, currentCompleted: boolean) => {
    const itemRef = doc(db, 'rooms', roomId, 'items', id);
    await updateDoc(itemRef, { completed: !currentCompleted });
  };

  // アイテムを削除
  const deleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('このアイテムを削除しますか？')) {
      const itemRef = doc(db, 'rooms', roomId, 'items', id);
      await deleteDoc(itemRef);
    }
  };

  // URLをコピー
  const copyShareUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // 【新規追加】設定モーダルを開く
  const openSettings = () => {
    setEditTitle(roomTitle);
    setEditMembers([...members]);
    setNewMemberName('');
    setIsSettingsOpen(true);
  };

  // 【新規追加】設定モーダル内でメンバーを追加
  const handleAddMember = () => {
    const trimmed = newMemberName.trim();
    if (!trimmed) return;
    // パレットから順番に色を割り当て
    const nextColor = COLOR_PALETTE[editMembers.length % COLOR_PALETTE.length];
    setEditMembers([...editMembers, { name: trimmed, color: nextColor }]);
    setNewMemberName('');
  };

  // 【新規追加】設定モーダル内でメンバーを削除
  const handleRemoveMember = (index: number) => {
    setEditMembers(editMembers.filter((_, i) => i !== index));
  };

  // 【新規追加】部屋設定をFirebaseに保存
  const handleSaveSettings = async () => {
    const roomRef = doc(db, 'rooms', roomId);
    await setDoc(roomRef, {
      title: editTitle.trim() || '買い出しリスト',
      members: editMembers,
    }, { merge: true });
    setIsSettingsOpen(false);
  };

  // アイテム追加モーダルで選べる担当者リスト（「未定」＋ 部屋のメンバー）
  const selectableMembers = [UNDECIDED_MEMBER, ...members];

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', padding: '20px', fontFamily: 'sans-serif', minHeight: '100vh', position: 'relative' }}>
      
      {/* ヘッダー */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', gap: '8px' }}>
        <h1 style={{ fontSize: '22px', margin: 0, borderBottom: '2px solid #333', paddingBottom: '5px', wordBreak: 'break-word' }}>
          {roomTitle}
        </h1>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button 
            onClick={openSettings}
            style={{ padding: '8px 10px', borderRadius: '20px', border: 'none', backgroundColor: '#eee', color: '#333', cursor: 'pointer', fontSize: '13px' }}
          >
            ⚙️ 編集
          </button>
          <button 
            onClick={copyShareUrl}
            style={{ 
              padding: '8px 12px', borderRadius: '20px', border: 'none', 
              backgroundColor: copied ? '#4CAF50' : '#eee', 
              color: copied ? 'white' : '#333',
              fontWeight: copied ? 'bold' : 'normal',
              cursor: 'pointer', transition: 'all 0.2s', fontSize: '13px'
            }}
          >
            {copied ? 'コピー済' : 'URL共有'}
          </button>
        </div>
      </div>

      {/* メンバー一覧 */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '30px', flexWrap: 'wrap' }}>
        {members.map((member, index) => (
          <div key={`${member.name}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <div style={{ width: '18px', height: '18px', backgroundColor: member.color, borderRadius: '4px' }}></div>
            <span style={{ fontSize: '14px' }}>{member.name}</span>
          </div>
        ))}
      </div>

      {/* アイテム一覧 */}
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
              <div style={{ fontSize: '12px', color: '#666' }}>担当: {item.assignee}</div>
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

      {/* 追加ボタン（＋） */}
      <button 
        onClick={() => setIsModalOpen(true)} 
        style={{ position: 'fixed', bottom: '30px', right: '30px', width: '60px', height: '60px', borderRadius: '30px', backgroundColor: COLOR_PALETTE[0], color: 'white', fontSize: '30px', border: 'none', boxShadow: '0 4px 10px rgba(0,0,0,0.2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        ＋
      </button>

      {/* アイテム追加モーダル */}
      {isModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 10 }}>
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
            <div style={{ display: 'flex', gap: '8px', marginBottom: '25px', flexWrap: 'wrap' }}>
              {selectableMembers.map((member, index) => (
                <button 
                  key={`${member.name}-${index}`} 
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
              <button onClick={handleSave} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>追加する</button>
            </div>
          </div>
        </div>
      )}

      {/* 【新規追加】部屋設定モーダル */}
      {isSettingsOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 10 }}>
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', width: '100%', maxWidth: '350px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)', maxHeight: '85vh', overflowY: 'auto' }}>
            <h2 style={{ marginTop: 0, fontSize: '18px', marginBottom: '15px' }}>部屋の設定</h2>

            <label style={{ display: 'block', fontSize: '13px', color: '#666', marginBottom: '6px' }}>タイトル</label>
            <input 
              type="text" 
              value={editTitle} 
              onChange={(e) => setEditTitle(e.target.value)} 
              placeholder="例：秋のグランピング買い出し"
              style={{ width: '100%', padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc', marginBottom: '20px', boxSizing: 'border-box' }} 
            />

            <label style={{ display: 'block', fontSize: '13px', color: '#666', marginBottom: '6px' }}>メンバー</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
              {editMembers.map((member, index) => (
                <div key={index} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', backgroundColor: '#f9f9f9', borderRadius: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ width: '16px', height: '16px', backgroundColor: member.color, borderRadius: '4px' }}></div>
                    <span>{member.name}</span>
                  </div>
                  <button 
                    onClick={() => handleRemoveMember(index)}
                    style={{ background: 'none', border: 'none', color: '#999', cursor: 'pointer', fontSize: '16px' }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '25px' }}>
              <input 
                type="text" 
                value={newMemberName} 
                onChange={(e) => setNewMemberName(e.target.value)} 
                placeholder="名前を追加（例：ゆうき）"
                style={{ flexGrow: 1, padding: '8px 10px', fontSize: '14px', borderRadius: '6px', border: '1px solid #ccc' }} 
              />
              <button 
                onClick={handleAddMember}
                style={{ padding: '8px 14px', borderRadius: '6px', border: 'none', backgroundColor: '#333', color: 'white', cursor: 'pointer', fontSize: '14px' }}
              >
                追加
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button onClick={() => setIsSettingsOpen(false)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>キャンセル</button>
              <button onClick={handleSaveSettings} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>保存する</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;