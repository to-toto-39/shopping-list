// 1. Firebaseの基本機能と、データベース（Firestore）の機能を読み込む
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

// 2. ▼▼▼ さきほどコピーしたご自身のコードに差し替えてください ▼▼▼
const firebaseConfig = {
  apiKey: "AIzaSyCj0KtmMSs4UbT5cSiwiyRlVKVgX9gJCEU",
  authDomain: "shopping-list-app-f9eba.firebaseapp.com",
  projectId: "shopping-list-app-f9eba",
  storageBucket: "shopping-list-app-f9eba.firebasestorage.app",
  messagingSenderId: "428411017955",
  appId: "1:428411017955:web:f0bf99441ed4b3cf3e03d6"
};

// ▲▲▲ ここまで ▲▲▲

// 3. アプリに鍵（Config）を渡して、Firebaseを起動する
const app = initializeApp(firebaseConfig);

// 4. データベース（Firestore）の接続窓口を作り、他のファイル（App.tsxなど）で使えるように export（公開）する
export const db = getFirestore(app);