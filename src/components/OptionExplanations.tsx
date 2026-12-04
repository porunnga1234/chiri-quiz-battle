import { CheckCircle2, XCircle, Circle } from 'lucide-react';
import type { OptionItem, Question } from '../types';

interface Props {
  question: Question;
  displayOptions: OptionItem[];
  selectedOptionId: string | null;
}

/**
 * 全選択肢解説リスト。
 * 正解だけでなく、選ばなかった選択肢についても
 * 「何を表す用語・地名か」「なぜ不正解か」をすべて表示する。
 */
export default function OptionExplanations({ question, displayOptions, selectedOptionId }: Props) {
  if (question.type !== 'multiple_choice') return null;
  return (
    <div className="slide-in mt-4">
      <h3 className="mb-2 text-sm font-bold tracking-wide text-sub">全選択肢の解説</h3>
      <div className="flex flex-col gap-2">
        {displayOptions.map((opt) => {
          const isCorrect = opt.id === question.correctOptionId;
          const isSelected = opt.id === selectedOptionId;
          let label = '不正解';
          let labelClass = 'bg-white text-sub border border-cardline';
          if (isCorrect && isSelected) {
            label = '正解 ・ あなたの選択';
            labelClass = 'bg-correct text-white';
          } else if (isCorrect) {
            label = '正解';
            labelClass = 'bg-correct text-white';
          } else if (isSelected) {
            label = 'あなたの選択（不正解）';
            labelClass = 'bg-wrong text-white';
          }
          return (
            <div
              key={opt.id}
              className={`card p-3 ${isCorrect ? 'border-correct' : isSelected ? 'border-wrong' : ''}`}
              style={
                isCorrect
                  ? { borderColor: '#2A9D8F' }
                  : isSelected
                    ? { borderColor: '#E76F51' }
                    : undefined
              }
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0">
                  {isCorrect ? (
                    <CheckCircle2 size={18} strokeWidth={2} className="text-correct" />
                  ) : isSelected ? (
                    <XCircle size={18} strokeWidth={2} className="text-wrong" />
                  ) : (
                    <Circle size={18} strokeWidth={1.5} className="text-cardline" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold leading-snug">{opt.text}</span>
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${labelClass}`}
                    >
                      {label}
                    </span>
                  </div>
                  {opt.explanation && (
                    <p className="mt-1 text-sm leading-relaxed text-sub">{opt.explanation}</p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
