import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

// Firebase 接続設定（chirimaster-8170e / Realtime Database）
// 未設定・空欄の場合はアプリを落とさず、CPU練習対戦モードへフォールバックする。
const firebaseConfig = {
  apiKey: 'AIzaSyB1jtYewZmcvmQsWToC38qyf4IbPGZCIbg',
  authDomain: 'chirimaster-8170e.firebaseapp.com',
  projectId: 'chirimaster-8170e',
  storageBucket: 'chirimaster-8170e.firebasestorage.app',
  messagingSenderId: '503602349557',
  appId: '1:503602349557:web:f96446cd52e88a4aa0ccbc',
  measurementId: 'G-2BSZ812KBM',
  databaseURL:
    'https://chirimaster-8170e-default-rtdb.asia-southeast1.firebasedatabase.app',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.databaseURL,
);

let app: FirebaseApp | null = null;
let rtdb: Database | null = null;
let auth: Auth | null = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    rtdb = getDatabase(app);
    auth = getAuth(app);
  } catch (error) {
    console.warn(
      '[firebase] 初期化に失敗しました。CPU練習対戦モードで動作します。',
      error,
    );
    app = null;
    rtdb = null;
    auth = null;
  }
} else {
  console.warn(
    '[firebase] 設定が未入力のため、CPU練習対戦モードで動作します。',
  );
}

export { rtdb, auth };
