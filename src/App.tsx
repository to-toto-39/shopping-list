import { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { EVENT_OPTIONS, generateTemplateItems, type EventType, type TemplateItem } from './templates';
import { getAmazonSearchUrl, getRakutenSearchUrl } from './affiliate';
import { Onboarding } from './Onboarding';
import { AdBanner } from './AdBanner';
import { Footer } from './Footer';

// ==========================================
// 1. 型定義（データの設計図）
// ==========================================

// 買い物リストの1アイテムのデータ構造
type Item = {
  id: string;
  name: string;
  assignee: string; // 担当者名
  color: string;    // 担当者の色
  completed: boolean;
  createdAt?: number;
  category?: 'food' | 'gear'; // 飲食物か備品か（アフィリエイト表示の判定に使用）
};

// メンバーのデータ構造
type Member = {
  name: string;
  color: string;
};

// ブラウザに保存するマイテンプレートのデータ構造
type MyTemplate = {
  id: string;
  name: string;
  items: string[];
};

// ==========================================
// 2. 定数・ヘルパー関数（使い回す設定や小さな処理）
// ==========================================

const MY_TEMPLATES_KEY = 'my-shopping-templates';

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

// URLの「?room=xxxx」から部屋IDを取得する（なければ null を返す）
const getInitialRoomId = (): string | null => {
  const params = new URLSearchParams(window.location.search);
  return params.get('room');
};

// タイムスタンプ（ミリ秒）を「11/30 21:30」のような表示用文字列に変換する
const formatAddedTime = (timestamp?: number): string => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hours}:${minutes}`;
};

// ==========================================
// 3. メインコンポーネント
// ==========================================

function App() {
  // 現在開いている部屋のID（nullの場合はOnboarding画面を表示）
  const [roomId, setRoomId] = useState<string | null>(() => getInitialRoomId());

  // 部屋の基本情報（Firestoreとリアルタイム同期）
  const [roomTitle, setRoomTitle] = useState('買い出しリスト');
  const [members, setMembers] = useState<Member[]>(DEFAULT_MEMBERS);
  const [items, setItems] = useState<Item[]>([]);

  // アイテム追加モーダル用の状態
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [selectedMember, setSelectedMember] = useState<Member>(UNDECIDED_MEMBER);
  const [copied, setCopied] = useState(false);

  // アイテム編集モーダル用の状態（商品名タップで開く）
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemMember, setEditItemMember] = useState<Member>(UNDECIDED_MEMBER);

  // 部屋設定モーダル用の状態
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editMembers, setEditMembers] = useState<Member[]>([]);
  const [newMemberName, setNewMemberName] = useState('');

  // ランダム割り振りのアニメーション用
  const [isShuffling, setIsShuffling] = useState(false);
  const [shuffleTick, setShuffleTick] = useState(0);

  // テンプレートモーダル（AI生成・定番・マイテンプレ）用の状態
  const [isTemplateOpen, setIsTemplateOpen] = useState(false);
  const [templateTab, setTemplateTab] = useState<'ai' | 'preset' | 'my'>('ai');
  const [eventType, setEventType] = useState<EventType>('bbq');
  const [peopleCount, setPeopleCount] = useState(4);
  const [excludedIndices, setExcludedIndices] = useState<number[]>([]);

  // AI生成タブ用の状態
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiGeneratedItems, setAiGeneratedItems] = useState<TemplateItem[]>([]);
  const [aiExcludedIndices, setAiExcludedIndices] = useState<number[]>([]);

  // マイテンプレート用の状態（ブラウザのlocalStorageに保存）
  const [myTemplates, setMyTemplates] = useState<MyTemplate[]>(() => {
    try {
      const saved = localStorage.getItem(MY_TEMPLATES_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [newTemplateName, setNewTemplateName] = useState('');

  // ------------------------------------------
  // 4. Firestoreとのリアルタイム同期処理
  // ------------------------------------------

  // 部屋情報（タイトル＆メンバー）を監視し、変更があれば自動で画面を更新
  useEffect(() => {
    if (!roomId) return;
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

  // アイテム一覧を監視し、追加・編集・削除があれば自動で画面を更新
  useEffect(() => {
    if (!roomId) return;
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
          category: data.category,
        } as Item;
      });
      // 追加された古い順（昇順）に並べる
      firebaseItems.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      setItems(firebaseItems);
    });
    return () => unsubscribe();
  }, [roomId]);

  // ------------------------------------------
  // 5. アイテムの追加・編集・完了・削除処理
  // ------------------------------------------

  // 新しいアイテムをFirestoreに追加
  const handleSave = async () => {
    if (!inputText.trim() || !roomId) return;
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

  // 商品名をタップしたときに編集モーダルを開く
  const openEditItemModal = (item: Item) => {
    setEditingItem(item);
    setEditItemName(item.name);
    const matched = [UNDECIDED_MEMBER, ...members].find(m => m.name === item.assignee);
    setEditItemMember(matched || { name: item.assignee, color: item.color });
  };

  // 編集モーダルの内容をFirestoreに保存
  const handleUpdateItem = async () => {
    if (!editingItem || !editItemName.trim() || !roomId) return;
    const itemRef = doc(db, 'rooms', roomId, 'items', editingItem.id);
    await updateDoc(itemRef, {
      name: editItemName.trim(),
      assignee: editItemMember.name,
      color: editItemMember.color,
    });
    setEditingItem(null);
  };

  // 色付き四角ボックスをタップしたときに完了状態を切り替え
  const toggleComplete = async (id: string, currentCompleted: boolean, e: React.MouseEvent) => {
    e.stopPropagation(); // 親要素のクリック（編集モーダルが開く処理）を止める
    if (!roomId) return;
    const itemRef = doc(db, 'rooms', roomId, 'items', id);
    await updateDoc(itemRef, { completed: !currentCompleted });
  };

  // アイテムを削除
  const deleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!roomId) return;
    if (window.confirm('このアイテムを削除しますか？')) {
      const itemRef = doc(db, 'rooms', roomId, 'items', id);
      await deleteDoc(itemRef);
    }
  };

  // ------------------------------------------
  // 6. 共有・部屋設定・ランダム割り振り処理
  // ------------------------------------------

  // 現在のURLをクリップボードにコピー
  const copyShareUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // 部屋設定モーダルを開く
  const openSettings = () => {
    setEditTitle(roomTitle);
    setEditMembers([...members]);
    setNewMemberName('');
    setIsSettingsOpen(true);
  };

  // 設定モーダル内でメンバーを仮追加
  const handleAddMember = () => {
    const trimmed = newMemberName.trim();
    if (!trimmed) return;
    const nextColor = COLOR_PALETTE[editMembers.length % COLOR_PALETTE.length];
    setEditMembers([...editMembers, { name: trimmed, color: nextColor }]);
    setNewMemberName('');
  };

  // 設定モーダル内でメンバーを仮削除
  const handleRemoveMember = (index: number) => {
    setEditMembers(editMembers.filter((_, i) => i !== index));
  };

  // 部屋設定をFirestoreに保存
  const handleSaveSettings = async () => {
    if (!roomId) return;
    const roomRef = doc(db, 'rooms', roomId);
    await setDoc(roomRef, {
      title: editTitle.trim() || '買い出しリスト',
      members: editMembers,
    }, { merge: true });
    setIsSettingsOpen(false);
  };

  // 担当者が「未定」のアイテムをメンバー全員にランダム均等割り振り
  const handleRandomAssign = () => {
    if (!roomId) return;
    const undecidedItems = items.filter(item => item.assignee === '未定' && !item.completed);
    if (undecidedItems.length === 0 || members.length === 0 || isShuffling) return;

    setIsShuffling(true);
    // 0.08秒ごとに色を点滅させる演出
    const interval = setInterval(() => {
      setShuffleTick(prev => prev + 1);
    }, 80);

    // 0.8秒後に確定してFirestoreへ一括書き込み
    setTimeout(async () => {
      clearInterval(interval);
      const shuffledMembers = [...members].sort(() => Math.random() - 0.5);
      const batch = writeBatch(db);
      undecidedItems.forEach((item, index) => {
        const assignedMember = shuffledMembers[index % shuffledMembers.length];
        const itemRef = doc(db, 'rooms', roomId, 'items', item.id);
        batch.update(itemRef, {
          assignee: assignedMember.name,
          color: assignedMember.color,
        });
      });
      await batch.commit();
      setIsShuffling(false);
    }, 800);
  };

  // ------------------------------------------
  // 7. テンプレート・AI生成・マイテンプレ処理
  // ------------------------------------------

  const openTemplateModal = () => {
    setPeopleCount(Math.max(2, members.length));
    setExcludedIndices([]);
    setNewTemplateName(roomTitle);
    setAiError('');
    setIsTemplateOpen(true);
  };

  // 定番テンプレのチェックON/OFF
  const toggleTemplateItem = (index: number) => {
    setExcludedIndices(prev =>
      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
    );
  };

  // 定番テンプレを一括でリストに追加
  const handleApplyTemplate = async () => {
    if (!roomId) return;
    const generated = generateTemplateItems(eventType, peopleCount);
    const itemsToAdd = generated.filter((_, idx) => !excludedIndices.includes(idx));
    if (itemsToAdd.length === 0) return;

    const batch = writeBatch(db);
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    const baseTime = Date.now();

    itemsToAdd.forEach((item, idx) => {
      const newDocRef = doc(itemsCollection);
      batch.set(newDocRef, {
        name: item.name,
        assignee: UNDECIDED_MEMBER.name,
        color: UNDECIDED_MEMBER.color,
        completed: false,
        category: item.category,
        createdAt: baseTime + idx,
      });
    });

    // タイトルが初期値のままならイベント名に自動更新
    if (roomTitle === '買い出しリスト') {
      const selectedEvent = EVENT_OPTIONS.find(e => e.id === eventType);
      const roomRef = doc(db, 'rooms', roomId);
      batch.set(roomRef, {
        title: `${selectedEvent?.label || ''}買い出し（${peopleCount}人）`,
        members: members,
      }, { merge: true });
    }

    await batch.commit();
    setIsTemplateOpen(false);
  };

  // サーバー側（/api/generate）を呼んでAIにリストを作ってもらう
  const handleGenerateAi = async () => {
    if (!aiPrompt.trim() || isGeneratingAi) return;
    setIsGeneratingAi(true);
    setAiError('');
    setAiGeneratedItems([]);
    setAiExcludedIndices([]);

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '生成に失敗しました');
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        setAiGeneratedItems(data.items);
      } else {
        setAiError('アイテムを生成できませんでした。もう少し具体的に入力してみてください。');
      }
    } catch (err: any) {
      setAiError(err.message || '通信エラーが発生しました');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // AI提案リストのチェックON/OFF
  const toggleAiItem = (index: number) => {
    setAiExcludedIndices(prev =>
      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
    );
  };

  // AI提案リストを一括でリストに追加
  const handleApplyAiItems = async () => {
    if (!roomId) return;
    const itemsToAdd = aiGeneratedItems.filter((_, idx) => !aiExcludedIndices.includes(idx));
    if (itemsToAdd.length === 0) return;

    const batch = writeBatch(db);
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    const baseTime = Date.now();

    itemsToAdd.forEach((item, idx) => {
      const newDocRef = doc(itemsCollection);
      batch.set(newDocRef, {
        name: item.name,
        assignee: UNDECIDED_MEMBER.name,
        color: UNDECIDED_MEMBER.color,
        completed: false,
        category: item.category || 'food',
        createdAt: baseTime + idx,
      });
    });

    if (roomTitle === '買い出しリスト' && aiPrompt.trim()) {
      const roomRef = doc(db, 'rooms', roomId);
      batch.set(roomRef, {
        title: aiPrompt.trim().slice(0, 20),
        members: members,
      }, { merge: true });
    }

    await batch.commit();
    setIsTemplateOpen(false);
  };

  // 今のリストをマイテンプレートとしてブラウザに保存
  const handleSaveCurrentAsTemplate = () => {
    if (items.length === 0) return;
    const name = newTemplateName.trim() || 'マイテンプレート';
    const newTpl: MyTemplate = {
      id: Date.now().toString(),
      name,
      items: items.map(item => item.name),
    };
    const updated = [newTpl, ...myTemplates];
    setMyTemplates(updated);
    localStorage.setItem(MY_TEMPLATES_KEY, JSON.stringify(updated));
    setNewTemplateName('');
  };

  // マイテンプレートを削除
  const handleDeleteMyTemplate = (id: string) => {
    if (!window.confirm('このマイテンプレートを削除しますか？')) return;
    const updated = myTemplates.filter(t => t.id !== id);
    setMyTemplates(updated);
    localStorage.setItem(MY_TEMPLATES_KEY, JSON.stringify(updated));
  };

  // マイテンプレートを一括でリストに追加
  const handleApplyMyTemplate = async (template: MyTemplate) => {
    if (!roomId || template.items.length === 0) return;
    const batch = writeBatch(db);
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    const baseTime = Date.now();

    template.items.forEach((itemName, idx) => {
      const newDocRef = doc(itemsCollection);
      batch.set(newDocRef, {
        name: itemName,
        assignee: UNDECIDED_MEMBER.name,
        color: UNDECIDED_MEMBER.color,
        completed: false,
        createdAt: baseTime + idx,
      });
    });

    await batch.commit();
    setIsTemplateOpen(false);
  };

  // 画面描画で使う計算値
  const selectableMembers = [UNDECIDED_MEMBER, ...members];
  const undecidedCount = items.filter(item => item.assignee === '未定' && !item.completed).length;
  const previewItems = generateTemplateItems(eventType, peopleCount);

  // ==========================================
  // 8. 画面の切り替え（roomIdがなければトップ画面へ）
  // ==========================================
  if (!roomId) {
    return <Onboarding colorPalette={COLOR_PALETTE} onEnterRoom={(id) => setRoomId(id)} />;
  }

  // ==========================================
  // 9. グループページ（メイン画面）の描画
  // ==========================================
  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', padding: '20px', fontFamily: 'sans-serif', minHeight: '100vh', position: 'relative' }}>
      
      {/* ヘッダー（タイトル・テンプレ・編集・URL共有） */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', gap: '8px' }}>
        <h1 style={{ fontSize: '20px', margin: 0, borderBottom: '2px solid #333', paddingBottom: '5px', wordBreak: 'break-word' }}>
          {roomTitle}
        </h1>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button 
            onClick={openTemplateModal}
            style={{ padding: '7px 10px', borderRadius: '20px', border: 'none', backgroundColor: '#FFF3E0', color: '#E65100', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
          >
            ✨ テンプレ
          </button>
          <button 
            onClick={openSettings}
            style={{ padding: '7px 10px', borderRadius: '20px', border: 'none', backgroundColor: '#eee', color: '#333', cursor: 'pointer', fontSize: '12px' }}
          >
            ⚙️ 編集
          </button>
          <button 
            onClick={copyShareUrl}
            style={{ 
              padding: '7px 10px', borderRadius: '20px', border: 'none', 
              backgroundColor: copied ? '#4CAF50' : '#eee', 
              color: copied ? 'white' : '#333',
              fontWeight: copied ? 'bold' : 'normal',
              cursor: 'pointer', transition: 'all 0.2s', fontSize: '12px'
            }}
          >
            {copied ? 'コピー済' : 'URL共有'}
          </button>
        </div>
      </div>

      {/* メンバー一覧 */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
        {members.map((member, index) => (
          <div key={`${member.name}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <div style={{ width: '18px', height: '18px', backgroundColor: member.color, borderRadius: '4px' }}></div>
            <span style={{ fontSize: '14px' }}>{member.name}</span>
          </div>
        ))}
      </div>

      {/* ランダム割り振りボタン（未定アイテムがある時だけ表示） */}
      {undecidedCount > 0 && members.length > 0 && (
        <button
          onClick={handleRandomAssign}
          disabled={isShuffling}
          style={{
            width: '100%',
            padding: '12px',
            marginBottom: '25px',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: isShuffling ? '#999' : '#333',
            color: 'white',
            fontWeight: 'bold',
            fontSize: '14px',
            cursor: isShuffling ? 'default' : 'pointer',
            transition: 'all 0.2s',
            boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
          }}
        >
          {isShuffling ? '🎲 担当者を抽選中...' : `🎲 未定の${undecidedCount}件をランダム割り振り`}
        </button>
      )}

      {/* リストが空のときのガイド表示 */}
      {items.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 20px', backgroundColor: '#fafafa', borderRadius: '12px', border: '1px dashed #ddd' }}>
          <p style={{ margin: '0 0 15px', color: '#666', fontSize: '14px' }}>まだ買うものがありません</p>
          <button
            onClick={openTemplateModal}
            style={{
              padding: '12px 20px',
              borderRadius: '25px',
              border: 'none',
              backgroundColor: COLOR_PALETTE[0],
              color: 'white',
              fontWeight: 'bold',
              fontSize: '14px',
              cursor: 'pointer',
              boxShadow: '0 3px 8px rgba(240, 125, 13, 0.3)',
            }}
          >
            ✨ AI・テンプレからリストを作成
          </button>
        </div>
      )}

      {/* アイテム一覧 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', paddingBottom: '80px' }}>
        {items.map((item, idx) => {
          const isTarget = isShuffling && item.assignee === '未定' && !item.completed;
          const tempMember = isTarget ? members[(shuffleTick + idx) % members.length] : null;
          const displayColor = tempMember ? tempMember.color : item.color;
          const displayAssignee = tempMember ? tempMember.name : item.assignee;
          const addedTime = formatAddedTime(item.createdAt);

          return (
            <div 
              key={item.id} 
              style={{ 
                display: 'flex', alignItems: 'flex-start', gap: '14px', paddingBottom: '12px', 
                borderBottom: '1px solid #eee',
                opacity: item.completed ? 0.55 : 1, transition: 'opacity 0.2s' 
              }}
            >
              {/* 色付きチェックボックス：タップで完了/未完了を切り替え */}
              <button
                type="button"
                aria-label="完了を切り替え"
                onClick={(e) => toggleComplete(item.id, item.completed, e)}
                style={{
                  width: '32px', height: '32px',
                  backgroundColor: displayColor,
                  borderRadius: '8px',
                  border: item.completed ? '2px solid rgba(0,0,0,0.2)' : '2px solid rgba(0,0,0,0.08)',
                  flexShrink: 0,
                  marginTop: '2px',
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff',
                  fontSize: '18px',
                  fontWeight: 'bold',
                  textShadow: '0 1px 2px rgba(0,0,0,0.35)',
                  transition: 'transform 0.1s, background-color 0.08s',
                  padding: 0,
                }}
              >
                {item.completed ? '✓' : ''}
              </button>

              {/* 商品名・担当者・追加時刻：タップで編集モーダルを開く */}
              <div
                onClick={() => openEditItemModal(item)}
                style={{ flexGrow: 1, cursor: 'pointer', minWidth: 0 }}
              >
                <div style={{ fontWeight: 'bold', fontSize: '17px', textDecoration: item.completed ? 'line-through' : 'none', wordBreak: 'break-word' }}>
                  {item.name}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#666', marginTop: '2px', flexWrap: 'wrap' }}>
                  <span>担当: {displayAssignee}</span>
                  {addedTime && <span style={{ color: '#999', fontSize: '11px' }}>・{addedTime}</span>}
                </div>

                {/* 備品(gear)かつ未完了のアイテムにだけ通販リンクを表示 */}
                {item.category === 'gear' && !item.completed && (
                  <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                    <a
                      href={getAmazonSearchUrl(item.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
                        backgroundColor: '#FFF8E1', color: '#E65100', border: '1px solid #FFE0B2',
                        textDecoration: 'none', fontWeight: 'bold'
                      }}
                    >
                      🛒 Amazon
                    </a>
                    <a
                      href={getRakutenSearchUrl(item.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
                        backgroundColor: '#FFEBEE', color: '#C62828', border: '1px solid #FFCDD2',
                        textDecoration: 'none', fontWeight: 'bold'
                      }}
                    >
                      🛍️ 楽天
                    </a>
                  </div>
                )}
              </div>

              {/* 削除ボタン */}
              <button 
                onClick={(e) => deleteItem(item.id, e)} 
                style={{ background: 'none', border: 'none', fontSize: '18px', color: '#999', cursor: 'pointer', padding: '5px', borderRadius: '50%' }}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      {/* 景品表示法（ステマ規制）対応のPR表記 */}
      {items.some(item => item.category === 'gear') && (
        <p style={{ textAlign: 'center', fontSize: '11px', color: '#999', marginTop: '-50px', marginBottom: '20px' }}>
          ※商品リンクにはアフィリエイト（PR）が含まれます
        </p>
      )}

      {/* 【追加】広告枠とフッター */}
      <AdBanner />
      <Footer />

      {/* 右下の追加ボタン（＋） */}
      <button 
        onClick={() => setIsModalOpen(true)} 
        style={{ position: 'fixed', bottom: '30px', right: '30px', width: '60px', height: '60px', borderRadius: '30px', backgroundColor: COLOR_PALETTE[0], color: 'white', fontSize: '30px', border: 'none', boxShadow: '0 4px 10px rgba(0,0,0,0.2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        ＋
      </button>

      {/* ========================================== */}
      {/* 10. 各種モーダル（ポップアップ画面）          */}
      {/* ========================================== */}

      {/* アイテム編集モーダル */}
      {editingItem && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 10 }}>
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', width: '100%', maxWidth: '350px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)' }}>
            <h2 style={{ marginTop: 0, fontSize: '18px', marginBottom: '15px' }}>アイテムを編集</h2>

            <label style={{ display: 'block', fontSize: '13px', color: '#666', marginBottom: '6px' }}>商品名</label>
            <input
              type="text"
              value={editItemName}
              onChange={(e) => setEditItemName(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc', marginBottom: '20px', boxSizing: 'border-box' }}
            />

            <h3 style={{ fontSize: '14px', marginBottom: '10px', color: '#666' }}>担当者を変更</h3>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '25px', flexWrap: 'wrap' }}>
              {selectableMembers.map((member, index) => (
                <button
                  key={`${member.name}-${index}`}
                  onClick={() => setEditItemMember(member)}
                  style={{
                    padding: '8px 12px', borderRadius: '20px', cursor: 'pointer',
                    border: editItemMember.name === member.name ? `2px solid ${member.color}` : '2px solid transparent',
                    backgroundColor: editItemMember.name === member.name ? '#fff' : '#f5f5f5',
                    fontWeight: editItemMember.name === member.name ? 'bold' : 'normal',
                    display: 'flex', alignItems: 'center', gap: '5px'
                  }}
                >
                  <div style={{ width: '12px', height: '12px', backgroundColor: member.color, borderRadius: '3px' }}></div>
                  {member.name}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button onClick={() => setEditingItem(null)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>キャンセル</button>
              <button onClick={handleUpdateItem} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>保存する</button>
            </div>
          </div>
        </div>
      )}

      {/* テンプレートモーダル（AI生成 / 定番イベント / マイテンプレ） */}
      {isTemplateOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 10 }}>
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', width: '100%', maxWidth: '360px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)', maxHeight: '85vh', overflowY: 'auto' }}>
            <h2 style={{ marginTop: 0, fontSize: '18px', marginBottom: '12px' }}>✨ リストを作成</h2>

            {/* タブ切り替え */}
            <div style={{ display: 'flex', gap: '4px', marginBottom: '16px', backgroundColor: '#f0f0f0', padding: '4px', borderRadius: '8px' }}>
              <button
                onClick={() => setTemplateTab('ai')}
                style={{
                  flex: 1, padding: '8px 4px', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold',
                  backgroundColor: templateTab === 'ai' ? 'white' : 'transparent',
                  color: templateTab === 'ai' ? '#E65100' : '#666',
                  boxShadow: templateTab === 'ai' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                }}
              >
                ✨ AI生成
              </button>
              <button
                onClick={() => setTemplateTab('preset')}
                style={{
                  flex: 1, padding: '8px 4px', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold',
                  backgroundColor: templateTab === 'preset' ? 'white' : 'transparent',
                  color: templateTab === 'preset' ? '#333' : '#666',
                  boxShadow: templateTab === 'preset' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                }}
              >
                定番イベント
              </button>
              <button
                onClick={() => setTemplateTab('my')}
                style={{
                  flex: 1, padding: '8px 4px', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold',
                  backgroundColor: templateTab === 'my' ? 'white' : 'transparent',
                  color: templateTab === 'my' ? '#333' : '#666',
                  boxShadow: templateTab === 'my' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                }}
              >
                マイ({myTemplates.length})
              </button>
            </div>

            {/* AI生成タブ */}
            {templateTab === 'ai' && (
              <>
                <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>
                  どんなイベントか自由に入力してください
                </div>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="例：たこパ 6人、スノボ旅行 4人"
                    style={{ flexGrow: 1, padding: '10px', fontSize: '14px', borderRadius: '8px', border: '1px solid #ccc' }}
                  />
                  <button
                    onClick={handleGenerateAi}
                    disabled={isGeneratingAi || !aiPrompt.trim()}
                    style={{
                      padding: '10px 14px', borderRadius: '8px', border: 'none',
                      backgroundColor: isGeneratingAi || !aiPrompt.trim() ? '#ccc' : COLOR_PALETTE[0],
                      color: 'white', fontWeight: 'bold', fontSize: '13px',
                      cursor: isGeneratingAi || !aiPrompt.trim() ? 'default' : 'pointer', flexShrink: 0
                    }}
                  >
                    {isGeneratingAi ? '生成中...' : '作成'}
                  </button>
                </div>

                {aiError && (
                  <div style={{ padding: '10px', backgroundColor: '#FFEBEE', color: '#C62828', borderRadius: '6px', fontSize: '12px', marginBottom: '12px' }}>
                    {aiError}
                  </div>
                )}

                {aiGeneratedItems.length > 0 && (
                  <>
                    <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>
                      AIの提案（タップで除外できます）
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px', maxHeight: '220px', overflowY: 'auto' }}>
                      {aiGeneratedItems.map((item, idx) => {
                        const isIncluded = !aiExcludedIndices.includes(idx);
                        return (
                          <div
                            key={idx}
                            onClick={() => toggleAiItem(idx)}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                              borderRadius: '6px', backgroundColor: isIncluded ? '#f5f5f5' : '#fafafa',
                              opacity: isIncluded ? 1 : 0.45, cursor: 'pointer', fontSize: '14px',
                            }}
                          >
                            <input type="checkbox" checked={isIncluded} readOnly style={{ cursor: 'pointer' }} />
                            <span style={{ textDecoration: isIncluded ? 'none' : 'line-through' }}>{item.name}</span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                  <button onClick={() => setIsTemplateOpen(false)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>閉じる</button>
                  {aiGeneratedItems.length > 0 && (
                    <button onClick={handleApplyAiItems} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>
                      {aiGeneratedItems.length - aiExcludedIndices.length}件を一括追加
                    </button>
                  )}
                </div>
              </>
            )}

            {/* 定番イベントタブ */}
            {templateTab === 'preset' && (
              <>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
                  {EVENT_OPTIONS.map(opt => (
                    <button
                      key={opt.id}
                      onClick={() => { setEventType(opt.id); setExcludedIndices([]); }}
                      style={{
                        flex: 1, padding: '10px 6px', borderRadius: '8px',
                        border: eventType === opt.id ? `2px solid ${COLOR_PALETTE[0]}` : '2px solid #eee',
                        backgroundColor: eventType === opt.id ? '#FFF8F0' : '#fff',
                        fontWeight: eventType === opt.id ? 'bold' : 'normal',
                        cursor: 'pointer', fontSize: '13px',
                      }}
                    >
                      <div style={{ fontSize: '20px', marginBottom: '2px' }}>{opt.emoji}</div>
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', padding: '10px 12px', backgroundColor: '#f9f9f9', borderRadius: '8px' }}>
                  <span style={{ fontSize: '14px', fontWeight: 'bold' }}>参加人数</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button
                      onClick={() => setPeopleCount(Math.max(1, peopleCount - 1))}
                      style={{ width: '30px', height: '30px', borderRadius: '50%', border: '1px solid #ccc', backgroundColor: 'white', fontSize: '16px', cursor: 'pointer' }}
                    >
                      −
                    </button>
                    <span style={{ fontSize: '16px', fontWeight: 'bold', minWidth: '36px', textAlign: 'center' }}>{peopleCount}人</span>
                    <button
                      onClick={() => setPeopleCount(Math.min(30, peopleCount + 1))}
                      style={{ width: '30px', height: '30px', borderRadius: '50%', border: '1px solid #ccc', backgroundColor: 'white', fontSize: '16px', cursor: 'pointer' }}
                    >
                      ＋
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>追加するアイテム（タップで除外できます）</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '20px', maxHeight: '200px', overflowY: 'auto' }}>
                  {previewItems.map((item, idx) => {
                    const isIncluded = !excludedIndices.includes(idx);
                    return (
                      <div
                        key={idx}
                        onClick={() => toggleTemplateItem(idx)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                          borderRadius: '6px', backgroundColor: isIncluded ? '#f5f5f5' : '#fafafa',
                          opacity: isIncluded ? 1 : 0.45, cursor: 'pointer', fontSize: '14px',
                        }}
                      >
                        <input type="checkbox" checked={isIncluded} readOnly style={{ cursor: 'pointer' }} />
                        <span style={{ textDecoration: isIncluded ? 'none' : 'line-through' }}>{item.name}</span>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button onClick={() => setIsTemplateOpen(false)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>閉じる</button>
                  <button onClick={handleApplyTemplate} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>
                    {previewItems.length - excludedIndices.length}件を一括追加
                  </button>
                </div>
              </>
            )}

            {/* マイテンプレートタブ */}
            {templateTab === 'my' && (
              <>
                <div style={{ padding: '12px', backgroundColor: '#f9f9f9', borderRadius: '8px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#555', marginBottom: '8px' }}>
                    今のリスト（{items.length}件）を保存
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      value={newTemplateName}
                      onChange={(e) => setNewTemplateName(e.target.value)}
                      placeholder="テンプレ名（例：いつものたこパ）"
                      style={{ flexGrow: 1, padding: '8px', fontSize: '13px', borderRadius: '6px', border: '1px solid #ccc' }}
                    />
                    <button
                      onClick={handleSaveCurrentAsTemplate}
                      disabled={items.length === 0}
                      style={{
                        padding: '8px 12px', borderRadius: '6px', border: 'none',
                        backgroundColor: items.length === 0 ? '#ccc' : '#333',
                        color: 'white', fontSize: '13px', fontWeight: 'bold',
                        cursor: items.length === 0 ? 'default' : 'pointer', flexShrink: 0
                      }}
                    >
                      保存
                    </button>
                  </div>
                </div>

                {myTemplates.length === 0 ? (
                  <p style={{ textAlign: 'center', color: '#888', fontSize: '13px', padding: '20px 0' }}>
                    保存されたマイテンプレートはまだありません
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px', maxHeight: '240px', overflowY: 'auto' }}>
                    {myTemplates.map(tpl => (
                      <div key={tpl.id} style={{ padding: '12px', border: '1px solid #eee', borderRadius: '8px', backgroundColor: '#fff' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <span style={{ fontWeight: 'bold', fontSize: '14px' }}>{tpl.name}</span>
                          <button
                            onClick={() => handleDeleteMyTemplate(tpl.id)}
                            style={{ background: 'none', border: 'none', color: '#999', cursor: 'pointer', fontSize: '14px' }}
                          >
                            ✕
                          </button>
                        </div>
                        <div style={{ fontSize: '12px', color: '#666', marginBottom: '10px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {tpl.items.join('、')}
                        </div>
                        <button
                          onClick={() => handleApplyMyTemplate(tpl)}
                          style={{
                            width: '100%', padding: '7px', borderRadius: '6px', border: 'none',
                            backgroundColor: '#FFF3E0', color: '#E65100', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer'
                          }}
                        >
                          このリスト（{tpl.items.length}件）を追加
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={() => setIsTemplateOpen(false)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>閉じる</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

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

      {/* 部屋設定モーダル */}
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