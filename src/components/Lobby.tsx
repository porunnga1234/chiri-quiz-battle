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

const GUEST_KEY = 'chiri.guestUid';

function getGuestUid(): string {
  try {
    const stored = localStorage.getItem(GUEST_KEY);
    if (stored) return stored;
    const guest = `guest-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(GUEST_KEY, guest);
    return guest;
  } catch {
    return `guest-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * 対戦ロビーの入口。
 * Firebase が設定済みなら「オンライン対戦（Realtime Database）」を、
 * 未設定時は警告を表示して「CPU練習対戦」へフォールバックする。
 * 匿名ログインが使えない環境では、端末ごとのゲストIDでオンライン参加する。
 */
export default function Lobby({ units, playerName, onBack }: Props) {
  const [uid, setUid] = useState<string | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [mode, setMode] = useState<Mode>('cpu');

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    if (!auth) {
      setUid(getGuestUid());
      setGuestMode(true);
      setMode('online');
      return;
    }
    const authInstance = auth;
    const unsub = onAuthStateChanged(authInstance, (user) => {
      if (user) {
        setUid(user.uid);
        setGuestMode(false);
        setMode('online');
      } else {
        signInAnonymously(authInstance).catch((e) => {
          console.warn(
            '[firebase] 匿名ログインが利用できないため、ゲストIDでオンライン参加します。',
            e,
          );
          setUid(getGuestUid());
          setGuestMode(true);
          setMode('online');
        });
      }
    });
    return unsub;
  }, []);

  const onlineReady = isFirebaseConfigured && uid !== null;

  return (
    <div>
      {!isFirebaseConfigured && (
        <div className="mb-4 flex items-start gap-2 rounded-card border border-accent bg-accent/5 p-3 text-sm font-bold text-ink">
          <WifiOff size={17} strokeWidth={2} className="mt-0.5 shrink-0 text-accent" />
          <span>Firebase が未設定のため、CPU練習対戦モードで動作しています。</span>
        </div>
      )}
      {isFirebaseConfigured && guestMode && (
        <div className="mb-4 flex items-start gap-2 rounded-card border border-cardline bg-paper p-3 text-sm font-bold text-ink">
          <Wifi size={17} strokeWidth={2} className="mt-0.5 shrink-0 text-primary" />
          <span>匿名ログインが未設定のため、ゲストIDでオンライン対戦に参加しています。</span>
        </div>
      )}

      {isFirebaseConfigured && (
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

      {mode === 'online' && onlineReady && uid ? (
        <OnlineLobby units={units} playerName={playerName} uid={uid} onBack={onBack} />
      ) : (
        <CpuLobby units={units} playerName={playerName} onBack={onBack} />
      )}
    </div>
  );
}
