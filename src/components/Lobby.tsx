import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Crown,
  Home,
  MessageSquare,
  Play,
  Send,
  Swords,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import type { BattleQuestionResult, Question, Unit } from '../types';
import { makeRoomCode, shuffle } from '../lib/store';
import OptionExplanations from './OptionExplanations';

interface Props {
  units: Unit[];
  playerName: string;
  onBack: () => void;
}

type Rule = 'normal' | 'final_double' | 'two_miss';
type Phase = 'lobby' | 'battle' | 'result';

interface ChatMsg {
  from: string;
  text: string;
  mine: boolean;
}

const BOTS = [
  { name: 'CPU サクラ', skill: 0.68 },
  { name: 'CPU タロウ', skill: 0.55 },
  { name: 'CPU ハナ', skill: 0.48 },
];
const QUICK_PHRASES = [
  'よろしくお願いします',
  'もう1戦やりましょう',
  '今の問題難しかった',
  'ナイス解答',
];
const BOT_REPLIES = [
  'よろしくお願いします',
  '今の問題難しかった',
  'ナイス解答',
  '次は負けません',
  'いい勝負ですね',
];
const QUESTION_SECONDS = 15;

export default function Lobby({ units, playerName, onBack }: Props) {
  const me = playerName.trim() || 'ゲスト';
  const [phase, setPhase] = useState<Phase>('lobby');

  // ロビー設定
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [unitId, setUnitId] = useState(units[0]?.unitId ?? '');
  const [count, setCount] = useState<5 | 10>(5);
  const [rule, setRule] = useState<Rule>('normal');
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');

  // 対戦状態
  const [bQuestions, setBQuestions] = useState<Question[]>([]);
  const [bIdx, setBIdx] = useState(0);
  const [qPhase, setQPhase] = useState<'answering' | 'reveal'>('answering');
  const [timeLeft, setTimeLeft] = useState(QUESTION_SECONDS);
  const [playerSel, setPlayerSel] = useState<string | null>(null);
  const [botSel, setBotSel] = useState<string | null>(null);
  const [pScore, setPScore] = useState(0);
  const [bScore, setBScore] = useState(0);
  const [pMiss, setPMiss] = useState(0);
  const [bMiss, setBMiss] = useState(0);
  const [eliminated, setEliminated] = useState<'player' | 'bot' | null>(null);
  const [results, setResults] = useState<BattleQuestionResult[]>([]);

  const timeLeftRef = useRef(QUESTION_SECONDS);
  const playerSelRef = useRef<string | null>(null);
  const botSelRef = useRef<string | null>(null);
  const playerTimeRef = useRef(0);
  const botTimeRef = useRef(0);
  const resolvedIdxRef = useRef(-1);
  const timeoutsRef = useRef<number[]>([]);

  const bot = BOTS[0];
  const inRoom = roomCode !== null;

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
  };
  useEffect(() => {
    const stash = timeoutsRef.current;
    return () => stash.forEach((id) => window.clearTimeout(id));
  }, []);

  const pushChat = (msg: ChatMsg) => setChat((prev) => [...prev.slice(-49), msg]);

  const botSay = (text?: string) => {
    pushChat({
      from: bot.name,
      text: text ?? BOT_REPLIES[Math.floor(Math.random() * BOT_REPLIES.length)],
      mine: false,
    });
  };

  const sendChat = (text: string) => {
    const t = text.trim();
    if (!t) return;
    pushChat({ from: me, text: t, mine: true });
    setChatInput('');
    if (Math.random() < 0.55) {
      later(() => botSay(), 900 + Math.random() * 900);
    }
  };

  const createRoom = () => {
    const code = makeRoomCode();
    setRoomCode(code);
    setChat([]);
    later(() => botSay('よろしくお願いします'), 600);
  };

  const joinRoom = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 4) return;
    setRoomCode(code);
    setChat([]);
    later(() => botSay('よろしくお願いします'), 600);
  };

  const buildPool = (): Question[] => {
    const mc = (u: Unit) => u.questions.filter((q) => q.type === 'multiple_choice');
    const main = units.find((u) => u.unitId === unitId);
    let pool = main ? shuffle(mc(main)) : [];
    if (pool.length < count) {
      const others = shuffle(units.filter((u) => u.unitId !== unitId).flatMap(mc));
      pool = [...pool, ...others];
    }
    return pool.slice(0, count);
  };

  const startBattle = () => {
    if (!inRoom) {
      setRoomCode(makeRoomCode());
    }
    const pool = buildPool();
    if (pool.length === 0) return;
    setBQuestions(pool);
    setBIdx(0);
    setPScore(0);
    setBScore(0);
    setPMiss(0);
    setBMiss(0);
    setEliminated(null);
    setResults([]);
    resolvedIdxRef.current = -1;
    resetQuestionState();
    setPhase('battle');
  };

  const resetQuestionState = () => {
    timeLeftRef.current = QUESTION_SECONDS;
    setTimeLeft(QUESTION_SECONDS);
    playerSelRef.current = null;
    botSelRef.current = null;
    setPlayerSel(null);
    setBotSel(null);
    setQPhase('answering');
  };

  const currentQ = bQuestions[bIdx];

  const resolveQuestion = (timedOut: boolean) => {
    if (resolvedIdxRef.current === bIdx || !currentQ) return;
    resolvedIdxRef.current = bIdx;
    const mult = rule === 'final_double' && bIdx === bQuestions.length - 1 ? 2 : 1;
    const pCorrect = playerSelRef.current !== null && playerSelRef.current === currentQ.correctOptionId;
    const bCorrect = botSelRef.current !== null && botSelRef.current === currentQ.correctOptionId;
    const pPts = pCorrect ? (100 + Math.ceil(playerTimeRef.current) * 10) * mult : 0;
    const bPts = bCorrect ? (100 + Math.ceil(botTimeRef.current) * 10) * mult : 0;
    setPScore((s) => s + pPts);
    setBScore((s) => s + bPts);
    const newPMiss = pMiss + (pCorrect ? 0 : 1);
    const newBMiss = bMiss + (bCorrect ? 0 : 1);
    setPMiss(newPMiss);
    setBMiss(newBMiss);
    setResults((prev) => [
      ...prev,
      {
        question: currentQ,
        playerOptionId: playerSelRef.current,
        playerCorrect: pCorrect,
        playerPoints: pPts,
        botOptionId: botSelRef.current,
        botCorrect: bCorrect,
        botPoints: bPts,
        timedOut,
      },
    ]);
    setQPhase('reveal');

    let elim: 'player' | 'bot' | null = null;
    if (rule === 'two_miss') {
      if (newPMiss >= 2) elim = 'player';
      else if (newBMiss >= 2) elim = 'bot';
    }
    if (elim) setEliminated(elim);

    later(() => {
      if (elim || bIdx + 1 >= bQuestions.length) {
        setPhase('result');
      } else {
        resolvedIdxRef.current = -1;
        setBIdx(bIdx + 1);
        resetQuestionState();
      }
    }, 2400);
  };

  const maybeResolve = () => {
    if (playerSelRef.current && botSelRef.current) resolveQuestion(false);
  };

  // カウントダウン
  useEffect(() => {
    if (phase !== 'battle' || qPhase !== 'answering') return;
    const iv = window.setInterval(() => {
      const t = timeLeftRef.current - 0.1;
      if (t <= 0) {
        timeLeftRef.current = 0;
        setTimeLeft(0);
        window.clearInterval(iv);
        resolveQuestion(true);
      } else {
        timeLeftRef.current = t;
        setTimeLeft(t);
      }
    }, 100);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, qPhase, bIdx]);

  // ボットの解答スケジュール
  useEffect(() => {
    if (phase !== 'battle' || qPhase !== 'answering' || !currentQ) return;
    const delay = 2500 + Math.random() * 7500;
    const id = window.setTimeout(() => {
      if (resolvedIdxRef.current === bIdx) return;
      const correct = Math.random() < bot.skill;
      const wrongOnes = currentQ.options.filter((o) => o.id !== currentQ.correctOptionId);
      const pick = correct
        ? currentQ.correctOptionId!
        : wrongOnes[Math.floor(Math.random() * wrongOnes.length)].id;
      botSelRef.current = pick;
      botTimeRef.current = timeLeftRef.current;
      setBotSel(pick);
      maybeResolve();
    }, delay);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, qPhase, bIdx]);

  const choose = (optionId: string) => {
    if (phase !== 'battle' || qPhase !== 'answering' || playerSelRef.current) return;
    playerSelRef.current = optionId;
    playerTimeRef.current = timeLeftRef.current;
    setPlayerSel(optionId);
    maybeResolve();
  };

  /* ---------------- リザルト ---------------- */
  if (phase === 'result') {
    const win = eliminated === 'bot' || (eliminated === null && pScore > bScore);
    const lose = eliminated === 'player' || (eliminated === null && pScore < bScore);
    return (
      <div>
        <div className="card slide-in p-6 text-center">
          <p className="font-mono text-xs font-semibold text-primary">BATTLE RESULT</p>
          <div className="mt-2 flex items-center justify-center gap-2">
            {win ? (
              <Trophy size={30} strokeWidth={1.8} className="text-primary" />
            ) : (
              <Swords size={30} strokeWidth={1.8} className="text-sub" />
            )}
            <h2 className="text-3xl font-black">{win ? '勝利' : lose ? '敗北' : '引き分け'}</h2>
          </div>
          {eliminated && (
            <p className="mt-1 text-sm font-bold text-accent">
              {eliminated === 'player' ? '2ミス脱落ルールにより対戦終了' : '相手が2ミスで脱落しました'}
            </p>
          )}
          <div className="mx-auto mt-5 grid max-w-md grid-cols-2 gap-3">
            <div className="rounded-card border border-primary bg-primary/5 p-3">
              <p className="text-sm font-bold">{me}</p>
              <p className="font-mono text-3xl font-bold text-primary">{pScore}</p>
              <p className="font-mono text-xs text-sub">pt</p>
            </div>
            <div className="rounded-card border border-cardline bg-paper p-3">
              <p className="text-sm font-bold">{bot.name}</p>
              <p className="font-mono text-3xl font-bold">{bScore}</p>
              <p className="font-mono text-xs text-sub">pt</p>
            </div>
          </div>
          <div className="mt-6 flex justify-center gap-2">
            <button
              onClick={() => setPhase('lobby')}
              className="btn-solid inline-flex items-center gap-1.5 bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primaryhover"
            >
              <Play size={15} strokeWidth={2} />
              もう1戦（ロビーへ）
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
          {results.map((r, i) => (
            <div key={r.question.id} className="card p-4">
              <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-xs text-sub">
                <span className="font-bold text-ink">Q{i + 1}</span>
                <span className={r.playerCorrect ? 'font-bold text-correct' : 'font-bold text-wrong'}>
                  あなた {r.playerCorrect ? `正解 +${r.playerPoints}` : '不正解 +0'}
                  {r.timedOut && r.playerOptionId === null ? '（時間切れ）' : ''}
                </span>
                <span className={r.botCorrect ? 'font-bold text-correct' : 'font-bold text-wrong'}>
                  {bot.name} {r.botCorrect ? `正解 +${r.botPoints}` : '不正解 +0'}
                </span>
              </div>
              <p className="font-bold leading-relaxed">{r.question.questionText}</p>
              <OptionExplanations
                question={r.question}
                displayOptions={r.question.options}
                selectedOptionId={r.playerOptionId}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ---------------- 対戦画面 ---------------- */
  if (phase === 'battle' && currentQ) {
    const maxScore = Math.max(pScore, bScore, 1);
    const isFinal = bIdx === bQuestions.length - 1;
    return (
      <div>
        {/* スコア比較バー */}
        <div className="card mb-4 p-4">
          <div className="mb-2 flex items-center justify-between font-mono text-sm">
            <span className="font-bold">
              {me} <span className="text-xl font-bold text-primary">{pScore}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-sub">
              <Swords size={14} strokeWidth={2} />
              Q {bIdx + 1} / {bQuestions.length}
              {isFinal && rule === 'final_double' ? ' ・ 最終問題2倍' : ''}
            </span>
            <span className="font-bold">
              <span className="text-xl font-bold">{bScore}</span> {bot.name}
            </span>
          </div>
          <div className="flex h-3 overflow-hidden rounded border border-cardline">
            <div className="bg-primary transition-all duration-500" style={{ width: `${(pScore / (pScore + bScore || 1)) * 100}%` }} />
            <div className="bg-accent transition-all duration-500" style={{ width: `${(bScore / (pScore + bScore || 1)) * 100}%` }} />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] text-sub">
            <span>ミス {pMiss}{rule === 'two_miss' ? ' / 2で脱落' : ''}</span>
            <span style={{ width: `${(bScore / maxScore) * 0}%` }} />
            <span>ミス {bMiss}{rule === 'two_miss' ? ' / 2で脱落' : ''}</span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Timer size={18} strokeWidth={2} className={timeLeft <= 5 ? 'text-accent' : 'text-primary'} />
            <div className="h-2.5 flex-1 rounded border border-cardline bg-paper">
              <div
                className={`h-full rounded-sm ${timeLeft <= 5 ? 'bg-accent' : 'bg-primary'}`}
                style={{ width: `${(timeLeft / QUESTION_SECONDS) * 100}%` }}
              />
            </div>
            <span className="w-14 text-right font-mono text-lg font-bold">
              {timeLeft.toFixed(1)}s
            </span>
          </div>
        </div>

        <div className="card p-5">
          <p className="text-[17px] font-bold leading-relaxed">{currentQ.questionText}</p>
          <div className="mt-4 flex flex-col gap-2">
            {currentQ.options.map((opt, i) => {
              const isMine = playerSel === opt.id;
              const isBot = botSel === opt.id;
              const isCorrect = opt.id === currentQ.correctOptionId;
              const reveal = qPhase === 'reveal';
              return (
                <button
                  key={opt.id}
                  disabled={qPhase !== 'answering' || playerSel !== null}
                  onClick={() => choose(opt.id)}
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
                  {isBot && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-cardline bg-paper px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sub">
                      <Bot size={12} strokeWidth={2} />
                      相手の選択
                    </span>
                  )}
                  {reveal && isCorrect && (
                    <span className="shrink-0 rounded bg-correct px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                      正解
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between font-mono text-xs text-sub">
            <span>{playerSel ? 'あなたの解答: 確定済み' : '選択肢をタップして解答'}</span>
            <span>{botSel ? `${bot.name}: 解答済み` : `${bot.name}: 考え中...`}</span>
          </div>
          {qPhase === 'reveal' && (
            <p className="slide-in mt-3 rounded-card border border-cardline bg-paper p-3 text-sm font-bold">
              {playerSel === currentQ.correctOptionId
                ? '正解です。次の問題へ進みます。'
                : '不正解です。次の問題へ進みます。'}
              {' '}振り返りはリザルト画面で全選択肢の解説を確認できます。
            </p>
          )}
        </div>
      </div>
    );
  }

  /* ---------------- ロビー ---------------- */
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
        <div className="flex flex-col gap-4 lg:col-span-3">
          <div className="card p-5">
            <h2 className="flex items-center gap-2 text-xl font-black">
              <Swords size={21} strokeWidth={2} className="text-primary" />
              オンライン対戦ロビー
            </h2>
            <p className="mt-1 text-sm text-sub">
              Step 1ではルーム機能とCPU（ボット）との擬似オンライン対戦で動作します。APIキーなしでそのまま遊べます。
            </p>

            {!inRoom ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-card border border-cardline bg-paper p-4">
                  <h3 className="mb-2 text-sm font-bold">ルームを作成</h3>
                  <button
                    onClick={createRoom}
                    className="btn-solid w-full bg-primary py-2.5 text-sm font-bold text-white hover:bg-primaryhover"
                  >
                    ルームIDを発行する
                  </button>
                </div>
                <div className="rounded-card border border-cardline bg-paper p-4">
                  <h3 className="mb-2 text-sm font-bold">ルームに参加</h3>
                  <div className="flex gap-2">
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                      placeholder="4桁コード"
                      className="w-full min-w-0 rounded-card border border-cardline bg-white px-3 py-2 font-mono text-sm font-bold uppercase outline-none focus:border-primary"
                    />
                    <button
                      onClick={joinRoom}
                      disabled={joinCode.trim().length !== 4}
                      className="btn-solid shrink-0 bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
                    >
                      参加
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-card border border-primary bg-primary/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-sm">
                    ROOM ID: <span className="text-2xl font-bold tracking-[0.3em] text-primary">{roomCode}</span>
                  </p>
                  <button
                    onClick={() => setRoomCode(null)}
                    className="text-sm font-bold text-accent underline"
                  >
                    ルームを退出
                  </button>
                </div>
                <h3 className="mb-2 mt-3 flex items-center gap-1.5 text-sm font-bold">
                  <Users size={15} strokeWidth={2} />
                  参加者
                </h3>
                <ul className="flex flex-col gap-1.5">
                  <li className="flex items-center justify-between rounded border border-cardline bg-white px-3 py-2 text-sm font-bold">
                    <span>{me}（あなた）</span>
                    <Crown size={15} strokeWidth={2} className="text-primary" />
                  </li>
                  {BOTS.map((b) => (
                    <li
                      key={b.name}
                      className="flex items-center justify-between rounded border border-cardline bg-white px-3 py-2 text-sm"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Bot size={15} strokeWidth={2} className="text-sub" />
                        {b.name}
                      </span>
                      <span className="font-mono text-xs text-sub">CPU ・ 正答率目安 {Math.round(b.skill * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-sub">出題単元</span>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full rounded-card border border-cardline bg-white px-2 py-2 text-sm font-bold outline-none focus:border-primary"
                >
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
                  onChange={(e) => setCount(Number(e.target.value) as 5 | 10)}
                  className="w-full rounded-card border border-cardline bg-white px-2 py-2 font-mono text-sm font-bold outline-none focus:border-primary"
                >
                  <option value={5}>5問</option>
                  <option value={10}>10問</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-sub">ルール</span>
                <select
                  value={rule}
                  onChange={(e) => setRule(e.target.value as Rule)}
                  className="w-full rounded-card border border-cardline bg-white px-2 py-2 text-sm font-bold outline-none focus:border-primary"
                >
                  <option value="normal">通常</option>
                  <option value="final_double">最終問題2倍</option>
                  <option value="two_miss">2ミス脱落</option>
                </select>
              </label>
            </div>

            <button
              onClick={startBattle}
              className="btn-solid mt-4 inline-flex w-full items-center justify-center gap-2 bg-primary py-3 font-bold text-white hover:bg-primaryhover"
            >
              <Play size={18} strokeWidth={2} />
              対戦開始（テスト対戦）
            </button>
            <p className="mt-2 text-xs text-sub">
              1問15秒、正解すると残り時間に応じたスピードボーナスが加算されます。対戦相手は {bot.name} です。
            </p>
          </div>
        </div>

        {/* チャット */}
        <div className="card flex flex-col p-4 lg:col-span-2">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-black">
            <MessageSquare size={16} strokeWidth={2} className="text-primary" />
            ロビーチャット
          </h3>
          <div className="mb-2 flex min-h-[220px] flex-1 flex-col gap-1.5 overflow-y-auto rounded-card border border-cardline bg-paper p-3">
            {chat.length === 0 && (
              <p className="text-sm text-sub">まだメッセージがありません。定型文ボタンから挨拶してみましょう。</p>
            )}
            {chat.map((m, i) => (
              <div key={i} className={`max-w-[85%] rounded-card border px-2.5 py-1.5 text-sm ${m.mine ? 'self-end border-primary bg-primary/5' : 'self-start border-cardline bg-white'}`}>
                <span className="mr-1.5 font-mono text-[11px] font-semibold text-sub">{m.from}</span>
                {m.text}
              </div>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_PHRASES.map((p) => (
              <button
                key={p}
                onClick={() => sendChat(p)}
                className="btn-ghost px-2.5 py-1 text-xs font-bold text-ink"
              >
                {p}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendChat(chatInput);
              }}
              placeholder="メッセージを入力"
              className="w-full min-w-0 rounded-card border border-cardline bg-white px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <button
              onClick={() => sendChat(chatInput)}
              className="btn-solid inline-flex shrink-0 items-center gap-1 bg-primary px-3 py-2 text-sm font-bold text-white hover:bg-primaryhover"
            >
              <Send size={14} strokeWidth={2} />
              送信
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
