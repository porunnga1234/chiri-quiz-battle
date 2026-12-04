import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, PenLine, RotateCcw, XCircle } from 'lucide-react';
import type { Unit } from '../types';
import { parseSheet, shuffle } from '../lib/store';

interface Props {
  unit: Unit;
  onBack: () => void;
}

interface Chip {
  key: number;
  term: string;
}

export default function Cloze({ unit, onBack }: Props) {
  const segments = useMemo(() => parseSheet(unit.studySheetText), [unit.studySheetText]);
  const terms = useMemo(() => segments.filter((s) => s.isTerm).map((s) => s.text), [segments]);
  const [chips, setChips] = useState<Chip[]>(() =>
    shuffle(terms.map((term, i) => ({ key: i, term }))),
  );
  const [filled, setFilled] = useState<(number | null)[]>(() => terms.map(() => null)); // blankIndex -> chipKey
  const [checked, setChecked] = useState(false);
  const [round, setRound] = useState(0);

  const usedKeys = new Set(filled.filter((v): v is number => v !== null));
  const correctCount = terms.filter((t, i) => {
    const key = filled[i];
    if (key === null) return false;
    return chips.find((c) => c.key === key)?.term === t;
  }).length;

  const reset = () => {
    setChips(shuffle(terms.map((term, i) => ({ key: i, term }))));
    setFilled(terms.map(() => null));
    setChecked(false);
    setRound((r) => r + 1);
  };

  const tapChip = (chip: Chip) => {
    if (checked || usedKeys.has(chip.key)) return;
    const idx = filled.findIndex((v) => v === null);
    if (idx === -1) return;
    const next = [...filled];
    next[idx] = chip.key;
    setFilled(next);
  };

  const tapBlank = (blankIdx: number) => {
    if (checked || filled[blankIdx] === null) return;
    const next = [...filled];
    next[blankIdx] = null;
    setFilled(next);
  };

  return (
    <div key={round} className="pb-10">
      <button
        onClick={onBack}
        className="btn-ghost mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
      >
        <ArrowLeft size={16} strokeWidth={2} />
        単元一覧へ戻る
      </button>

      <div className="card p-5">
        <div className="mb-1 flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-primary">CLOZE</span>
          <span className="font-mono text-xs text-sub">空欄 {terms.length} か所</span>
        </div>
        <h2 className="mb-4 flex items-center gap-2 text-xl font-black">
          <PenLine size={20} strokeWidth={2} className="text-primary" />
          {unit.unitTitle}｜プリント穴埋め
        </h2>
        <p className="text-[17px] leading-[2.4]">
          {segments.map((seg, i) => {
            if (!seg.isTerm) return <span key={i}>{seg.text}</span>;
            const blankIdx = seg.termIndex;
            const chipKey = filled[blankIdx];
            const chip = chipKey !== null ? chips.find((c) => c.key === chipKey) : undefined;
            const isRight = checked && chip?.term === seg.text;
            const isWrong = checked && chip !== undefined && chip.term !== seg.text;
            return (
              <button
                key={i}
                onClick={() => tapBlank(blankIdx)}
                className={`mx-1 inline-flex min-w-[3.2rem] items-center justify-center rounded border px-2 py-0.5 align-middle font-mono text-[15px] font-bold ${
                  isRight
                    ? 'border-correct bg-correct/10 text-correct'
                    : isWrong
                      ? 'border-wrong bg-wrong/10 text-wrong'
                      : chip
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-cardline bg-paper text-sub'
                }`}
              >
                {chip ? chip.term : `[ ${blankIdx + 1} ]`}
              </button>
            );
          })}
        </p>
      </div>

      <div className="card mt-4 p-4">
        <h3 className="mb-2 text-sm font-bold text-sub">選択肢（タップで空欄に入ります）</h3>
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => {
            const used = usedKeys.has(chip.key);
            return (
              <button
                key={chip.key}
                disabled={used || checked}
                onClick={() => tapChip(chip)}
                className={`btn-ghost px-3 py-1.5 text-sm font-bold ${
                  used ? 'cursor-not-allowed opacity-30' : 'text-ink'
                }`}
              >
                {chip.term}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!checked ? (
            <button
              onClick={() => setChecked(true)}
              disabled={filled.some((v) => v === null)}
              className="btn-solid bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primaryhover disabled:cursor-not-allowed disabled:opacity-40"
            >
              解答をチェック
            </button>
          ) : (
            <div className="flex items-center gap-2 font-mono text-base font-bold">
              {correctCount === terms.length ? (
                <span className="inline-flex items-center gap-1.5 text-correct">
                  <CheckCircle2 size={20} strokeWidth={2} />
                  全問正解 {correctCount} / {terms.length}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-wrong">
                  <XCircle size={20} strokeWidth={2} />
                  {correctCount} / {terms.length} 正解
                </span>
              )}
            </div>
          )}
          <button
            onClick={reset}
            className="btn-ghost inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-ink"
          >
            <RotateCcw size={15} strokeWidth={2} />
            リセット
          </button>
          {checked && correctCount !== terms.length && (
            <span className="text-sm text-sub">赤い空欄が不正解です。リセットしてもう一度どうぞ。</span>
          )}
        </div>
      </div>
    </div>
  );
}
