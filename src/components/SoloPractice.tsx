import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Home,
  ListOrdered,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { OptionItem, Question, Unit } from '../types';
import { shuffle } from '../lib/store';
import OptionExplanations from './OptionExplanations';
import QuestionChart from './QuestionChart';

interface Props {
  unit: Unit;
  onAnswer: (correct: boolean) => void;
  onCompleteRun: (total: number, correct: number) => boolean; // true = バッジ獲得
  onBack: () => void;
}

export default function SoloPractice({ unit, onAnswer, onCompleteRun, onBack }: Props) {
  const questions = unit.questions;
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<'answering' | 'review' | 'done'>('answering');
  const [selected, setSelected] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]); // ordering: タップした順
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [badgeEarned, setBadgeEarned] = useState(false);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);

  const q: Question | undefined = questions[idx];
  const displayOptions: OptionItem[] = useMemo(
    () => (q ? shuffle(q.options) : []),
    // 問題が変わるたびに並びをシャッフルする
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idx, unit.unitId],
  );

  if (questions.length === 0) {
    return (
      <div className="card p-6 text-center">
        <p className="font-bold">この単元には問題が登録されていません。</p>
        <button onClick={onBack} className="btn-ghost mt-4 px-4 py-2 text-sm font-bold">
          戻る
        </button>
      </div>
    );
  }

  const confirm = () => {
    if (!q) return;
    let correct = false;
    if (q.type === 'multiple_choice') {
      correct = selected !== null && selected === q.correctOptionId;
    } else {
      correct =
        picks.length === (q.correctOrder?.length ?? 0) &&
        picks.every((id, i) => id === q.correctOrder?.[i]);
    }
    setLastCorrect(correct);
    if (correct) setSessionCorrect((c) => c + 1);
    onAnswer(correct);
    setPhase('review');
  };

  const next = () => {
    if (idx + 1 >= questions.length) {
      const earned = onCompleteRun(questions.length, sessionCorrect);
      setBadgeEarned(earned);
      setPhase('done');
    } else {
      setIdx(idx + 1);
      setSelected(null);
      setPicks([]);
      setLastCorrect(null);
      setPhase('answering');
    }
  };

  const restart = () => {
    setIdx(0);
    setSelected(null);
    setPicks([]);
    setSessionCorrect(0);
    setBadgeEarned(false);
    setLastCorrect(null);
    setPhase('answering');
  };

  if (phase === 'done') {
    const total = questions.length;
    const acc = total > 0 ? Math.round((sessionCorrect / total) * 100) : 0;
    return (
      <div className="card slide-in p-6 text-center">
        <p className="font-mono text-xs font-semibold text-primary">RESULT</p>
        <h2 className="mt-1 text-2xl font-black">{unit.unitTitle}｜演習結果</h2>
        <p className="mt-4 font-mono text-4xl font-bold">
          {sessionCorrect} <span className="text-xl text-sub">/ {total} 問正解</span>
        </p>
        <p className="mt-1 font-mono text-sm text-sub">正答率 {acc}%</p>
        {badgeEarned && (
          <div className="pop-in mx-auto mt-5 flex max-w-sm items-center justify-center gap-2 rounded-card border border-primary bg-primary/5 px-4 py-3 font-bold text-primary">
            <Award size={22} strokeWidth={2} />
            称号「{unit.badgeTitle}」を獲得しました
          </div>
        )}
        {!badgeEarned && acc >= 80 && (
          <p className="mt-4 text-sm text-sub">この称号はすでに獲得済みです。</p>
        )}
        {acc < 80 && (
          <p className="mt-4 text-sm text-sub">正答率80%以上で称号「{unit.badgeTitle}」がもらえます。</p>
        )}
        <div className="mt-6 flex justify-center gap-2">
          <button
            onClick={restart}
            className="btn-solid inline-flex items-center gap-1.5 bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primaryhover"
          >
            <RotateCcw size={15} strokeWidth={2} />
            もう一度
          </button>
          <button
            onClick={onBack}
            className="btn-ghost inline-flex items-center gap-1.5 px-5 py-2 text-sm font-bold text-ink"
          >
            <Home size={15} strokeWidth={2} />
            単元一覧へ
          </button>
        </div>
      </div>
    );
  }

  if (!q) return null;
  const isMc = q.type === 'multiple_choice';
  const canConfirm = isMc ? selected !== null : picks.length === q.options.length;

  return (
    <div>
      <button
        onClick={onBack}
        className="btn-ghost mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
      >
        <ArrowLeft size={16} strokeWidth={2} />
        単元一覧へ戻る
      </button>

      <div className="mb-3 flex items-center justify-between font-mono text-sm">
        <span className="font-bold">
          Q {idx + 1} <span className="text-sub">/ {questions.length}</span>
        </span>
        <span className="text-sub">{unit.unitTitle}</span>
        <span className="font-bold text-primary">正解 {sessionCorrect}</span>
      </div>
      <div className="mb-4 h-2 rounded border border-cardline bg-white">
        <div
          className="h-full rounded-sm bg-primary transition-all"
          style={{ width: `${((idx + (phase === 'review' ? 1 : 0)) / questions.length) * 100}%` }}
        />
      </div>

      <div className="card p-5">
        <div className="mb-2 flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded border border-cardline bg-paper px-2 py-0.5 font-mono text-[11px] font-semibold text-sub">
            <ListOrdered size={12} strokeWidth={2} />
            {isMc ? '4択問題' : '並び替え問題'}
          </span>
          {!isMc && <span className="text-xs text-sub">正しいと思う順にタップして番号を付けてください</span>}
        </div>
        <p className="text-[17px] font-bold leading-relaxed">{q.questionText}</p>
        <QuestionChart chart={q.chart} />
        {q.imageUrl && (
          <img src={q.imageUrl} alt="" className="mt-3 max-h-64 rounded-card border border-cardline" />
        )}

        {isMc ? (
          <div className="mt-4 flex flex-col gap-2">
            {displayOptions.map((opt, i) => {
              const active = selected === opt.id;
              const revealed = phase === 'review';
              const isCorrect = opt.id === q.correctOptionId;
              return (
                <button
                  key={opt.id}
                  disabled={revealed}
                  onClick={() => setSelected(opt.id)}
                  className={`flex items-start gap-3 rounded-card border p-3 text-left transition-colors ${
                    revealed && isCorrect
                      ? 'border-correct bg-correct/10'
                      : revealed && active
                        ? 'border-wrong bg-wrong/10'
                        : active
                          ? 'border-primary bg-primary/5'
                          : 'border-cardline bg-white hover:border-primary'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-sm font-bold ${
                      active || (revealed && isCorrect)
                        ? 'border-primary bg-primary text-white'
                        : 'border-cardline bg-paper text-sub'
                    }`}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="pt-0.5 font-medium leading-relaxed">{opt.text}</span>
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
                  disabled={phase === 'review'}
                  onClick={() => {
                    if (phase !== 'answering') return;
                    setPicks((prev) =>
                      prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id],
                    );
                  }}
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
            {phase === 'answering' && picks.length > 0 && (
              <button
                onClick={() => setPicks([])}
                className="self-start text-sm font-bold text-accent underline"
              >
                番号をリセット
              </button>
            )}
          </div>
        )}

        {phase === 'answering' && (
          <button
            onClick={confirm}
            disabled={!canConfirm}
            className="btn-solid mt-5 w-full bg-primary py-3 font-bold text-white hover:bg-primaryhover disabled:cursor-not-allowed disabled:opacity-40"
          >
            解答を確定
          </button>
        )}

        {phase === 'review' && (
          <div className="slide-in mt-5 border-t border-cardline pt-4">
            <div
              className={`flex items-center gap-2 rounded-card border p-3 font-black ${
                lastCorrect
                  ? 'border-correct bg-correct/10 text-correct'
                  : 'border-wrong bg-wrong/10 text-wrong'
              }`}
            >
              {lastCorrect ? (
                <CheckCircle2 size={22} strokeWidth={2} />
              ) : (
                <XCircle size={22} strokeWidth={2} />
              )}
              {lastCorrect ? '正解です' : '不正解です'}
              {!isMc && (
                <span className="ml-2 text-sm font-bold text-ink">
                  正しい順序: {(q.correctOrder ?? []).map((id, i) => {
                    const t = q.options.find((o) => o.id === id)?.text ?? id;
                    return `${i + 1}. ${t}`;
                  }).join(' / ')}
                </span>
              )}
            </div>

            {isMc ? (
              <OptionExplanations question={q} displayOptions={displayOptions} selectedOptionId={selected} />
            ) : (
              q.explanation && (
                <div className="card mt-4 p-3">
                  <h3 className="mb-1 text-sm font-bold text-sub">解説</h3>
                  <p className="text-sm leading-relaxed">{q.explanation}</p>
                </div>
              )
            )}

            <button
              onClick={next}
              className="btn-solid mt-5 inline-flex w-full items-center justify-center gap-1.5 bg-primary py-3 font-bold text-white hover:bg-primaryhover"
            >
              {idx + 1 >= questions.length ? '結果を見る' : '次の問題へ'}
              <ArrowRight size={17} strokeWidth={2} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
