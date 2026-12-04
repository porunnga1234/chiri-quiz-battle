import { useMemo, useState } from 'react';
import { ArrowLeft, BookmarkCheck, Eye, EyeOff, ListChecks } from 'lucide-react';
import type { Unit } from '../types';
import { parseSheet } from '../lib/store';

interface Props {
  unit: Unit;
  reviewWords: string[]; // この単元で要復習に登録された語句
  onToggleReview: (word: string) => void;
  onBack: () => void;
}

export default function RedSheet({ unit, reviewWords, onToggleReview, onBack }: Props) {
  const segments = useMemo(() => parseSheet(unit.studySheetText), [unit.studySheetText]);
  const terms = useMemo(() => segments.filter((s) => s.isTerm), [segments]);
  const [sheetOn, setSheetOn] = useState(false);
  const [peeked, setPeeked] = useState<Set<number>>(new Set());

  const togglePeek = (termIndex: number) => {
    setPeeked((prev) => {
      const next = new Set(prev);
      if (next.has(termIndex)) next.delete(termIndex);
      else next.add(termIndex);
      return next;
    });
  };

  return (
    <div className="pb-28">
      <button
        onClick={onBack}
        className="btn-ghost mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
      >
        <ArrowLeft size={16} strokeWidth={2} />
        単元一覧へ戻る
      </button>

      <div className="card p-5">
        <div className="mb-1 flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-accent">RED SHEET</span>
          <span className="font-mono text-xs text-sub">重要語句 {terms.length} 語</span>
        </div>
        <h2 className="mb-4 text-xl font-black">{unit.unitTitle}｜赤シート暗記</h2>
        <p className="text-[17px] leading-[2.3]">
          {segments.map((seg, i) => {
            if (!seg.isTerm) return <span key={i}>{seg.text}</span>;
            const hidden = sheetOn && !peeked.has(seg.termIndex);
            const inReview = reviewWords.includes(seg.text);
            return (
              <span key={i} className="whitespace-nowrap">
                <span
                  role="button"
                  tabIndex={0}
                  title={sheetOn ? 'タップで答えを確認' : undefined}
                  onClick={() => sheetOn && togglePeek(seg.termIndex)}
                  className="relative mx-0.5 inline-block cursor-pointer px-0.5 font-bold text-accent"
                >
                  {seg.text}
                  <span
                    aria-hidden
                    className="redsheet-cover pointer-events-none absolute inset-0 rounded-[3px]"
                    style={{
                      backgroundColor: 'rgba(214, 40, 40, 0.92)',
                      transform: hidden ? 'translateY(0)' : 'translateY(-115%)',
                      opacity: sheetOn ? 1 : 0,
                    }}
                  />
                </span>
                <label
                  className={`mx-0.5 inline-flex cursor-pointer items-center gap-0.5 align-middle font-mono text-[11px] ${
                    inReview ? 'font-bold text-primary' : 'text-sub'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={inReview}
                    onChange={() => onToggleReview(seg.text)}
                    className="h-3.5 w-3.5 accent-[#1B4332]"
                  />
                  要復習
                </label>
              </span>
            );
          })}
        </p>
      </div>

      {reviewWords.length > 0 && (
        <div className="card mt-4 p-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <ListChecks size={16} strokeWidth={2} className="text-primary" />
            この単元の復習リスト
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {reviewWords.map((w) => (
              <span
                key={w}
                className="inline-flex items-center gap-1 rounded border border-cardline bg-paper px-2 py-1 text-sm font-bold"
              >
                <BookmarkCheck size={14} strokeWidth={2} className="text-primary" />
                {w}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 固定バー: 赤シート ON / OFF */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-cardline bg-white/95">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            {sheetOn ? (
              <EyeOff size={18} strokeWidth={2} className="text-accent" />
            ) : (
              <Eye size={18} strokeWidth={2} className="text-primary" />
            )}
            <span className="font-bold">赤シート</span>
            <span className="hidden text-sub sm:inline">
              {sheetOn ? '隠れている語句はタップで確認できます' : '重要語句が赤文字で表示中'}
            </span>
          </div>
          <button
            onClick={() => {
              setSheetOn((v) => !v);
              setPeeked(new Set());
            }}
            className={`btn-solid px-5 py-2 font-mono text-sm font-bold text-white ${
              sheetOn ? 'bg-accent' : 'bg-primary hover:bg-primaryhover'
            }`}
            style={sheetOn ? { borderColor: '#7f1d1d' } : undefined}
          >
            {sheetOn ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}
