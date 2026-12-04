import { useEffect, useState } from 'react';
import { Bot, Wifi, WifiOff } from 'lucide-react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import type { Unit } from '../types';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import CpuLobby from './CpuLobby';
import OnlineLobby from './OnlineLobby';

interface Props {
  units: Unit[];
  playerName: string;
  onBack: () => void;
}

type Mode = 'online' | 'cpu';

/**
 * 対戦ロビーの入口。
 * Firebase が設定済みで匿名ログインできれば「オンライン対戦（本物）」を、
 * 未設定・失敗時は警告を表示して「CPU練習対戦」へ自動フォールバックする。
 */
export default function Lobby({ units, playerName, onBack }: Props) {
  const [uid, setUid] = useState<string | null>(null);
  const [authFailed, setAuthFailed] = useState(false);
  const [mode, setMode] = useState<Mode>('cpu');

  useEffect(() => {
    if (!auth) return;
    const authInstance = auth;
    const unsub = onAuthStateChanged(authInstance, (user) => {
      if (user) {
        setUid(user.uid);
        setMode('online');
      } else {
        signInAnonymously(authInstance).catch((e) => {
          console.warn('[firebase] 匿名ログインに失敗しました。CPU練習モードで動作します。', e);
          setAuthFailed(true);
        });
      }
    });
    return unsub;
  }, []);

  const onlineReady = isFirebaseConfigured && !authFailed && uid !== null;
  const showToggle = isFirebaseConfigured && !authFailed;

  return (
    <div>
      {!onlineReady && (
        <div className="mb-4 flex items-start gap-2 rounded-card border border-accent bg-accent/5 p-3 text-sm font-bold text-ink">
          <WifiOff size={17} strokeWidth={2} className="mt-0.5 shrink-0 text-accent" />
          <span>
            {isFirebaseConfigured && !authFailed
              ? 'オンライン対戦へ接続中です。接続できるまではCPU練習対戦が使えます。'
              : 'オンライン対戦に接続できないため、CPU練習対戦モードで動作しています。'}
          </span>
        </div>
      )}

      {showToggle && (
        <div className="mb-4 flex gap-2">
          <button
            onClick={() => uid && setMode('online')}
            disabled={!uid}
            className={`btn-solid inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold disabled:opacity-40 ${
              mode === 'online' ? 'bg-primary text-white hover:bg-primaryhover' : 'bg-white text-ink hover:border-primary'
            }`}
          >
            <Wifi size={15} strokeWidth={2} />
            オンライン対戦
          </button>
          <button
            onClick={() => setMode('cpu')}
            className={`btn-solid inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold ${
              mode === 'cpu' ? 'bg-primary text-white hover:bg-primaryhover' : 'bg-white text-ink hover:border-primary'
            }`}
          >
            <Bot size={15} strokeWidth={2} />
            CPU練習対戦
          </button>
        </div>
      )}

      {mode === 'online' && uid ? (
        <OnlineLobby units={units} playerName={playerName} uid={uid} onBack={onBack} />
      ) : (
        <CpuLobby units={units} playerName={playerName} onBack={onBack} />
      )}
    </div>
  );
}
