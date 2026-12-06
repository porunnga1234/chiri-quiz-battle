import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Crown,
  Globe,
  Home,
  ListOrdered,
  Lock,
  MessageSquare,
  Play,
  Send,
  Settings2,
  Swords,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import type { BattleQuestionResult, Question, Unit } from '../types';
import { makeRoomCode, shuffle } from '../lib/store';
import OptionExplanations from './OptionExplanations';
import QuestionChart from './QuestionChart';

interface Props {
  units: Unit[];
  playerName: string;
  onBack: () => void;
}

type Rule = 'normal' | 'final_double' | 'two_miss';
type Phase = 'lobby' | 'battle' | 'result';
type Difficulty = 'weak' | 'normal' | 'strong';

interface ChatMsg {
  from: string;
  text: string;
  mine: boolean;
}

interface PublicRoom {
  code: string;
  host: string;
  rangeLabel: string;
  range: string; // 'all' or unitId
  count: number;
  rule: Rule;
  members: number;
  mine?: boolean;
}

const DIFF_BOTS: Record<Difficulty, { name: string; skill: number; label: string }> = {
  weak: { name: 'CPU ハナ', skill: 0.4, label: 'よわい' },
  normal: { name: 'CPU タロウ', skill: 0.62, label: 'ふつう' },
  strong: { name: 'CPU サクラ', skill: 0.82, label: 'つよい' },
};
const ALL_BOTS = [DIFF_BOTS.strong, DIFF_BOTS.normal, DIFF_BOTS.weak];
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
const RULE_LABELS: Record<Rule, string> = {
  normal: '通常',
  final_double: '最終問題2倍',
  two_miss: '2ミス脱落',
};
const ORDER_SENTINEL = '__ordered__';

