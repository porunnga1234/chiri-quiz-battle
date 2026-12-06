import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  Globe,
  Home,
  ListOrdered,
  Lock,
  MessageSquare,
  Play,
  Send,
  Swords,
  Timer,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import {
  get,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import type { Question, Unit } from '../types';
import { rtdb } from '../lib/firebase';
import { makeRoomCode, shuffle } from '../lib/store';
import OptionExplanations from './OptionExplanations';
import QuestionChart from './QuestionChart';

interface Props {
  units: Unit[];
  playerName: string;
  uid: string;
  onBack: () => void;
}

type OnlineRule = 'normal' | 'double_last' | 'survival';
type RoomStatus = 'waiting' | 'playing' | 'finished';

interface RoomPlayer {
  name: string;
  badge: string;
  score: number;
  combo: number;
  misses: number;
  isAlive: boolean;
  currentAnswer: string | null;
  answerTimeMs: number | null;
  isReady: boolean;
}

interface RoomSettings {
  unitId: string; // 'all' = 全範囲
  questionCount: number;
  rule: OnlineRule;
  timeLimitSec?: number; // 0 = 無制限
  speedBonus?: boolean;
  includeOrdering?: boolean;
}

interface RoomData {
  roomId: string;
  hostId: string;
  status: RoomStatus;
  isPublic: boolean;
  settings: RoomSettings;
  questionIds: string[];
  currentQuestionIndex: number;
  questionStartedAt: number | null;
  players: Record<string, RoomPlayer>;
}

interface ChatMsg {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  type: 'text' | 'stamp' | 'system';
}

interface PubRoom {
  code: string;
  hostName: string;
  rangeLabel: string;
  count: number;
  rule: OnlineRule;
  members: number;
}

interface MyResult {
  playerOptionId: string | null;
  correct: boolean;
  points: number;
}

const DEFAULT_TIME_LIMIT_SEC = 15;
const QUICK_PHRASES = [
  'よろしくお願いします',
  'もう1戦やりましょう',
  '今の問題難しかった',
  'ナイス解答',
];
const RULE_LABELS: Record<OnlineRule, string> = {
  normal: '通常',
  double_last: '最終問題2倍',
  survival: 'サバイバル（2ミス脱落）',
};

function isCorrectAnswer(q: Question, answer: string | null): boolean {
  if (answer === null) return false;
  if (q.type === 'multiple_choice') return answer === q.correctOptionId;
  try {
    const picks = JSON.parse(answer) as string[];
    return (
      picks.length === (q.correctOrder?.length ?? 0) &&
      picks.every((id, i) => id === q.correctOrder?.[i])
    );
  } catch {
    return false;
  }
}

/** RTDB は配列や null 値を省略・オブジェクト化することがあるため正規化する */
function normalizeRoom(raw: Partial<RoomData> & { questionIds?: unknown }): RoomData {
  const q = raw.questionIds;
  const questionIds: string[] = Array.isArray(q)
    ? (q as string[])
    : q && typeof q === 'object'
      ? (Object.values(q as Record<string, string>) ?? [])
      : [];
  const players: Record<string, RoomPlayer> = {};
  if (raw.players && typeof raw.players === 'object') {
    for (const [pid, p] of Object.entries(raw.players)) {
      if (!p || typeof p !== 'object') continue;
      players[pid] = {
        name: p.name ?? 'ゲスト',
        badge: p.badge ?? '',
        score: Number(p.score) || 0,
        combo: Number(p.combo) || 0,
        misses: Number(p.misses) || 0,
        isAlive: p.isAlive !== false,
        currentAnswer:
          typeof p.currentAnswer === 'string' && p.currentAnswer.length > 0
            ? p.currentAnswer
            : null,
        answerTimeMs: typeof p.answerTimeMs === 'number' ? p.answerTimeMs : null,
        isReady: p.isReady !== false,
      };
    }
  }
  return {
    roomId: raw.roomId ?? '',
    hostId: raw.hostId ?? '',
    status: raw.status ?? 'waiting',
    isPublic: raw.isPublic ?? false,
    settings: { unitId: 'all', questionCount: 5, rule: 'normal', timeLimitSec: DEFAULT_TIME_LIMIT_SEC, speedBonus: true, includeOrdering: true, ...(raw.settings ?? {}) },
    questionIds,
    currentQuestionIndex: raw.currentQuestionIndex ?? 0,
    questionStartedAt: raw.questionStartedAt ?? null,
    players,
  };
}

export default function OnlineLobby({ units, playerName, uid, onBack }: Props) {
  const me = playerName.trim() || 'ゲスト';
  const db = rtdb;

  // 作成用設定
  const [range, setRange] = useState<string>('all');
  const [count, setCount] = useState<number>(5);
  const [rule, setRule] = useState<OnlineRule>('normal');
  const [timeLimit, setTimeLimit] = useState<number>(15);
  const [speedBonus, setSpeedBonus] = useState(true);
  const [includeOrdering, setIncludeOrdering] = useState(true);
  const [makePublic, setMakePublic] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ルーム状態（RTDB 同期）
  const [roomId, setRoomId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomData | null>(null);
  const [pubRooms, setPubRooms] = useState<PubRoom[]>([]);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');

  // 対戦ローカル状態
  const [myAnswer, setMyAnswer] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [reveal, setReveal] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [myResults, setMyResults] = useState<Record<string, MyResult>>({});

  const revealHandledRef = useRef(-1);
  const allAnsweredSinceRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!db) return;
    return onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
      const val = snap.val();
      if (typeof val === 'number') setServerOffsetMs(val);
    });
  }, [db]);

  const questionById = useMemo(() => {
    const map = new Map<string, Question>();
    units.forEach((u) => u.questions.forEach((q) => map.set(q.id, q)));
    return map;
  }, [units]);

  const rangeLabelOf = (unitId: string) =>
    unitId === 'all' ? '全範囲' : (units.find((u) => u.unitId === unitId)?.unitTitle ?? unitId);

  const isHost = room?.hostId === uid;
  const myPlayer = room?.players[uid];
  const currentQId = room && room.status !== 'waiting' ? room.questionIds[room.currentQuestionIndex] : undefined;
  const currentQ = currentQId ? questionById.get(currentQId) : undefined;
  const displayOptions = useMemo(
    () => (currentQ ? shuffle(currentQ.options) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentQId, room?.status],
  );
  const startedAtMs = room?.questionStartedAt ?? null;
  const timeLimitSec = room?.settings.timeLimitSec ?? DEFAULT_TIME_LIMIT_SEC;
  const estimatedServerNow = nowMs + serverOffsetMs;
  const timeLeft = timeLimitSec === 0 ? Infinity : startedAtMs ? Math.max(0, timeLimitSec - (estimatedServerNow - startedAtMs) / 1000) : timeLimitSec;

  /* ---------- 購読: 公開ルーム一覧 ---------- */
  useEffect(() => {
    if (!db || roomId) return;
    const unsub = onValue(
      ref(db, 'rooms'),
      (snap) => {
        const val = (snap.val() ?? {}) as Record<string, RoomData>;
        setPubRooms(
          Object.entries(val)
            .map(([code, data]) => ({ code, data: normalizeRoom(data) }))
            .filter(({ data }) => data.isPublic && data.status === 'waiting')
            .map(({ code, data }) => ({
              code,
              hostName: data.players[data.hostId]?.name ?? '不明',
              rangeLabel: rangeLabelOf(data.settings.unitId),
              count: data.settings.questionCount,
              rule: data.settings.rule,
              members: Object.keys(data.players).length,
            })),
        );
      },
      () => setPubRooms([]),
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, roomId, units]);

  /* ---------- 購読: ルーム本体 ---------- */
  useEffect(() => {
    if (!db || !roomId) return;
    const unsub = onValue(
      ref(db, `rooms/${roomId}`),
      (snap) => {
        if (!snap.exists()) {
          setRoom(null);
          setRoomId(null);
          setError('ルームが終了しました（ホストが退出しました）');
          return;
        }
        setRoom(normalizeRoom(snap.val() as RoomData));
      },
      (e) => {
        console.warn(e);
        setError('ルームの同期に失敗しました。通信環境を確認してください。');
      },
    );
    return unsub;
  }, [db, roomId]);

  /* ---------- 購読: チャット ---------- */
  useEffect(() => {
    if (!db || !roomId) return;
    const unsub = onValue(ref(db, `rooms/${roomId}/messages`), (snap) => {
      const val = (snap.val() ?? {}) as Record<string, Omit<ChatMsg, 'id'>>;
      const list = Object.entries(val)
        .map(([id, m]) => ({ id, ...m }))
        .sort((a, b) => a.id.localeCompare(b.id));
      setMessages(list);
    });
    return unsub;
  }, [db, roomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  /* ---------- 問題が切り替わったらローカル状態をリセット ---------- */
  useEffect(() => {
    setMyAnswer(null);
    setPicks([]);
    setReveal(false);
    revealHandledRef.current = -1;
    allAnsweredSinceRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQId, room?.status]);

  /* ---------- カウントダウン ---------- */
  useEffect(() => {
    if (!room || room.status !== 'playing' || reveal) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(iv);
  }, [room, reveal]);

  /* ---------- 正誤判定フェーズ（全員解答 or 時間切れ） ---------- */
  useEffect(() => {
    if (!db || !room || room.status !== 'playing' || !roomId || reveal) return;
    const idx = room.currentQuestionIndex;
    if (revealHandledRef.current === idx) return;
    const alive = Object.values(room.players).filter((p) => p.isAlive);
    const allAnswered =
      alive.length > 0 &&
      alive.every((p) => typeof p.currentAnswer === 'string' && p.currentAnswer.length > 0);
    const timeUp =
      timeLimitSec > 0 &&
      startedAtMs !== null &&
      Date.now() + serverOffsetMs - startedAtMs >= timeLimitSec * 1000;
    if (!allAnswered && !timeUp) {
      allAnsweredSinceRef.current = null;
      return;
    }
    if (allAnswered && !timeUp) {
      // 全員解答後も3秒間は選択を変更できる
      if (allAnsweredSinceRef.current === null) allAnsweredSinceRef.current = Date.now();
      if (Date.now() - allAnsweredSinceRef.current < 3000) return;
    }
    revealHandledRef.current = idx;
    setReveal(true);

    const q = questionById.get(room.questionIds[idx]);
    const mine = room.players[uid];
    if (!q || !mine) return;
    const correct = mine.isAlive ? isCorrectAnswer(q, mine.currentAnswer) : false;
    let points = 0;
    if (correct) {
      if (room.settings.speedBonus === false) {
        points = 100;
      } else {
        const refMs = timeLimitSec > 0 ? timeLimitSec * 1000 : 15000;
        const elapsedMs = mine.answerTimeMs ?? refMs;
        points = 100 + Math.max(0, Math.round((refMs - elapsedMs) / 100));
      }
      if (room.settings.rule === 'double_last' && idx === room.questionIds.length - 1) points *= 2;
    }
    const misses = mine.misses + (mine.isAlive && !correct ? 1 : 0);
    const isAlive = room.settings.rule === 'survival' ? misses < 2 : mine.isAlive;
    setMyResults((prev) => ({
      ...prev,
      [q.id]: {
        playerOptionId: q.type === 'multiple_choice' ? mine.currentAnswer : null,
        correct,
        points,
      },
    }));
    if (mine.isAlive) {
      update(ref(db, `rooms/${roomId}`), {
        [`players/${uid}/score`]: mine.score + points,
        [`players/${uid}/combo`]: correct ? mine.combo + 1 : 0,
        [`players/${uid}/misses`]: misses,
        [`players/${uid}/isAlive`]: isAlive,
      }).catch((e) => console.warn(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, nowMs]);

  /* ---------- ホスト: 次の問題への遷移（自動では進まない） ---------- */
  const advanceQuestion = async () => {
    if (!db || !room || !roomId || !isHost || room.status !== 'playing' || !reveal) return;
    try {
      const idx = room.currentQuestionIndex;
      const aliveCount = Object.values(room.players).filter((p) => p.isAlive).length;
      const isLast = idx >= room.questionIds.length - 1;
      if (isLast || (room.settings.rule === 'survival' && aliveCount <= 1)) {
        await update(ref(db, `rooms/${roomId}`), { status: 'finished' });
      } else {
        const updates: Record<string, unknown> = {
          currentQuestionIndex: idx + 1,
          questionStartedAt: serverTimestamp(),
        };
        Object.keys(room.players).forEach((pid) => {
          updates[`players/${pid}/currentAnswer`] = null;
          updates[`players/${pid}/answerTimeMs`] = null;
        });
        await update(ref(db, `rooms/${roomId}`), updates);
      }
    } catch (e) {
      console.warn(e);
    }
  };

  /* ---------- アクション ---------- */
  const newPlayer = (spectator: boolean): RoomPlayer => ({
    name: me,
    badge: '',
    score: 0,
    combo: 0,
    misses: 0,
    isAlive: !spectator,
    currentAnswer: null,
    answerTimeMs: null,
    isReady: true,
  });

  const postMessage = async (
    targetRoomId: string,
    text: string,
    type: ChatMsg['type'],
    senderName = me,
    senderId = uid,
  ) => {
    if (!db) return;
    try {
      await push(ref(db, `rooms/${targetRoomId}/messages`), {
        senderId,
        senderName,
        text: text.slice(0, 100),
        type,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      console.warn(e);
    }
  };

  const createRoom = async () => {
    if (!db || busy) return;
    setBusy(true);
    setError(null);
    try {
      let code = makeRoomCode();
      for (let i = 0; i < 5; i++) {
        const snap = await get(ref(db, `rooms/${code}`));
        if (!snap.exists()) break;
        code = makeRoomCode();
      }
      const data = {
        roomId: code,
        hostId: uid,
        status: 'waiting' as RoomStatus,
        isPublic: makePublic,
        settings: { unitId: range, questionCount: count, rule, timeLimitSec: timeLimit, speedBonus, includeOrdering } as RoomSettings,
        questionIds: [] as string[],
        currentQuestionIndex: 0,
        questionStartedAt: null,
        players: { [uid]: newPlayer(false) },
        createdAt: serverTimestamp(),
      };
      await set(ref(db, `rooms/${code}`), data);
      setRoomId(code);
      await postMessage(code, `${me} がルームを作成しました`, 'system', 'システム', 'system');
    } catch (e) {
      console.warn(e);
      setError('ルームを作成できませんでした。Realtime Database のルール設定を確認してください（database.rules.json をコンソールに貼り付けてください）。');
    } finally {
      setBusy(false);
    }
  };

  const joinRoomByCode = async (rawCode: string) => {
    if (!db || busy) return;
    const code = rawCode.trim().toUpperCase();
    if (code.length !== 4) return;
    setBusy(true);
    setError(null);
    try {
      const roomRef = ref(db, `rooms/${code}`);
      const snap = await get(roomRef);
      if (!snap.exists()) {
        setError('そのルームIDのルームは見つかりませんでした。');
        return;
      }
      const data = normalizeRoom(snap.val() as RoomData);
      if (data.status === 'finished') {
        setError('そのルームはすでに対戦が終了しています。');
        return;
      }
      if (!data.players[uid]) {
        const spectator = data.status === 'playing';
        await update(roomRef, { [`players/${uid}`]: newPlayer(spectator) });
        await postMessage(code, `${me} が入室しました`, 'system', 'システム', 'system');
      }
      setRoomId(code);
    } catch (e) {
      console.warn(e);
      setError('入室できませんでした。通信環境とデータベースのルールを確認してください。');
    } finally {
      setBusy(false);
    }
  };

  const leaveRoom = async () => {
    if (!db || !roomId || !room) return;
    const code = roomId;
    try {
      if (isHost) {
        await remove(ref(db, `rooms/${code}`));
      } else {
        await postMessage(code, `${me} が退出しました`, 'system', 'システム', 'system');
        await set(ref(db, `rooms/${code}/players/${uid}`), null);
      }
    } catch (e) {
      console.warn(e);
    }
    setRoomId(null);
    setRoom(null);
    setMyResults({});
  };

  const startGame = async () => {
    if (!db || !room || !roomId || !isHost) return;
    const { settings } = room;
    const source = settings.unitId === 'all' ? units : units.filter((u) => u.unitId === settings.unitId);
    const filterPool = (qs: Question[]) =>
      settings.includeOrdering === false ? qs.filter((q) => q.type === 'multiple_choice') : qs;
    let pool = shuffle(filterPool(source.flatMap((u) => u.questions)));
    if (pool.length < settings.questionCount) {
      const rest = shuffle(
        filterPool(units.flatMap((u) => u.questions).filter((q) => !pool.some((p) => p.id === q.id))),
      );
      pool = [...pool, ...rest];
    }
    const questionIds = pool.slice(0, settings.questionCount).map((q) => q.id);
    if (questionIds.length === 0) return;
    const updates: Record<string, unknown> = {
      status: 'playing',
      questionIds,
      currentQuestionIndex: 0,
      questionStartedAt: serverTimestamp(),
    };
    Object.keys(room.players).forEach((pid) => {
      updates[`players/${pid}/score`] = 0;
      updates[`players/${pid}/combo`] = 0;
      updates[`players/${pid}/misses`] = 0;
      updates[`players/${pid}/isAlive`] = true;
      updates[`players/${pid}/currentAnswer`] = null;
      updates[`players/${pid}/answerTimeMs`] = null;
    });
    setMyResults({});
    try {
      await update(ref(db, `rooms/${roomId}`), updates);
      await postMessage(roomId, '対戦が開始されました', 'system', 'システム', 'system');
    } catch (e) {
      console.warn(e);
      setError('対戦を開始できませんでした。');
    }
  };

  const backToLobby = async () => {
    if (!db || !room || !roomId) return;
    const updates: Record<string, unknown> = {
      status: 'waiting',
      questionIds: [],
      currentQuestionIndex: 0,
      questionStartedAt: null,
    };
    Object.keys(room.players).forEach((pid) => {
      updates[`players/${pid}/score`] = 0;
      updates[`players/${pid}/combo`] = 0;
      updates[`players/${pid}/misses`] = 0;
      updates[`players/${pid}/isAlive`] = true;
      updates[`players/${pid}/currentAnswer`] = null;
      updates[`players/${pid}/answerTimeMs`] = null;
    });
    setMyResults({});
    try {
      await update(ref(db, `rooms/${roomId}`), updates);
    } catch (e) {
      console.warn(e);
    }
  };

  const answerCurrent = async (value: string) => {
    if (!db || !room || !roomId || reveal) return;
    if (!myPlayer?.isAlive) return;
    setMyAnswer(value);
    const elapsed = startedAtMs ? Math.max(0, Date.now() + serverOffsetMs - startedAtMs) : 0;
    try {
      await update(ref(db, `rooms/${roomId}`), {
        [`players/${uid}/currentAnswer`]: value,
        [`players/${uid}/answerTimeMs`]: elapsed,
      });
    } catch (e) {
      console.warn(e);
    }
  };

  const sendChat = (text: string, type: ChatMsg['type']) => {
    const t = text.trim();
    if (!t || !roomId) return;
    void postMessage(roomId, t, type);
    setChatInput('');
  };

  if (!db) {
    return (
      <div className="card p-5">
        <p className="font-bold">オンライン対戦は現在利用できません（CPU練習モードをご利用ください）。</p>
        <button onClick={onBack} className="btn-ghost mt-3 px-4 py-2 text-sm font-bold text-ink">
          ホームへ戻る
        </button>
      </div>
    );
  }

  const playerEntries = room ? Object.entries(room.players).map(([id, p]) => ({ id, ...p })) : [];
  const scoreboard = [...playerEntries].sort((a, b) => b.score - a.score);

  const renderChat = () => (
    <div className="card flex flex-col p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-black">
        <MessageSquare size={16} strokeWidth={2} className="text-primary" />
        ロビーチャット
      </h3>
      <div className="mb-2 flex min-h-[200px] flex-1 flex-col gap-1.5 overflow-y-auto rounded-card border border-cardline bg-paper p-3">
        {messages.length === 0 && <p className="text-sm text-sub">まだメッセージがありません。</p>}
        {messages.map((m) =>
          m.type === 'system' ? (
            <p key={m.id} className="text-center font-mono text-[11px] text-sub">
              {m.text}
            </p>
          ) : (
            <div
              key={m.id}
              className={`max-w-[85%] rounded-card border px-2.5 py-1.5 text-sm ${
                m.senderId === uid ? 'self-end border-primary bg-primary/5' : 'self-start border-cardline bg-white'
              }`}
            >
              <span className="mr-1.5 font-mono text-[11px] font-semibold text-sub">{m.senderName}</span>
              {m.text}
            </div>
          ),
        )}
        <div ref={messagesEndRef} />
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {QUICK_PHRASES.map((p) => (
          <button key={p} onClick={() => sendChat(p, 'stamp')} className="btn-ghost px-2.5 py-1 text-xs font-bold text-ink">
            {p}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value.slice(0, 100))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') sendChat(chatInput, 'text');
          }}
          placeholder="メッセージを入力（最大100文字）"
          className="w-full min-w-0 rounded-card border border-cardline bg-white px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <button
          onClick={() => sendChat(chatInput, 'text')}
          className="btn-solid inline-flex shrink-0 items-center gap-1 bg-primary px-3 py-2 text-sm font-bold text-white hover:bg-primaryhover"
        >
          <Send size={14} strokeWidth={2} />
          送信
        </button>
      </div>
    </div>
  );

  /* ---------------- リザルト ---------------- */
  if (room && room.status === 'finished') {
    return (
      <div>
        <div className="card slide-in p-6">
          <p className="text-center font-mono text-xs font-semibold text-primary">BATTLE RESULT</p>
          <h2 className="mt-2 flex items-center justify-center gap-2 text-center text-3xl font-black">
            <Trophy size={28} strokeWidth={1.8} className="text-primary" />
            最終結果
          </h2>
          <div className="mx-auto mt-5 flex max-w-lg flex-col gap-2">
            {scoreboard.map((p, i) => (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-card border px-4 py-2.5 ${
                  i === 0 ? 'border-primary bg-primary/5' : 'border-cardline bg-paper'
                }`}
              >
                <span className="flex items-center gap-2 font-bold">
                  <span className="font-mono text-sm text-sub">{i + 1}位</span>
                  {p.name}
                  {p.id === uid && <span className="font-mono text-[11px] text-primary">あなた</span>}
                  {i === 0 && <Crown size={15} strokeWidth={2} className="text-primary" />}
                  {!p.isAlive && room.settings.rule === 'survival' && (
                    <span className="font-mono text-[11px] text-accent">脱落</span>
                  )}
                </span>
                <span className="font-mono text-xl font-bold">{p.score} pt</span>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button
              onClick={() => void backToLobby()}
              className="btn-solid inline-flex items-center gap-1.5 bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primaryhover"
            >
              <Play size={15} strokeWidth={2} />
              ロビーに戻る（再戦）
            </button>
            <button onClick={() => void leaveRoom()} className="btn-ghost px-5 py-2 text-sm font-bold text-ink">
              ルームを退出
            </button>
            <button
              onClick={onBack}
              className="btn-ghost inline-flex items-center gap-1.5 px-5 py-2 text-sm font-bold text-ink"
            >
              <Home size={15} strokeWidth={2} />
              ホームへ
            </button>
          </div>
        </div>

        <h3 className="mb-2 mt-6 text-base font-black">対戦の振り返り（全選択肢解説）</h3>
        <div className="flex flex-col gap-4">
          {room.questionIds.map((qid, i) => {
            const q = questionById.get(qid);
            if (!q) return null;
            const mine = myResults[qid];
            return (
              <div key={qid} className="card p-4">
                <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-xs text-sub">
                  <span className="font-bold text-ink">Q{i + 1}</span>
                  {mine ? (
                    <span className={mine.correct ? 'font-bold text-correct' : 'font-bold text-wrong'}>
                      あなた {mine.correct ? `正解 +${mine.points}` : '不正解 +0'}
                    </span>
                  ) : (
                    <span>未解答</span>
                  )}
                </div>
                <p className="font-bold leading-relaxed">{q.questionText}</p>
                <QuestionChart chart={q.chart} />
                {q.type === 'multiple_choice' ? (
                  <OptionExplanations question={q} displayOptions={q.options} selectedOptionId={mine?.playerOptionId ?? null} />
                ) : (
                  <div className="card mt-3 p-3">
                    <p className="text-sm font-bold">
                      正しい順序:{' '}
                      {(q.correctOrder ?? [])
                        .map((id, j) => `${j + 1}. ${q.options.find((o) => o.id === id)?.text ?? id}`)
                        .join(' / ')}
                    </p>
                    {q.explanation && <p className="mt-1 text-sm leading-relaxed text-sub">{q.explanation}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---------------- 対戦中 ---------------- */
  if (room && room.status === 'playing' && currentQ) {
    const isOrdering = currentQ.type === 'ordering';
    const myResult = myResults[currentQ.id];
    return (
      <div>
        <div className="card mb-4 p-4">
          <div className="mb-2 flex items-center justify-between font-mono text-xs text-sub">
            <span className="inline-flex items-center gap-1 font-bold text-ink">
              <Swords size={14} strokeWidth={2} />
              ROOM {room.roomId} ・ Q {room.currentQuestionIndex + 1} / {room.questionIds.length}
            </span>
            <span>{rangeLabelOf(room.settings.unitId)} ・ {RULE_LABELS[room.settings.rule]}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {scoreboard.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`truncate font-bold ${p.id === uid ? 'text-primary' : ''}`}>
                    {p.name}
                    {p.id === uid ? '（あなた）' : ''}
                  </span>
                  {p.combo >= 2 && <span className="font-mono text-[11px] font-bold text-primary">{p.combo}連続正解</span>}
                  {!p.isAlive && <span className="font-mono text-[11px] font-bold text-accent">脱落</span>}
                </span>
                <span className="flex items-center gap-2">
                  {p.currentAnswer !== null ? (
                    <span className="inline-flex items-center gap-1 rounded bg-correct px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                      <Check size={11} strokeWidth={2.5} />
                      解答完了
                    </span>
                  ) : (
                    <span className="rounded border border-cardline bg-paper px-1.5 py-0.5 font-mono text-[11px] text-sub">
                      解答中
                    </span>
                  )}
                  <span className="font-mono text-base font-bold">{p.score} pt</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Timer size={18} strokeWidth={2} className={timeLeft <= 5 ? 'text-accent' : 'text-primary'} />
            <div className="h-2.5 flex-1 rounded border border-cardline bg-paper">
              <div
                className={`h-full rounded-sm ${timeLeft <= 5 ? 'bg-accent' : 'bg-primary'}`}
                style={{ width: `${timeLeft === Infinity ? 100 : (timeLeft / (timeLimitSec || 15)) * 100}%` }}
              />
            </div>
            <span className="w-14 text-right font-mono text-lg font-bold">{timeLeft === Infinity ? '∞' : `${timeLeft.toFixed(1)}s`}</span>
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-2">
            <span className="inline-flex items-center gap-1 rounded border border-cardline bg-paper px-2 py-0.5 font-mono text-[11px] font-semibold text-sub">
              <ListOrdered size={12} strokeWidth={2} />
              {isOrdering ? '並び替え問題' : '4択問題'}
            </span>
            {isOrdering && <span className="ml-2 text-xs text-sub">正しいと思う順にタップして「解答を確定」してください</span>}
            {myPlayer && !myPlayer.isAlive && (
              <span className="ml-2 text-xs font-bold text-accent">
                {room.settings.rule === 'survival' ? '脱落したため観戦中です' : '観戦中です'}
              </span>
            )}
          </div>
          <p className="text-[17px] font-bold leading-relaxed">{currentQ.questionText}</p>
          <QuestionChart chart={currentQ.chart} />

          {!isOrdering ? (
            <div className="mt-4 flex flex-col gap-2">
              {displayOptions.map((opt, i) => {
                const isMine = myAnswer === opt.id;
                const isCorrect = opt.id === currentQ.correctOptionId;
                return (
                  <button
                    key={opt.id}
                    disabled={reveal || !myPlayer?.isAlive}
                    onClick={() => void answerCurrent(opt.id)}
                    className={`flex items-start gap-3 rounded-card border p-3 text-left ${
                      reveal && isCorrect
                        ? 'border-correct bg-correct/10'
                        : isMine
                          ? 'border-primary bg-primary/5'
                          : 'border-cardline bg-white hover:border-primary'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-sm font-bold ${
                        isMine ? 'border-primary bg-primary text-white' : 'border-cardline bg-paper text-sub'
                      }`}
                    >
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1 pt-0.5 font-medium leading-relaxed">{opt.text}</span>
                    {reveal && isCorrect && (
                      <span className="shrink-0 rounded bg-correct px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                        正解
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              {displayOptions.map((opt) => {
                const pickIdx = picks.indexOf(opt.id);
                const picked = pickIdx !== -1;
                return (
                  <button
                    key={opt.id}
                    disabled={reveal || !myPlayer?.isAlive}
                    onClick={() =>
                      setPicks((prev) =>
                        prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id],
                      )
                    }
                    className={`flex items-center gap-3 rounded-card border p-3 text-left ${
                      picked ? 'border-primary bg-primary/5' : 'border-cardline bg-white hover:border-primary'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded border font-mono text-base font-bold ${
                        picked ? 'border-primary bg-primary text-white' : 'border-cardline bg-paper text-sub'
                      }`}
                    >
                      {picked ? pickIdx + 1 : '–'}
                    </span>
                    <span className="font-medium leading-relaxed">{opt.text}</span>
                  </button>
                );
              })}
              {!reveal && myPlayer?.isAlive && (
                <button
                  onClick={() => void answerCurrent(JSON.stringify(picks))}
                  disabled={picks.length !== currentQ.options.length}
                  className="btn-solid mt-1 bg-primary py-2.5 font-bold text-white hover:bg-primaryhover disabled:cursor-not-allowed disabled:opacity-40"
                >
                  解答を確定
                </button>
              )}
            </div>
          )}

          {reveal && (
            <div className="slide-in mt-4">
              <p
                className={`rounded-card border p-3 text-sm font-bold ${
                  myResult?.correct ? 'border-correct bg-correct/10 text-correct' : 'border-wrong bg-wrong/10 text-wrong'
                }`}
              >
                {myPlayer?.isAlive
                  ? myResult?.correct
                    ? `正解です（+${myResult.points}pt）`
                    : '不正解です'
                  : '正解はこちらです'}
                
              </p>
              {!isOrdering ? (
                <OptionExplanations question={currentQ} displayOptions={displayOptions} selectedOptionId={myAnswer} />
              ) : (
                <div className="card mt-3 p-3">
                  <p className="text-sm font-bold">
                    正しい順序:{' '}
                    {(currentQ.correctOrder ?? [])
                      .map((id, j) => `${j + 1}. ${currentQ.options.find((o) => o.id === id)?.text ?? id}`)
                      .join(' / ')}
                  </p>
                  {currentQ.explanation && <p className="mt-1 text-sm leading-relaxed text-sub">{currentQ.explanation}</p>}
                </div>
              )}
              {isHost ? (
                <button
                  onClick={() => void advanceQuestion()}
                  className="btn-solid mt-4 w-full bg-primary py-3 font-bold text-white hover:bg-primaryhover"
                >
                  次へ
                </button>
              ) : (
                <p className="mt-4 text-center text-sm font-bold text-sub">ホストが「次へ」を押すのを待っています</p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ---------------- ルーム内（待機中） ---------------- */
  if (room && room.status === 'waiting') {
    return (
      <div>
        <button
          onClick={onBack}
          className="btn-ghost mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
        >
          <ArrowLeft size={16} strokeWidth={2} />
          ホームへ戻る
        </button>
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="card p-5 lg:col-span-3">
            <h2 className="flex items-center gap-2 text-xl font-black">
              <Swords size={21} strokeWidth={2} className="text-primary" />
              オンライン対戦ルーム
            </h2>
            <div className="mt-3 rounded-card border border-primary bg-primary/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-sm">
                  ROOM ID: <span className="text-2xl font-bold tracking-[0.3em] text-primary">{room.roomId}</span>
                  <span className="ml-2 rounded border border-cardline bg-white px-1.5 py-0.5 text-[11px] font-semibold text-sub">
                    {room.isPublic ? '公開ルーム' : 'プライベート'}
                  </span>
                </p>
                <button onClick={() => void leaveRoom()} className="text-sm font-bold text-accent underline">
                  ルームを退出
                </button>
              </div>
              <p className="mt-2 font-mono text-xs text-sub">
                設定: {rangeLabelOf(room.settings.unitId)} ・ {room.settings.questionCount}問 ・{' '}
                {RULE_LABELS[room.settings.rule]} ・ 1問{room.settings.timeLimitSec === 0 ? '無制限' : `${room.settings.timeLimitSec ?? 15}秒`}
              </p>
              <h3 className="mb-2 mt-3 flex items-center gap-1.5 text-sm font-bold">
                <Users size={15} strokeWidth={2} />
                参加者（{playerEntries.length}人）
              </h3>
              <ul className="flex flex-col gap-1.5">
                {playerEntries.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded border border-cardline bg-white px-3 py-2 text-sm font-bold"
                  >
                    <span>
                      {p.name}
                      {p.id === uid && <span className="ml-1.5 font-mono text-[11px] text-primary">あなた</span>}
                    </span>
                    {p.id === room.hostId && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-sub">
                        <Crown size={13} strokeWidth={2} />
                        ホスト
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            {isHost ? (
              <button
                onClick={() => void startGame()}
                className="btn-solid mt-4 inline-flex w-full items-center justify-center gap-2 bg-primary py-3 font-bold text-white hover:bg-primaryhover"
              >
                <Play size={18} strokeWidth={2} />
                対戦開始
              </button>
            ) : (
              <p className="mt-4 rounded-card border border-cardline bg-paper p-3 text-center text-sm font-bold text-sub">
                ホストが対戦を開始するのを待っています
              </p>
            )}
          </div>
          <div className="lg:col-span-2">{renderChat()}</div>
        </div>
      </div>
    );
  }

  /* ---------------- ロビー（ルーム未参加） ---------------- */
  return (
    <div>
      <button
        onClick={onBack}
        className="btn-ghost mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
      >
        <ArrowLeft size={16} strokeWidth={2} />
        ホームへ戻る
      </button>

      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-xl font-black">
          <Wifi size={21} strokeWidth={2} className="text-primary" />
          オンライン対戦ロビー
        </h2>
        <p className="mt-1 font-mono text-xs text-sub">
          接続中: ID {uid.slice(0, 10)}… ・ Realtime Database リアルタイム同期
        </p>

        {error && (
          <p className="mt-3 rounded-card border border-wrong bg-wrong/10 p-3 text-sm font-bold text-wrong">{error}</p>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-sub">出題範囲</span>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="w-full rounded-card border border-cardline bg-white px-2 py-2 text-sm font-bold outline-none focus:border-primary"
            >
              <option value="all">全範囲（全単元ミックス）</option>
              {units.map((u) => (
                <option key={u.unitId} value={u.unitId}>
                  {u.unitTitle}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-sub">問題数</span>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full rounded-card border border-cardline bg-white px-2 py-2 font-mono text-sm font-bold outline-none focus:border-primary"
            >
              <option value={5}>5問</option>
              <option value={10}>10問</option>
              <option value={15}>15問</option>
              <option value={20}>20問</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-sub">ルール</span>
            <select
              value={rule}
              onChange={(e) => setRule(e.target.value as OnlineRule)}
              className="w-full rounded-card border border-cardline bg-white px-2 py-2 text-sm font-bold outline-none focus:border-primary"
            >
              <option value="normal">通常</option>
              <option value="double_last">最終問題2倍</option>
              <option value="survival">サバイバル（2ミス脱落）</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-sub">制限時間（1問）</span>
            <select
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
              className="w-full rounded-card border border-cardline bg-white px-2 py-2 font-mono text-sm font-bold outline-none focus:border-primary"
            >
              <option value={5}>5秒</option>
              <option value={10}>10秒</option>
              <option value={15}>15秒</option>
              <option value={20}>20秒</option>
              <option value={30}>30秒</option>
              <option value={60}>60秒</option>
              <option value={0}>無制限</option>
            </select>
          </label>
          <label className="flex cursor-pointer items-end gap-2 pb-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={speedBonus}
              onChange={(e) => setSpeedBonus(e.target.checked)}
              className="h-4 w-4 accent-[#1B4332]"
            />
            早押しボーナスあり
          </label>
          <label className="flex cursor-pointer items-end gap-2 pb-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={includeOrdering}
              onChange={(e) => setIncludeOrdering(e.target.checked)}
              className="h-4 w-4 accent-[#1B4332]"
            />
            並び替え問題を含める
          </label>
          <label className="flex cursor-pointer items-end gap-2 pb-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={makePublic}
              onChange={(e) => setMakePublic(e.target.checked)}
              className="h-4 w-4 accent-[#1B4332]"
            />
            公開ルームにする（コードなしで参加可能）
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-cardline bg-paper p-4">
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
              {makePublic ? (
                <Globe size={15} strokeWidth={2} className="text-primary" />
              ) : (
                <Lock size={15} strokeWidth={2} className="text-primary" />
              )}
              ルームを作成
            </h3>
            <button
              onClick={() => void createRoom()}
              disabled={busy}
              className="btn-solid w-full bg-primary py-2.5 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
            >
              {busy ? '処理中...' : 'ルームを作成する'}
            </button>
          </div>
          <div className="rounded-card border border-cardline bg-paper p-4">
            <h3 className="mb-2 text-sm font-bold">ルームIDで参加</h3>
            <div className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                placeholder="4桁コード"
                className="w-full min-w-0 rounded-card border border-cardline bg-white px-3 py-2 font-mono text-sm font-bold uppercase outline-none focus:border-primary"
              />
              <button
                onClick={() => void joinRoomByCode(joinCode)}
                disabled={busy || joinCode.trim().length !== 4}
                className="btn-solid shrink-0 bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
              >
                参加
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="card mt-4 p-5">
        <h3 className="mb-1 flex items-center gap-1.5 text-base font-black">
          <Globe size={17} strokeWidth={2} className="text-primary" />
          公開ルーム一覧
        </h3>
        <p className="mb-3 text-xs text-sub">コード入力なしで、そのまま参加できます。</p>
        {pubRooms.length === 0 && (
          <p className="rounded-card border border-cardline bg-paper px-3 py-2.5 text-sm text-sub">
            現在公開中のルームはありません。公開ルームを作成すると、ここに表示されます。
          </p>
        )}
        <div className="flex flex-col gap-2">
          {pubRooms.map((r) => (
            <div
              key={r.code}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-cardline bg-paper px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold">{r.hostName} のルーム</p>
                <p className="font-mono text-xs text-sub">
                  {r.rangeLabel} ・ {r.count}問 ・ {RULE_LABELS[r.rule]} ・ {r.members}人参加中
                </p>
              </div>
              <button
                onClick={() => void joinRoomByCode(r.code)}
                disabled={busy}
                className="btn-solid shrink-0 bg-primary px-4 py-1.5 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
              >
                参加する
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
