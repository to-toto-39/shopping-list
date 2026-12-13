import { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { EVENT_OPTIONS, generateTemplateItems, type EventType, type TemplateItem } from './templates';
import { getAmazonSearchUrl, getRakutenSearchUrl, shouldShowAffiliateLinks } from './affiliate';
import { Onboarding } from './Onboarding';
import { AdBanner } from './AdBanner';
import { Footer } from './Footer';

// ==========================================
// 1. 型定義（データの設計図）
// ==========================================

type Item = {
  id: string;
  name: string;
  quantity?: number; // 個数（任意）
  assignee: string;  // 担当者名
  color: string;     // 担当者の色
  completed: boolean;
  createdAt?: number;
  category?: 'food' | 'gear'; // 飲食物か備品か（アフィリエイト表示の判定に使用）
};

type Member = {
  id: string; // 画面内での識別用ID（Firestoreには保存しない）
  name: string;
  color: string;
};

type MyTemplate = {
  id: string;
  name: string;
  items: string[];
};

// ==========================================
// 2. 定数・ヘルパー関数
// ==========================================

const MY_TEMPLATES_KEY = 'my-shopping-templates';
const PURCHASE_HISTORY_KEY = 'kagotto-purchase-history';
const AI_RATE_LIMIT_KEY = 'kagotto-ai-usage-timestamps';
const AI_COOLDOWN_MS = 15 * 1000;        // 15秒クールダウン
const AI_HOURLY_LIMIT = 5;               // 1時間あたり5回まで
const AI_DAILY_LIMIT = 10;               // 24時間あたり10回まで

// よく買う日用品・食材（ワンタップ追加用）
const STAPLE_ITEMS: string[] = [
  '牛乳',
  '卵',
  'ティッシュ',
  '洗剤',
  'パン',
  'お米',
  'ゴミ袋',
  '水・お茶',
];

// 16色のカラーパレット（大人数でも見分けやすい配色）
const COLOR_PALETTE = [
  '#F07D0D', // オレンジ
  '#00B894', // エメラルド
  '#F5D742', // イエロー
  '#FF6B9D', // ピンク
  '#0984E3', // ブルー
  '#A29BFE', // パープル
  '#E17055', // コーラル
  '#00CEC9', // シアン
  '#6C5CE7', // インディゴ
  '#55EFC4', // ミント
  '#FD79A8', // ローズ
  '#FDCB6E', // マスタード
  '#D63031', // レッド
  '#74B9FF', // スカイブルー
  '#7BED9F', // ライム
  '#B2BEC3', // グレー
];

const UNDECIDED_MEMBER: Member = { id: 'undecided', name: '未定', color: '#E0E0E0' };

const DEFAULT_MEMBERS: Member[] = [
  { id: 'default-0', name: 'Aさん', color: COLOR_PALETTE[0] },
  { id: 'default-1', name: 'Bさん', color: COLOR_PALETTE[1] },
  { id: 'default-2', name: 'Cさん', color: COLOR_PALETTE[2] },
];

const generateMemberId = (): string => {
  return `m-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
};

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
  const [roomId, setRoomId] = useState<string | null>(() => getInitialRoomId());

  // 部屋の基本情報（Firestoreとリアルタイム同期）
  const [roomTitle, setRoomTitle] = useState('買い出しリスト');
  const [members, setMembers] = useState<Member[]>(DEFAULT_MEMBERS);
  const [items, setItems] = useState<Item[]>([]);

  // 担当者絞り込みフィルター（null = 全員表示、string = member.id）
  const [filterMemberId, setFilterMemberId] = useState<string | null>(null);

  // アイテム追加モーダル用
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [inputQuantity, setInputQuantity] = useState<string>('');
  const [selectedMember, setSelectedMember] = useState<Member>(UNDECIDED_MEMBER);
  const [quickAddedNotice, setQuickAddedNotice] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // 過去の買い物履歴（localStorageに保存）
  const [purchaseHistory, setPurchaseHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(PURCHASE_HISTORY_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // アイテム編集モーダル用（商品名タップで開く）
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemQuantity, setEditItemQuantity] = useState<number>(0);
  const [editItemMember, setEditItemMember] = useState<Member>(UNDECIDED_MEMBER);

  // 部屋設定モーダル用
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editMembers, setEditMembers] = useState<Member[]>([]);
  const [newMemberName, setNewMemberName] = useState('');

  // ランダム割り振り演出用
  const [isShuffling, setIsShuffling] = useState(false);
  const [shuffleTick, setShuffleTick] = useState(0);

  // AI提案・テンプレートモーダル用
  const [isTemplateOpen, setIsTemplateOpen] = useState(false);
  const [templateTab, setTemplateTab] = useState<'ai' | 'preset' | 'my'>('ai');
  const [eventType, setEventType] = useState<EventType>('bbq');
  const [peopleCount, setPeopleCount] = useState(4);
  const [excludedIndices, setExcludedIndices] = useState<number[]>([]);

  // AI生成タブ用
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiGeneratedItems, setAiGeneratedItems] = useState<TemplateItem[]>([]);
  const [aiExcludedIndices, setAiExcludedIndices] = useState<number[]>([]);

  // マイテンプレート用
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

  useEffect(() => {
    if (!roomId) return;
    const roomRef = doc(db, 'rooms', roomId);
    const unsubscribe = onSnapshot(roomRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data.title) setRoomTitle(data.title);
        if (Array.isArray(data.members)) {
          const normalizedMembers: Member[] = data.members.map((m: { name: string; color: string }, idx: number) => ({
            id: `member-${idx}`,
            name: m.name,
            color: m.color,
          }));
          setMembers(normalizedMembers);
        }
      }
    });
    return () => unsubscribe();
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    const itemsCollection = collection(db, 'rooms', roomId, 'items');
    const unsubscribe = onSnapshot(itemsCollection, (snapshot) => {
      const firebaseItems = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          name: data.name,
          quantity: typeof data.quantity === 'number' ? data.quantity : undefined,
          assignee: data.assignee,
          color: data.color,
          completed: data.completed,
          createdAt: data.createdAt || 0,
          category: data.category,
        } as Item;
      });
      firebaseItems.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      setItems(firebaseItems);
    });
    return () => unsubscribe();
  }, [roomId]);

  // アイテムが特定のメンバーに割り当てられているか判定（同名メンバーも色で区別）
  const isItemAssignedToMember = (item: Item, member: Member): boolean => {
    if (member.id === UNDECIDED_MEMBER.id) {
      return item.assignee === UNDECIDED_MEMBER.name;
    }
    if (item.assignee !== member.name) return false;
    const sameNameMembers = members.filter(m => m.name === member.name);
    if (sameNameMembers.length <= 1) return true;
    const colorMatched = sameNameMembers.find(m => m.color === item.color);
    if (colorMatched) {
      return colorMatched.id === member.id;
    }
    return sameNameMembers[0].id === member.id;
  };

  // ------------------------------------------
  // 5. 履歴保存 & アイテムの追加・編集・完了・削除処理
  // ------------------------------------------

  const recordToHistory = (names: string[]) => {
    const cleaned = names.map(n => n.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setPurchaseHistory(prev => {
      const merged = [...cleaned, ...prev.filter(item => !cleaned.includes(item))].slice(0, 24);
      try {
        localStorage.setItem(PURCHASE_HISTORY_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
      return merged;
    });
  };

  const handleClearHistory = () => {
    if (!window.confirm('過去の買い物履歴をすべて消去しますか？')) return;
    setPurchaseHistory([]);
    try {
      localStorage.removeItem(PURCHASE_HISTORY_KEY);
    } catch {
      // ignore
    }
  };

  const openAddModal = () => {
    if (filterMemberId) {
      const matched = [UNDECIDED_MEMBER, ...members].find(m => m.id === filterMemberId);
      setSelectedMember(matched || UNDECIDED_MEMBER);
    } else {
      setSelectedMember(UNDECIDED_MEMBER);
    }
    setQuickAddedNotice('');
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!inputText.trim() || !roomId) return;
    const trimmedName = inputText.trim();
    const parsedQty = parseInt(inputQuantity, 10);
    try {
      const itemsCollection = collection(db, 'rooms', roomId, 'items');
      await addDoc(itemsCollection, {
        name: trimmedName,
        quantity: !isNaN(parsedQty) && parsedQty > 0 ? parsedQty : null,
        assignee: selectedMember.name,
        color: selectedMember.color,
        completed: false,
        createdAt: Date.now()
      });
      recordToHistory([trimmedName]);
      setInputText('');
      setInputQuantity('');
      setIsModalOpen(false);
    } catch (err) {
      console.error('アイテム追加エラー:', err);
      alert('アイテムの追加に失敗しました。通信状況や設定を確認してください。');
    }
  };

  // 履歴やよく買う日用品・食材からワンタップで即追加
  const handleQuickAddItem = async (itemName: string) => {
    if (!roomId || !itemName.trim()) return;
    const trimmedName = itemName.trim();
    try {
      const itemsCollection = collection(db, 'rooms', roomId, 'items');
      await addDoc(itemsCollection, {
        name: trimmedName,
        quantity: null,
        assignee: selectedMember.name,
        color: selectedMember.color,
        completed: false,
        createdAt: Date.now()
      });
      recordToHistory([trimmedName]);
      setQuickAddedNotice(`「${trimmedName}」を追加しました！`);
      setTimeout(() => {
        setQuickAddedNotice(prev => (prev === `「${trimmedName}」を追加しました！` ? '' : prev));
      }, 1800);
    } catch (err) {
      console.error('ワンタップ追加エラー:', err);
      alert('アイテムの追加に失敗しました。');
    }
  };

  const openEditItemModal = (item: Item) => {
    setEditingItem(item);
    setEditItemName(item.name);
    setEditItemQuantity(item.quantity || 0);
    const matched = [UNDECIDED_MEMBER, ...members].find(m => isItemAssignedToMember(item, m));
    setEditItemMember(
      matched || {
        id: `legacy-${item.assignee}-${item.color}`,
        name: item.assignee,
        color: item.color,
      }
    );
  };

  const handleUpdateItem = async () => {
    if (!editingItem || !editItemName.trim() || !roomId) return;
    const itemRef = doc(db, 'rooms', roomId, 'items', editingItem.id);
    await updateDoc(itemRef, {
      name: editItemName.trim(),
      quantity: editItemQuantity > 0 ? editItemQuantity : null,
      assignee: editItemMember.name,
      color: editItemMember.color,
    });
    recordToHistory([editItemName.trim()]);
    setEditingItem(null);
  };

  const toggleComplete = async (item: Item, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!roomId) return;
    const nextCompleted = !item.completed;
    const itemRef = doc(db, 'rooms', roomId, 'items', item.id);
    await updateDoc(itemRef, { completed: nextCompleted });
    if (nextCompleted) {
      recordToHistory([item.name]);
    }
  };

  const deleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!roomId) return;
    if (window.confirm('このアイテムを削除しますか？')) {
      const itemRef = doc(db, 'rooms', roomId, 'items', id);
      await deleteDoc(itemRef);
    }
  };

  // 完了済みアイテムを一括削除
  const handleDeleteCompleted = async () => {
    if (!roomId) return;
    const completedItems = items.filter(item => item.completed);
    if (completedItems.length === 0) return;
    if (!window.confirm(`完了済みの${completedItems.length}件を一括削除しますか？\n（※削除した商品も「＋」の履歴からワンタップで再追加できます）`)) {
      return;
    }
    recordToHistory(completedItems.map(i => i.name));
    const batch = writeBatch(db);
    completedItems.forEach(item => {
      const itemRef = doc(db, 'rooms', roomId, 'items', item.id);
      batch.delete(itemRef);
    });
    await batch.commit();
  };

  // ------------------------------------------
  // 6. 共有・部屋設定・ランダム割り振り処理
  // ------------------------------------------

  const copyShareUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openSettings = () => {
    setEditTitle(roomTitle);
    setEditMembers(members.map(m => ({ ...m })));
    setNewMemberName('');
    setIsSettingsOpen(true);
  };

  const handleAddMember = () => {
    const trimmed = newMemberName.trim();
    if (!trimmed) return;
    const unusedColor = COLOR_PALETTE.find(c => !editMembers.some(m => m.color === c));
    const nextColor = unusedColor || COLOR_PALETTE[editMembers.length % COLOR_PALETTE.length];
    setEditMembers([...editMembers, { id: generateMemberId(), name: trimmed, color: nextColor }]);
    setNewMemberName('');
  };

  const handleRemoveMember = (id: string) => {
    setEditMembers(editMembers.filter(m => m.id !== id));
  };

  // 設定モーダル内でメンバーの色を変更（タップで次の色に切り替え）
  const handleChangeMemberColor = (id: string) => {
    setEditMembers(editMembers.map(member => {
      if (member.id !== id) return member;
      const currentIdx = COLOR_PALETTE.indexOf(member.color);
      const nextColor = COLOR_PALETTE[(currentIdx + 1) % COLOR_PALETTE.length];
      return { ...member, color: nextColor };
    }));
  };

  const handleSaveSettings = async () => {
    if (!roomId) return;
    const roomRef = doc(db, 'rooms', roomId);
    await setDoc(roomRef, {
      title: editTitle.trim() || '買い出しリスト',
      members: editMembers.map(({ name, color }) => ({ name, color })),
    }, { merge: true });
    setFilterMemberId(null);
    setIsSettingsOpen(false);
  };

  const handleRandomAssign = () => {
    if (!roomId) return;
    const undecidedItems = items.filter(item => isItemAssignedToMember(item, UNDECIDED_MEMBER) && !item.completed);
    if (undecidedItems.length === 0 || members.length === 0 || isShuffling) return;

    setIsShuffling(true);
    const interval = setInterval(() => {
      setShuffleTick(prev => prev + 1);
    }, 80);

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
  // 7. AI提案・テンプレート・マイテンプレ処理
  // ------------------------------------------

  const openTemplateModal = () => {
    setPeopleCount(Math.max(2, members.length));
    setExcludedIndices([]);
    setNewTemplateName(roomTitle);
    setAiError('');
    setIsTemplateOpen(true);
  };

  const toggleTemplateItem = (index: number) => {
    setExcludedIndices(prev =>
      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
    );
  };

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

    if (roomTitle === '買い出しリスト') {
      const selectedEvent = EVENT_OPTIONS.find(e => e.id === eventType);
      const roomRef = doc(db, 'rooms', roomId);
      batch.set(roomRef, {
        title: `${selectedEvent?.label || ''}買い出し（${peopleCount}人）`,
        members: members.map(({ name, color }) => ({ name, color })),
      }, { merge: true });
    }

    await batch.commit();
    recordToHistory(itemsToAdd.map(i => i.name));
    setIsTemplateOpen(false);
  };

  const handleGenerateAi = async () => {
    if (!aiPrompt.trim() || isGeneratingAi) return;

    // 時間単位の回数制限チェック
    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    const oneDayAgo = now - 24 * 60 * 60 * 1000;

    let timestamps: number[] = [];
    try {
      const saved = localStorage.getItem(AI_RATE_LIMIT_KEY);
      if (saved) {
        timestamps = (JSON.parse(saved) as number[]).filter(t => t > oneDayAgo);
      }
    } catch {
      timestamps = [];
    }

    const lastUsed = timestamps[timestamps.length - 1];
    if (lastUsed && now - lastUsed < AI_COOLDOWN_MS) {
      const waitSec = Math.ceil((AI_COOLDOWN_MS - (now - lastUsed)) / 1000);
      setAiError(`少し時間をおいてからお試しください（あと${waitSec}秒）`);
      return;
    }

    const hourlyCount = timestamps.filter(t => t > oneHourAgo).length;
    if (hourlyCount >= AI_HOURLY_LIMIT) {
      setAiError(`AI生成は1時間に${AI_HOURLY_LIMIT}回までです。少し時間をおいてお試しください。`);
      return;
    }

    if (timestamps.length >= AI_DAILY_LIMIT) {
      setAiError(`本日のAI生成上限（${AI_DAILY_LIMIT}回）に達しました。明日またお試しください。`);
      return;
    }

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
        const updated = [...timestamps, now];
        localStorage.setItem(AI_RATE_LIMIT_KEY, JSON.stringify(updated));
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

  const toggleAiItem = (index: number) => {
    setAiExcludedIndices(prev =>
      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
    );
  };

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
        members: members.map(({ name, color }) => ({ name, color })),
      }, { merge: true });
    }

    await batch.commit();
    recordToHistory(itemsToAdd.map(i => i.name));
    setIsTemplateOpen(false);
  };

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

  const handleDeleteMyTemplate = (id: string) => {
    if (!window.confirm('このマイテンプレートを削除しますか？')) return;
    const updated = myTemplates.filter(t => t.id !== id);
    setMyTemplates(updated);
    localStorage.setItem(MY_TEMPLATES_KEY, JSON.stringify(updated));
  };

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
    recordToHistory(template.items);
    setIsTemplateOpen(false);
  };

  const selectableMembers = [UNDECIDED_MEMBER, ...members];
  const undecidedCount = items.filter(item => isItemAssignedToMember(item, UNDECIDED_MEMBER) && !item.completed).length;
  const completedCount = items.filter(item => item.completed).length;
  const activeFilterMember = filterMemberId
    ? selectableMembers.find(m => m.id === filterMemberId) || null
    : null;
  const displayedItems = activeFilterMember
    ? items.filter(item => isItemAssignedToMember(item, activeFilterMember))
    : items;
  const previewItems = generateTemplateItems(eventType, peopleCount);

  // 履歴から定番日用品と重複しないものを抽出
  const uniqueHistoryItems = purchaseHistory.filter(name => !STAPLE_ITEMS.includes(name));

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
      
      {/* ヘッダー */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '8px' }}>
        <h1 style={{ fontSize: '20px', margin: 0, borderBottom: '2px solid #333', paddingBottom: '5px', wordBreak: 'break-word' }}>
          {roomTitle}
        </h1>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button 
            onClick={openTemplateModal}
            style={{ padding: '7px 10px', borderRadius: '20px', border: 'none', backgroundColor: '#FFF3E0', color: '#E65100', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
          >
            ✨ AI提案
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

      {/* メンバー一覧（タップで自分の担当分だけに絞り込み） */}
      <div style={{ marginBottom: '18px' }}>
        <div style={{ fontSize: '11px', color: '#888', marginBottom: '6px' }}>
          タップで担当分だけ絞り込み
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setFilterMemberId(null)}
            style={{
              display: 'flex', alignItems: 'center', gap: '4px',
              padding: '6px 11px', borderRadius: '20px',
              border: filterMemberId === null ? '1.5px solid #333' : '1.5px solid #e0e0e0',
              backgroundColor: filterMemberId === null ? '#333' : '#fff',
              color: filterMemberId === null ? '#fff' : '#555',
              fontWeight: filterMemberId === null ? 'bold' : 'normal',
              fontSize: '12px', cursor: 'pointer', transition: 'all 0.15s',
            }}
          >
            全員 ({items.length})
          </button>

          {members.map((member) => {
            const count = items.filter(i => isItemAssignedToMember(i, member)).length;
            const isSelected = filterMemberId === member.id;
            return (
              <button
                type="button"
                key={member.id}
                onClick={() => setFilterMemberId(isSelected ? null : member.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '5px',
                  padding: '6px 11px', borderRadius: '20px',
                  border: isSelected ? `2px solid ${member.color}` : '1.5px solid #e0e0e0',
                  backgroundColor: isSelected ? '#FFF8F0' : '#fff',
                  color: '#222',
                  fontWeight: isSelected ? 'bold' : 'normal',
                  fontSize: '12px', cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                <div style={{ width: '12px', height: '12px', backgroundColor: member.color, borderRadius: '3px', flexShrink: 0 }}></div>
                <span>{member.name}</span>
                <span style={{ color: '#888', fontSize: '11px' }}>({count})</span>
              </button>
            );
          })}

          {items.some(i => isItemAssignedToMember(i, UNDECIDED_MEMBER)) && (
            <button
              type="button"
              onClick={() => setFilterMemberId(filterMemberId === UNDECIDED_MEMBER.id ? null : UNDECIDED_MEMBER.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: '5px',
                padding: '6px 11px', borderRadius: '20px',
                border: filterMemberId === UNDECIDED_MEMBER.id ? '2px solid #999' : '1.5px solid #e0e0e0',
                backgroundColor: filterMemberId === UNDECIDED_MEMBER.id ? '#f0f0f0' : '#fff',
                color: '#555',
                fontWeight: filterMemberId === UNDECIDED_MEMBER.id ? 'bold' : 'normal',
                fontSize: '12px', cursor: 'pointer',
              }}
            >
              <div style={{ width: '12px', height: '12px', backgroundColor: UNDECIDED_MEMBER.color, borderRadius: '3px' }}></div>
              <span>未定 ({items.filter(i => isItemAssignedToMember(i, UNDECIDED_MEMBER)).length})</span>
            </button>
          )}
        </div>
      </div>

      {/* 絞り込み中の通知バー */}
      {activeFilterMember && (
        <div
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            backgroundColor: '#FFF3E0', color: '#E65100',
            padding: '8px 12px', borderRadius: '8px', marginBottom: '16px', fontSize: '12px', fontWeight: 'bold',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '11px', height: '11px', backgroundColor: activeFilterMember.color, borderRadius: '3px', display: 'inline-block', border: '1px solid rgba(0,0,0,0.15)' }}></span>
            「{activeFilterMember.name}」の担当分のみ表示中（{displayedItems.length}件）
          </span>
          <button
            type="button"
            onClick={() => setFilterMemberId(null)}
            style={{ background: 'none', border: 'none', color: '#E65100', textDecoration: 'underline', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
          >
            解除
          </button>
        </div>
      )}

      {/* ランダム割り振りボタン */}
      {!activeFilterMember && undecidedCount > 0 && members.length > 0 && (
        <button
          onClick={handleRandomAssign}
          disabled={isShuffling}
          style={{
            width: '100%',
            padding: '12px',
            marginBottom: '22px',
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
            ✨ AI提案・テンプレからリストを作成
          </button>
        </div>
      )}

      {/* 絞り込み結果が0件のとき */}
      {items.length > 0 && displayedItems.length === 0 && activeFilterMember && (
        <div style={{ textAlign: 'center', padding: '32px 16px', backgroundColor: '#fafafa', borderRadius: '12px', border: '1px dashed #ddd', marginBottom: '20px' }}>
          <p style={{ margin: '0 0 12px', color: '#666', fontSize: '13px' }}>
            「{activeFilterMember.name}」の担当アイテムはまだありません
          </p>
          <button
            type="button"
            onClick={() => setFilterMemberId(null)}
            style={{ padding: '8px 16px', borderRadius: '20px', border: '1px solid #ccc', backgroundColor: '#fff', fontSize: '12px', cursor: 'pointer' }}
          >
            全員のリストを表示する
          </button>
        </div>
      )}

      {/* アイテム一覧 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', paddingBottom: '24px' }}>
        {displayedItems.map((item, idx) => {
          const isTarget = isShuffling && isItemAssignedToMember(item, UNDECIDED_MEMBER) && !item.completed;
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
                onClick={(e) => toggleComplete(item, e)}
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

              {/* 商品名・個数・担当者・追加時刻：タップで編集モーダルを開く */}
              <div
                onClick={() => openEditItemModal(item)}
                style={{ flexGrow: 1, cursor: 'pointer', minWidth: 0 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 'bold', fontSize: '17px', textDecoration: item.completed ? 'line-through' : 'none', wordBreak: 'break-word' }}>
                    {item.name}
                  </span>
                  {item.quantity && item.quantity > 0 && (
                    <span style={{
                      fontSize: '12px', fontWeight: 'bold', color: '#E65100',
                      backgroundColor: '#FFF3E0', padding: '2px 7px', borderRadius: '10px',
                      textDecoration: item.completed ? 'line-through' : 'none',
                    }}>
                      ×{item.quantity}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#666', marginTop: '2px', flexWrap: 'wrap' }}>
                  <span>担当: {displayAssignee}</span>
                  {addedTime && <span style={{ color: '#999', fontSize: '11px' }}>・{addedTime}</span>}
                </div>

                {/* 生鮮食品以外の未完了アイテムに通販リンクを表示 */}
{!item.completed && shouldShowAffiliateLinks(item.name, item.category) && (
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

      {/* 完了済みを一括削除ボタン */}
      {completedCount > 0 && (
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <button
            type="button"
            onClick={handleDeleteCompleted}
            style={{
              padding: '9px 16px',
              borderRadius: '20px',
              border: '1px solid #FFCDD2',
              backgroundColor: '#FFF5F5',
              color: '#C62828',
              fontSize: '12px',
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            🗑️ 完了済みの{completedCount}件を一括削除
          </button>
        </div>
      )}

      {/* 下部余白確保 */}
      <div style={{ paddingBottom: '56px' }}>
        {/* 景品表示法（ステマ規制）対応のPR表記 */}
{items.some(item => !item.completed && shouldShowAffiliateLinks(item.name, item.category)) && (
          <p style={{ textAlign: 'center', fontSize: '11px', color: '#999', marginTop: '0', marginBottom: '16px' }}>
            ※商品リンクにはアフィリエイト（PR）が含まれます
          </p>
        )}

        {/* 広告枠とフッター */}
        <AdBanner />
        <Footer />
      </div>

      {/* 右下の追加ボタン（＋） */}
      <button 
        onClick={openAddModal} 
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
              style={{ width: '100%', padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc', marginBottom: '16px', boxSizing: 'border-box' }}
            />

            <label style={{ display: 'block', fontSize: '13px', color: '#666', marginBottom: '6px' }}>個数（0で非表示）</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
              <button
                type="button"
                onClick={() => setEditItemQuantity(Math.max(0, editItemQuantity - 1))}
                style={{ width: '36px', height: '36px', borderRadius: '50%', border: '1px solid #ccc', backgroundColor: '#fff', fontSize: '18px', cursor: 'pointer' }}
              >
                −
              </button>
              <span style={{ fontSize: '18px', fontWeight: 'bold', minWidth: '48px', textAlign: 'center', color: editItemQuantity > 0 ? '#222' : '#999' }}>
                {editItemQuantity > 0 ? `×${editItemQuantity}` : 'なし'}
              </span>
              <button
                type="button"
                onClick={() => setEditItemQuantity(editItemQuantity + 1)}
                style={{ width: '36px', height: '36px', borderRadius: '50%', border: '1px solid #ccc', backgroundColor: '#fff', fontSize: '18px', cursor: 'pointer' }}
              >
                ＋
              </button>
            </div>

            <h3 style={{ fontSize: '14px', marginBottom: '10px', color: '#666' }}>担当者を変更</h3>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '25px', flexWrap: 'wrap' }}>
              {selectableMembers.map((member) => {
                const isSelected = editItemMember.id === member.id;
                return (
                  <button
                    key={member.id}
                    onClick={() => setEditItemMember(member)}
                    style={{
                      padding: '8px 12px', borderRadius: '20px', cursor: 'pointer',
                      border: isSelected ? `2px solid ${member.color}` : '2px solid transparent',
                      backgroundColor: isSelected ? '#fff' : '#f5f5f5',
                      fontWeight: isSelected ? 'bold' : 'normal',
                      display: 'flex', alignItems: 'center', gap: '5px'
                    }}
                  >
                    <div style={{ width: '12px', height: '12px', backgroundColor: member.color, borderRadius: '3px' }}></div>
                    {member.name}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button onClick={() => setEditingItem(null)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>キャンセル</button>
              <button onClick={handleUpdateItem} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>保存する</button>
            </div>
          </div>
        </div>
      )}

      {/* AI提案・テンプレートモーダル */}
      {isTemplateOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 10 }}>
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', width: '100%', maxWidth: '360px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)', maxHeight: '85vh', overflowY: 'auto' }}>
            <h2 style={{ marginTop: 0, fontSize: '18px', marginBottom: '12px' }}>✨ AI提案・リスト作成</h2>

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
                ✨ AI提案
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
                    style={{ flexGrow: 1, minWidth: 0, padding: '10px', fontSize: '16px', borderRadius: '8px', border: '1px solid #ccc' }}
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
                      style={{ flexGrow: 1, minWidth: 0, padding: '8px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc' }}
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

      {/* アイテム追加モーダル（自由入力 ＋ ワンタップ履歴・日用品復活） */}
      {isModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 10 }}>
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', width: '100%', maxWidth: '360px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)', maxHeight: '88vh', overflowY: 'auto' }}>
            <h2 style={{ marginTop: 0, fontSize: '18px', marginBottom: '15px' }}>買うものを追加</h2>
            
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <input 
                type="text" 
                placeholder="商品名（例：焼きそば）" 
                value={inputText} 
                onChange={(e) => setInputText(e.target.value)} 
                style={{ flexGrow: 1, minWidth: 0, padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc', boxSizing: 'border-box' }} 
              />
              <input
                type="number"
                min="1"
                inputMode="numeric"
                placeholder="個数"
                value={inputQuantity}
                onChange={(e) => setInputQuantity(e.target.value)}
                style={{ width: '76px', flexShrink: 0, padding: '10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc', boxSizing: 'border-box', textAlign: 'center' }}
              />
            </div>
            
            <h3 style={{ fontSize: '13px', marginBottom: '8px', color: '#666' }}>担当者を選択</h3>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' }}>
              {selectableMembers.map((member) => {
                const isSelected = selectedMember.id === member.id;
                return (
                  <button 
                    key={member.id} 
                    onClick={() => setSelectedMember(member)} 
                    style={{ 
                      padding: '7px 11px', borderRadius: '20px', cursor: 'pointer', fontSize: '13px',
                      border: isSelected ? `2px solid ${member.color}` : '2px solid transparent', 
                      backgroundColor: isSelected ? '#fff' : '#f5f5f5', 
                      fontWeight: isSelected ? 'bold' : 'normal', 
                      display: 'flex', alignItems: 'center', gap: '5px' 
                    }}
                  >
                    <div style={{ width: '11px', height: '11px', backgroundColor: member.color, borderRadius: '3px' }}></div>
                    {member.name}
                  </button>
                );
              })}
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '18px' }}>
              <button onClick={() => setIsModalOpen(false)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#eee', cursor: 'pointer' }}>閉じる</button>
              <button onClick={handleSave} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: COLOR_PALETTE[0], color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>追加する</button>
            </div>

            {/* ワンタップ追加エリア（過去の買い物履歴 ＆ よく買う日用品・食材） */}
            <div style={{ borderTop: '1px solid #eee', paddingTop: '14px' }}>
              {quickAddedNotice && (
                <div style={{ backgroundColor: '#E8F5E9', color: '#2E7D32', padding: '7px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', marginBottom: '10px', textAlign: 'center' }}>
                  ✅ {quickAddedNotice}
                </div>
              )}

              {/* 過去の買い物履歴 */}
              {uniqueHistoryItems.length > 0 && (
                <div style={{ marginBottom: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#555' }}>
                      🕒 過去の買い物履歴（タップで再追加）
                    </span>
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      style={{ background: 'none', border: 'none', color: '#999', fontSize: '11px', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
                    >
                      履歴消去
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {uniqueHistoryItems.slice(0, 12).map((histName, idx) => {
                      const inActiveList = items.some(i => i.name === histName && !i.completed);
                      return (
                        <button
                          key={`${histName}-${idx}`}
                          type="button"
                          onClick={() => handleQuickAddItem(histName)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '16px',
                            border: inActiveList ? '1px solid #FFE0B2' : '1px solid #ddd',
                            backgroundColor: inActiveList ? '#FFF8E1' : '#f9f9f9',
                            color: inActiveList ? '#E65100' : '#333',
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          ＋ {histName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* よく買う日用品・食材 */}
              <div>
                <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#555', marginBottom: '6px' }}>
                  🛒 よく買う日用品・食材（ワンタップ追加）
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {STAPLE_ITEMS.map((staple) => {
                    const inActiveList = items.some(i => i.name === staple && !i.completed);
                    return (
                      <button
                        key={staple}
                        type="button"
                        onClick={() => handleQuickAddItem(staple)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '16px',
                          border: inActiveList ? '1px solid #FFE0B2' : '1px solid #e0e0e0',
                          backgroundColor: inActiveList ? '#FFF8E1' : '#fff',
                          color: inActiveList ? '#E65100' : '#333',
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        ＋ {staple}
                      </button>
                    );
                  })}
                </div>
              </div>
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

            <label style={{ display: 'block', fontSize: '13px', color: '#666', marginBottom: '6px' }}>
              メンバー（色の四角をタップで色変更）
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px', maxHeight: '220px', overflowY: 'auto' }}>
              {editMembers.map((member) => (
                <div key={member.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', backgroundColor: '#f9f9f9', borderRadius: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => handleChangeMemberColor(member.id)}
                      title="タップして色を変更"
                      style={{
                        width: '22px', height: '22px', backgroundColor: member.color,
                        borderRadius: '4px', border: '1px solid rgba(0,0,0,0.15)', cursor: 'pointer', padding: 0
                      }}
                    />
                    <span>{member.name}</span>
                  </div>
                  <button 
                    type="button"
                    onClick={() => handleRemoveMember(member.id)}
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
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleAddMember();
                  }
                }}
                placeholder="名前を追加（Enterで連続追加）"
                style={{ flexGrow: 1, minWidth: 0, padding: '8px 10px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc' }} 
              />
              <button 
                type="button"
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