export default function CpuLobby({ units, playerName, onBack }: Props) {
  const me = playerName.trim() || 'ゲスト';
  const [phase, setPhase] = useState<Phase>('lobby');

  // ロビー設定（詳細設定）
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomIsPublic, setRoomIsPublic] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [range, setRange] = useState<string>('all'); // 'all' = 全範囲
  const [count, setCount] = useState<number>(5);
  const [timeLimit, setTimeLimit] = useState<number>(15);
  const [rule, setRule] = useState<Rule>('normal');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [speedBonus, setSpeedBonus] = useState(true);
  const [includeOrdering, setIncludeOrdering] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);

  // 対戦状態
  const [bQuestions, setBQuestions] = useState<Question[]>([]);
  const [bIdx, setBIdx] = useState(0);
  const [qPhase, setQPhase] = useState<'answering' | 'reveal'>('answering');
  const [timeLeft, setTimeLeft] = useState(timeLimit);
  const [playerSel, setPlayerSel] = useState<string | null>(null);
  const [playerConfirmed, setPlayerConfirmed] = useState(false);
  const [botSel, setBotSel] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [displayOptions, setDisplayOptions] = useState<Question['options']>([]);
  const [pScore, setPScore] = useState(0);
  const [bScore, setBScore] = useState(0);
  const [pMiss, setPMiss] = useState(0);
  const [bMiss, setBMiss] = useState(0);
  const [eliminated, setEliminated] = useState<'player' | 'bot' | null>(null);
  const [results, setResults] = useState<BattleQuestionResult[]>([]);

  const timeLeftRef = useRef(timeLimit);
  const playerSelRef = useRef<string | null>(null);
  const botSelRef = useRef<string | null>(null);
  const playerCorrectRef = useRef<boolean | null>(null);
  const botCorrectRef = useRef<boolean | null>(null);
  const playerTimeRef = useRef(0);
  const botTimeRef = useRef(0);
  const qStartedAtRef = useRef(Date.now());
  const resolvedIdxRef = useRef(-1);
  const timeoutsRef = useRef<number[]>([]);

  const bot = DIFF_BOTS[difficulty];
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

  const rangeLabel = (r: string) =>
    r === 'all' ? '全範囲（全単元ミックス）' : (units.find((u) => u.unitId === r)?.unitTitle ?? r);

  const enterRoom = (code: string, isPublic: boolean) => {
    setRoomCode(code);
    setRoomIsPublic(isPublic);
    setChat([]);
    later(() => botSay('よろしくお願いします'), 600);
  };

  const createRoom = (isPublic: boolean) => {
    const code = makeRoomCode();
    if (isPublic) {
      setPublicRooms((prev) => [
        {
          code,
          host: me,
          rangeLabel: rangeLabel(range),
          range,
          count,
          rule,
          members: 1,
          mine: true,
        },
        ...prev,
      ]);
    }
    enterRoom(code, isPublic);
  };

  const joinRoom = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 4) return;
    enterRoom(code, false);
  };

  const joinPublicRoom = (room: PublicRoom) => {
    setRange(room.range);
    setCount(room.count);
    setRule(room.rule);
    enterRoom(room.code, true);
  };

  const leaveRoom = () => {
    setRoomCode(null);
    setRoomIsPublic(false);
    setChat([]);
  };

  const buildPool = (): Question[] => {
    const source = range === 'all' ? units : units.filter((u) => u.unitId === range);
    let pool = source.flatMap((u) => u.questions);
    if (!includeOrdering) pool = pool.filter((q) => q.type === 'multiple_choice');
    pool = shuffle(pool);
    if (pool.length < count) {
      // 範囲内の問題が足りない場合は全単元から補充する
      const rest = shuffle(
        units
          .flatMap((u) => u.questions)
          .filter((q) => !pool.some((p) => p.id === q.id))
          .filter((q) => includeOrdering || q.type === 'multiple_choice'),
      );
      pool = [...pool, ...rest];
    }
    return pool.slice(0, count);
  };

  const startBattle = () => {
    if (!inRoom) {
      enterRoom(makeRoomCode(), false);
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
    resetQuestionState(pool[0]);
    setPhase('battle');
  };

  const resetQuestionState = (q?: Question) => {
    qStartedAtRef.current = Date.now();
    timeLeftRef.current = timeLimit;
    setTimeLeft(timeLimit);
    playerSelRef.current = null;
    botSelRef.current = null;
    playerCorrectRef.current = null;
    botCorrectRef.current = null;
    setPlayerSel(null);
    setPlayerConfirmed(false);
    setBotSel(null);
    setPicks([]);
    setDisplayOptions(q ? shuffle(q.options) : []);
    setQPhase('answering');
  };

  const currentQ = bQuestions[bIdx];

  const calcPoints = (correct: boolean, atTime: number) => {
    if (!correct) return 0;
    const mult = rule === 'final_double' && bIdx === bQuestions.length - 1 ? 2 : 1;
    const base = speedBonus ? 100 + Math.ceil(atTime) * 10 : 100;
    return base * mult;
  };

  const resolveQuestion = (timedOut: boolean) => {
    if (resolvedIdxRef.current === bIdx || !currentQ) return;
    resolvedIdxRef.current = bIdx;
    const pCorrect = playerCorrectRef.current === true;
    const bCorrect = botCorrectRef.current === true;
    const pPts = calcPoints(pCorrect, playerTimeRef.current);
    const bPts = calcPoints(bCorrect, botTimeRef.current);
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
        playerOptionId: playerSelRef.current === ORDER_SENTINEL ? null : playerSelRef.current,
        playerCorrect: pCorrect,
        playerPoints: pPts,
        botOptionId: botSelRef.current === ORDER_SENTINEL ? null : botSelRef.current,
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
    // 解説を読んでから「次へ」ボタンで進む（自動では進まない）
  };

  const nextQuestion = () => {
    if (eliminated || bIdx + 1 >= bQuestions.length) {
      setPhase('result');
    } else {
      resolvedIdxRef.current = -1;
      const nextIdx = bIdx + 1;
      setBIdx(nextIdx);
      resetQuestionState(bQuestions[nextIdx]);
    }
  };

  const maybeResolve = () => {
    if (playerSelRef.current && botSelRef.current) resolveQuestion(false);
  };

  // カウントダウン
  useEffect(() => {
    if (phase !== 'battle' || qPhase !== 'answering' || timeLimit === 0) return;
    const iv = window.setInterval(() => {
      const t = timeLeftRef.current - 0.1;
      if (t <= 0) {
        // 時間切れでも自動では進まない。プレイヤーが選ぶまで待つ
        timeLeftRef.current = 0;
        setTimeLeft(0);
        window.clearInterval(iv);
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
    const delay = 2000 + Math.random() * Math.max(1500, ((timeLimit || 20) - 4) * 1000);
    const id = window.setTimeout(() => {
      if (resolvedIdxRef.current === bIdx) return;
      const correct = Math.random() < bot.skill;
      botCorrectRef.current = correct;
      botTimeRef.current =
        timeLimit === 0
          ? Math.max(0, 15 - (Date.now() - qStartedAtRef.current) / 1000)
          : timeLeftRef.current;
      if (currentQ.type === 'multiple_choice') {
        const wrongOnes = currentQ.options.filter((o) => o.id !== currentQ.correctOptionId);
        const pick = correct
          ? currentQ.correctOptionId!
          : wrongOnes[Math.floor(Math.random() * wrongOnes.length)].id;
        botSelRef.current = pick;
        setBotSel(pick);
      } else {
        botSelRef.current = ORDER_SENTINEL;
        setBotSel(ORDER_SENTINEL);
      }
      maybeResolve();
    }, delay);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, qPhase, bIdx]);

  const choose = (optionId: string) => {
    // 選択は確定前なら何度でも変更できる
    if (phase !== 'battle' || qPhase !== 'answering' || playerConfirmed || !currentQ) return;
    setPlayerSel(optionId);
  };

  const confirmChoice = () => {
    if (phase !== 'battle' || qPhase !== 'answering' || playerConfirmed || !currentQ || !playerSel) return;
    playerSelRef.current = playerSel;
    playerCorrectRef.current = playerSel === currentQ.correctOptionId;
    playerTimeRef.current =
      timeLimit === 0
        ? Math.max(0, 15 - (Date.now() - qStartedAtRef.current) / 1000)
        : timeLeftRef.current;
    setPlayerConfirmed(true);
    maybeResolve();
  };

  const confirmOrdering = () => {
    if (phase !== 'battle' || qPhase !== 'answering' || playerSelRef.current || !currentQ) return;
    if (picks.length !== currentQ.options.length) return;
    playerSelRef.current = ORDER_SENTINEL;
    playerCorrectRef.current = picks.every((id, i) => id === currentQ.correctOrder?.[i]);
    playerTimeRef.current =
      timeLimit === 0
        ? Math.max(0, 15 - (Date.now() - qStartedAtRef.current) / 1000)
        : timeLeftRef.current;
    setPlayerSel(ORDER_SENTINEL);
    setPlayerConfirmed(true);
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
            <div key={`${r.question.id}-${i}`} className="card p-4">
              <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-xs text-sub">
                <span className="font-bold text-ink">Q{i + 1}</span>
                <span className={r.playerCorrect ? 'font-bold text-correct' : 'font-bold text-wrong'}>
                  あなた {r.playerCorrect ? `正解 +${r.playerPoints}` : '不正解 +0'}
                  {r.timedOut && !r.playerCorrect ? '（時間切れ含む）' : ''}
                </span>
                <span className={r.botCorrect ? 'font-bold text-correct' : 'font-bold text-wrong'}>
                  {bot.name} {r.botCorrect ? `正解 +${r.botPoints}` : '不正解 +0'}
                </span>
              </div>
              <p className="font-bold leading-relaxed">{r.question.questionText}</p>
              <QuestionChart chart={r.question.chart} />
              {r.question.type === 'multiple_choice' ? (
                <OptionExplanations
                  question={r.question}
                  displayOptions={r.question.options}
                  selectedOptionId={r.playerOptionId}
                />
              ) : (
                <div className="card mt-3 p-3">
                  <p className="text-sm font-bold">
                    正しい順序:{' '}
                    {(r.question.correctOrder ?? [])
                      .map((id, j) => `${j + 1}. ${r.question.options.find((o) => o.id === id)?.text ?? id}`)
                      .join(' / ')}
                  </p>
                  {r.question.explanation && (
                    <p className="mt-1 text-sm leading-relaxed text-sub">{r.question.explanation}</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ---------------- 対戦画面 ---------------- */
  if (phase === 'battle' && currentQ) {
    const isFinal = bIdx === bQuestions.length - 1;
    const isOrdering = currentQ.type === 'ordering';
    return (
      <div>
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
            <div
              className="bg-primary transition-all duration-500"
              style={{ width: `${(pScore / (pScore + bScore || 1)) * 100}%` }}
            />
            <div
              className="bg-accent transition-all duration-500"
              style={{ width: `${(bScore / (pScore + bScore || 1)) * 100}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] text-sub">
            <span>ミス {pMiss}{rule === 'two_miss' ? ' / 2で脱落' : ''}</span>
            <span>ミス {bMiss}{rule === 'two_miss' ? ' / 2で脱落' : ''}</span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Timer size={18} strokeWidth={2} className={timeLeft <= 5 ? 'text-accent' : 'text-primary'} />
            <div className="h-2.5 flex-1 rounded border border-cardline bg-paper">
              <div
                className={`h-full rounded-sm ${timeLeft <= 5 ? 'bg-accent' : 'bg-primary'}`}
                style={{ width: `${timeLimit === 0 ? 100 : (timeLeft / timeLimit) * 100}%` }}
              />
            </div>
            <span className="w-14 text-right font-mono text-lg font-bold">{timeLimit === 0 ? '∞' : `${timeLeft.toFixed(1)}s`}</span>
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-2">
            <span className="inline-flex items-center gap-1 rounded border border-cardline bg-paper px-2 py-0.5 font-mono text-[11px] font-semibold text-sub">
              <ListOrdered size={12} strokeWidth={2} />
              {isOrdering ? '並び替え問題' : '4択問題'}
            </span>
            {isOrdering && <span className="ml-2 text-xs text-sub">正しいと思う順にタップして「解答を確定」してください</span>}
          </div>
          <p className="text-[17px] font-bold leading-relaxed">{currentQ.questionText}</p>
          <QuestionChart chart={currentQ.chart} />

          {!isOrdering ? (
            <div className="mt-4 flex flex-col gap-2">
              {displayOptions.map((opt, i) => {
                const isMine = playerSel === opt.id;
                const isBot = botSel === opt.id;
                const isCorrect = opt.id === currentQ.correctOptionId;
                const reveal = qPhase === 'reveal';
                return (
                  <button
                    key={opt.id}
                    disabled={qPhase !== 'answering' || playerConfirmed}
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
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              {displayOptions.map((opt) => {
                const pickIdx = picks.indexOf(opt.id);
                const picked = pickIdx !== -1;
                return (
                  <button
                    key={opt.id}
                    disabled={qPhase !== 'answering' || playerConfirmed}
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
              {qPhase === 'answering' && !playerConfirmed && (
                <button
                  onClick={confirmOrdering}
                  disabled={picks.length !== currentQ.options.length}
                  className="btn-solid mt-1 bg-primary py-2.5 font-bold text-white hover:bg-primaryhover disabled:cursor-not-allowed disabled:opacity-40"
                >
                  解答を確定
                </button>
              )}
            </div>
          )}

          {!isOrdering && qPhase === 'answering' && !playerConfirmed && (
            <button
              onClick={confirmChoice}
              disabled={!playerSel}
              className="btn-solid mt-3 w-full bg-primary py-2.5 font-bold text-white hover:bg-primaryhover disabled:cursor-not-allowed disabled:opacity-40"
            >
              解答を確定
            </button>
          )}
          <div className="mt-3 flex items-center justify-between font-mono text-xs text-sub">
            <span>{playerConfirmed ? 'あなたの解答: 確定済み' : playerSel ? '選択中（確定前なら変更できます）' : '解答を選んでください'}</span>
            <span>{botSel ? `${bot.name}: 解答済み` : `${bot.name}: 考え中...`}</span>
          </div>
          {qPhase === 'reveal' && (
            <div className="slide-in mt-4">
              <p
                className={`rounded-card border p-3 text-sm font-bold ${
                  playerCorrectRef.current
                    ? 'border-correct bg-correct/10 text-correct'
                    : 'border-wrong bg-wrong/10 text-wrong'
                }`}
              >
                {playerCorrectRef.current ? '正解です' : '不正解です'}
                <span className="ml-2 font-mono text-xs text-sub">
                  あなた +{results[results.length - 1]?.playerPoints ?? 0}pt / {bot.name} +
                  {results[results.length - 1]?.botPoints ?? 0}pt
                </span>
              </p>
              {!isOrdering ? (
                <OptionExplanations
                  question={currentQ}
                  displayOptions={displayOptions}
                  selectedOptionId={playerSel}
                />
              ) : (
                <div className="card mt-3 p-3">
                  <p className="text-sm font-bold">
                    正しい順序:{' '}
                    {(currentQ.correctOrder ?? [])
                      .map((id, j) => `${j + 1}. ${currentQ.options.find((o) => o.id === id)?.text ?? id}`)
                      .join(' / ')}
                  </p>
                  {currentQ.explanation && (
                    <p className="mt-1 text-sm leading-relaxed text-sub">{currentQ.explanation}</p>
                  )}
                </div>
              )}
              <button
                onClick={nextQuestion}
                className="btn-solid mt-3 w-full bg-primary py-2.5 font-bold text-white hover:bg-primaryhover"
              >
                {eliminated || isFinal ? '結果を見る' : '次の問題へ'}
              </button>
            </div>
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
              Step 1ではルーム機能とCPU（ボット）との擬似オンライン対戦で動作します。公開ルームはコードなしで参加できます。
            </p>

            {!inRoom ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-card border border-cardline bg-paper p-4">
                  <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
                    <Globe size={15} strokeWidth={2} className="text-primary" />
                    公開ルームを作成
                  </h3>
                  <p className="mb-2 text-xs text-sub">下の一覧に載り、誰でもコードなしで参加できます。</p>
                  <button
                    onClick={() => createRoom(true)}
                    className="btn-solid w-full bg-primary py-2.5 text-sm font-bold text-white hover:bg-primaryhover"
                  >
                    公開ルームを作成する
                  </button>
                </div>
                <div className="rounded-card border border-cardline bg-paper p-4">
                  <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
                    <Lock size={15} strokeWidth={2} className="text-primary" />
                    コードで作成・参加
                  </h3>
                  <button
                    onClick={() => createRoom(false)}
                    className="btn-ghost w-full py-2 text-sm font-bold text-ink"
                  >
                    プライベートルームを作成
                  </button>
                  <div className="mt-2 flex gap-2">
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
                    <span className="ml-2 rounded border border-cardline bg-white px-1.5 py-0.5 text-[11px] font-semibold text-sub">
                      {roomIsPublic ? '公開ルーム' : 'プライベート'}
                    </span>
                  </p>
                  <button onClick={leaveRoom} className="text-sm font-bold text-accent underline">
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
                  {ALL_BOTS.map((b) => (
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

            {/* 詳細設定 */}
            <h3 className="mb-2 mt-5 flex items-center gap-1.5 text-sm font-black">
              <Settings2 size={15} strokeWidth={2} className="text-primary" />
              対戦の詳細設定
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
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
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-sub">相手の強さ</span>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  className="w-full rounded-card border border-cardline bg-white px-2 py-2 text-sm font-bold outline-none focus:border-primary"
                >
                  <option value="weak">よわい（{DIFF_BOTS.weak.name}）</option>
                  <option value="normal">ふつう（{DIFF_BOTS.normal.name}）</option>
                  <option value="strong">つよい（{DIFF_BOTS.strong.name}）</option>
                </select>
              </label>
              <div className="flex flex-col gap-2 pt-1">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={speedBonus}
                    onChange={(e) => setSpeedBonus(e.target.checked)}
                    className="h-4 w-4 accent-[#1B4332]"
                  />
                  スピードボーナス（早解きで加点）
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={includeOrdering}
                    onChange={(e) => setIncludeOrdering(e.target.checked)}
                    className="h-4 w-4 accent-[#1B4332]"
                  />
                  並び替え問題も出題する
                </label>
              </div>
            </div>

            <button
              onClick={startBattle}
              className="btn-solid mt-4 inline-flex w-full items-center justify-center gap-2 bg-primary py-3 font-bold text-white hover:bg-primaryhover"
            >
              <Play size={18} strokeWidth={2} />
              対戦開始（テスト対戦）
            </button>
            <p className="mt-2 text-xs text-sub">
              現在の設定: {rangeLabel(range)} ・ {count}問 ・ 1問{timeLimit === 0 ? '無制限' : `${timeLimit}秒`} ・ {RULE_LABELS[rule]} ・ 相手は
              {bot.name}（{bot.label}）
            </p>
          </div>

          {/* 公開ルーム一覧 */}
          <div className="card p-5">
            <h3 className="mb-1 flex items-center gap-1.5 text-base font-black">
              <Globe size={17} strokeWidth={2} className="text-primary" />
              公開ルーム一覧
            </h3>
            <p className="mb-3 text-xs text-sub">コード入力なしで、そのまま参加できます。参加するとそのルームの設定が適用されます。</p>
            {publicRooms.length === 0 && (
              <p className="rounded-card border border-cardline bg-paper px-3 py-2.5 text-sm text-sub">
                現在公開中のルームはありません。「公開ルームを作成」すると、ここに表示されます。
              </p>
            )}
            <div className="flex flex-col gap-2">
              {publicRooms.map((room) => (
                <div
                  key={room.code}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-cardline bg-paper px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold">
                      {room.host} のルーム
                      {room.mine && <span className="ml-1.5 font-mono text-[11px] font-semibold text-primary">あなたが作成</span>}
                    </p>
                    <p className="font-mono text-xs text-sub">
                      {room.rangeLabel} ・ {room.count}問 ・ {RULE_LABELS[room.rule]} ・ {room.members}人参加中
                    </p>
                  </div>
                  <button
                    onClick={() => joinPublicRoom(room)}
                    disabled={inRoom && roomCode === room.code}
                    className="btn-solid shrink-0 bg-primary px-4 py-1.5 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
                  >
                    {inRoom && roomCode === room.code ? '参加中' : '参加する'}
                  </button>
                </div>
              ))}
            </div>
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
              <div
                key={i}
                className={`max-w-[85%] rounded-card border px-2.5 py-1.5 text-sm ${
                  m.mine ? 'self-end border-primary bg-primary/5' : 'self-start border-cardline bg-white'
                }`}
              >
                <span className="mr-1.5 font-mono text-[11px] font-semibold text-sub">{m.from}</span>
                {m.text}
              </div>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_PHRASES.map((p) => (
              <button key={p} onClick={() => sendChat(p)} className="btn-ghost px-2.5 py-1 text-xs font-bold text-ink">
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
