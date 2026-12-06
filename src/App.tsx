import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  BookmarkCheck,
  Compass,
  Database,
  ListOrdered,
  Map as MapIcon,
  PenLine,
  Swords,
  Trash2,
  User,
} from 'lucide-react';
import type { ReviewWord, Screen, Unit, UnitProgress } from './types';
import { store } from './lib/store';
import { initialUnits } from './data/initialUnits';
import RedSheet from './components/RedSheet';
import SoloPractice from './components/SoloPractice';
import Cloze from './components/Cloze';
import Lobby from './components/Lobby';
import DataManager from './components/DataManager';

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [units, setUnitsState] = useState<Unit[]>(() => store.getUnits());
  const [playerName, setPlayerNameState] = useState<string>(() => {
    const saved = store.getPlayerName();
    if (saved.trim()) return saved;
    const nick = (window as unknown as { StudyPortalTracker?: { getChatNickname?: () => string } })
      .StudyPortalTracker?.getChatNickname?.();
    return nick?.trim() ?? '';
  });
  const [progress, setProgressState] = useState<Record<string, UnitProgress>>(() => store.getProgress());
  const [badges, setBadgesState] = useState<string[]>(() => store.getBadges());
  const [reviewWords, setReviewWordsState] = useState<ReviewWord[]>(() => store.getReviewWords());

  const setUnits = (next: Unit[]) => {
    setUnitsState(next);
    store.setUnits(next);
  };
  const setPlayerName = (name: string) => {
    setPlayerNameState(name);
    store.setPlayerName(name);
  };
  const setProgress = (next: Record<string, UnitProgress>) => {
    setProgressState(next);
    store.setProgress(next);
  };
  const setBadges = (next: string[]) => {
    setBadgesState(next);
    store.setBadges(next);
  };
  const setReviewWords = (next: ReviewWord[]) => {
    setReviewWordsState(next);
    store.setReviewWords(next);
  };

  const unitById = useMemo(() => new Map(units.map((u) => [u.unitId, u])), [units]);
  const currentUnit = 'unitId' in screen ? unitById.get(screen.unitId) : undefined;

  const recordAnswer = (unitId: string, correct: boolean) => {
    const prev = progress[unitId] ?? { answered: 0, correct: 0, completedRuns: 0, bestAccuracy: 0 };
    setProgress({
      ...progress,
      [unitId]: {
        ...prev,
        answered: prev.answered + 1,
        correct: prev.correct + (correct ? 1 : 0),
      },
    });
  };

  const completeRun = (unit: Unit, total: number, correctCount: number): boolean => {
    const acc = total > 0 ? correctCount / total : 0;
    const prev = progress[unit.unitId] ?? { answered: 0, correct: 0, completedRuns: 0, bestAccuracy: 0 };
    setProgress({
      ...progress,
      [unit.unitId]: {
        ...prev,
        completedRuns: prev.completedRuns + 1,
        bestAccuracy: Math.max(prev.bestAccuracy, acc),
      },
    });
    if (acc >= 0.8 && !badges.includes(unit.badgeTitle)) {
      setBadges([...badges, unit.badgeTitle]);
      return true;
    }
    return false;
  };

  const toggleReviewWord = (unitId: string, word: string) => {
    const exists = reviewWords.some((w) => w.unitId === unitId && w.word === word);
    setReviewWords(
      exists
        ? reviewWords.filter((w) => !(w.unitId === unitId && w.word === word))
        : [...reviewWords, { unitId, word }],
    );
  };

  const goHome = () => setScreen({ name: 'home' });

  return (
    <div className="min-h-screen">
      {/* ヘッダー */}
      <header className="sticky top-0 z-30 border-b border-cardline bg-paper/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <button onClick={goHome} className="flex items-center gap-2 text-left">
            <span className="flex h-9 w-9 items-center justify-center rounded-card border border-primary bg-primary text-white">
              <MapIcon size={20} strokeWidth={1.8} />
            </span>
            <span>
              <span className="block text-lg font-black leading-tight">地理マスター</span>
              <span className="block font-mono text-[11px] leading-tight text-sub">
                地理総合・地理探究 学習＆対戦ノート
              </span>
            </span>
          </button>
          <nav className="flex gap-2">
            <button
              onClick={() => setScreen({ name: 'lobby' })}
              className="btn-solid inline-flex items-center gap-1.5 bg-primary px-3.5 py-2 text-sm font-bold text-white hover:bg-primaryhover"
            >
              <Swords size={15} strokeWidth={2} />
              オンライン対戦ロビーへ
            </button>
            <button
              onClick={() => setScreen({ name: 'manager' })}
              className="btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold text-ink"
            >
              <Database size={15} strokeWidth={2} />
              問題データ管理
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {screen.name === 'home' && (
          <Home
            units={units}
            playerName={playerName}
            setPlayerName={setPlayerName}
            progress={progress}
            badges={badges}
            reviewWords={reviewWords}
            onRemoveReview={(w) =>
              setReviewWords(reviewWords.filter((x) => !(x.unitId === w.unitId && x.word === w.word)))
            }
            go={(s) => setScreen(s)}
          />
        )}

        {screen.name === 'redsheet' && currentUnit && (
          <RedSheet
            unit={currentUnit}
            reviewWords={reviewWords.filter((w) => w.unitId === currentUnit.unitId).map((w) => w.word)}
            onToggleReview={(word) => toggleReviewWord(currentUnit.unitId, word)}
            onBack={goHome}
          />
        )}

        {screen.name === 'solo' && currentUnit && (
          <SoloPractice
            unit={currentUnit}
            onAnswer={(correct) => recordAnswer(currentUnit.unitId, correct)}
            onCompleteRun={(total, correctCount) => completeRun(currentUnit, total, correctCount)}
            onBack={goHome}
          />
        )}

        {screen.name === 'cloze' && currentUnit && <Cloze unit={currentUnit} onBack={goHome} />}

        {screen.name === 'lobby' && (
          <Lobby units={units} playerName={playerName} onBack={goHome} />
        )}

        {screen.name === 'manager' && (
          <DataManager
            units={units}
            onChangeUnits={setUnits}
            onResetDefaults={() => setUnits(initialUnits)}
            onBack={goHome}
          />
        )}

        {'unitId' in screen && !currentUnit && (
          <div className="card p-6 text-center">
            <p className="font-bold">単元が見つかりませんでした。</p>
            <button onClick={goHome} className="btn-ghost mt-4 px-4 py-2 text-sm font-bold">
              ホームへ戻る
            </button>
          </div>
        )}
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-10">
        <p className="flex items-center gap-1.5 border-t border-cardline pt-3 font-mono text-[11px] text-sub">
          <Compass size={12} strokeWidth={2} />
          CHIRI MASTER NOTE — データはこのブラウザに保存されます（Firebase等のAPIキー不要）
        </p>
      </footer>
    </div>
  );
}

/* ---------------- ホーム ---------------- */

interface HomeProps {
  units: Unit[];
  playerName: string;
  setPlayerName: (n: string) => void;
  progress: Record<string, UnitProgress>;
  badges: string[];
  reviewWords: ReviewWord[];
  onRemoveReview: (w: ReviewWord) => void;
  go: (s: Screen) => void;
}

function Home({ units, playerName, setPlayerName, progress, badges, reviewWords, onRemoveReview, go }: HomeProps) {
  return (
    <div>
      {/* プレイヤー情報 */}
      <div className="card mb-4 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <label className="block min-w-[220px] flex-1">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-sub">
              <User size={13} strokeWidth={2} />
              プレイヤー名（自動保存）
            </span>
            <input
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="名前を入力"
              className="w-full rounded-card border border-cardline bg-paper px-3 py-2 font-bold outline-none focus:border-primary"
            />
          </label>
          <div className="min-w-[220px] flex-1">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-sub">
              <Award size={13} strokeWidth={2} />
              獲得した地理マスター称号
            </p>
            {badges.length === 0 ? (
              <p className="text-sm text-sub">まだ称号がありません。単元演習で正答率80%以上を取ると獲得できます。</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {badges.map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1 rounded border border-primary bg-primary/5 px-2 py-1 text-sm font-bold text-primary"
                  >
                    <Award size={14} strokeWidth={2} />
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 要復習リスト */}
      {reviewWords.length > 0 && (
        <div className="card mb-4 p-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-black">
            <BookmarkCheck size={16} strokeWidth={2} className="text-accent" />
            要復習リスト（{reviewWords.length}語）
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {reviewWords.map((w) => {
              const unit = units.find((u) => u.unitId === w.unitId);
              return (
                <span
                  key={`${w.unitId}:${w.word}`}
                  className="inline-flex items-center gap-1.5 rounded border border-cardline bg-paper px-2 py-1 text-sm"
                >
                  <button
                    className="font-bold"
                    onClick={() => unit && go({ name: 'redsheet', unitId: w.unitId })}
                  >
                    {w.word}
                  </button>
                  <span className="font-mono text-[11px] text-sub">{unit?.unitTitle ?? w.unitId}</span>
                  <button
                    onClick={() => onRemoveReview(w)}
                    className="text-sub hover:text-accent"
                    title="リストから外す"
                  >
                    <Trash2 size={13} strokeWidth={2} />
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* 単元一覧 */}
      <h2 className="mb-3 flex items-center gap-2 text-lg font-black">
        <BookOpen size={19} strokeWidth={2} className="text-primary" />
        単元一覧
        <span className="font-mono text-xs font-semibold text-sub">{units.length} UNITS</span>
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {units.map((u) => {
          const p = progress[u.unitId];
          const acc = p && p.answered > 0 ? Math.round((p.correct / p.answered) * 100) : 0;
          const hasBadge = badges.includes(u.badgeTitle);
          return (
            <article key={u.unitId} className="card flex flex-col p-5">
              <div className="mb-1 flex items-start justify-between gap-2">
                <h3 className="text-lg font-black leading-snug">{u.unitTitle}</h3>
                {hasBadge && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded bg-primary px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                    <Award size={11} strokeWidth={2} />
                    称号獲得済
                  </span>
                )}
              </div>
              <p className="font-mono text-xs text-sub">
                {u.questions.length} 問 ・ 称号: {u.badgeTitle}
              </p>
              <div className="mt-3">
                <div className="mb-1 flex justify-between font-mono text-[11px] text-sub">
                  <span>正答率</span>
                  <span>
                    {p && p.answered > 0 ? `${acc}% （${p.correct}/${p.answered}問）` : '未挑戦'}
                  </span>
                </div>
                <div className="h-2.5 rounded border border-cardline bg-paper">
                  <div
                    className="h-full rounded-sm bg-correct transition-all"
                    style={{ width: `${acc}%` }}
                  />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  onClick={() => go({ name: 'redsheet', unitId: u.unitId })}
                  className="btn-ghost flex flex-col items-center gap-1 px-2 py-2.5 text-xs font-bold text-ink"
                >
                  <BookOpen size={17} strokeWidth={1.8} className="text-accent" />
                  赤シート暗記
                </button>
                <button
                  onClick={() => go({ name: 'solo', unitId: u.unitId })}
                  className="btn-solid flex flex-col items-center gap-1 bg-primary px-2 py-2.5 text-xs font-bold text-white hover:bg-primaryhover"
                >
                  <ListOrdered size={17} strokeWidth={1.8} />
                  4択・並び替え演習
                </button>
                <button
                  onClick={() => go({ name: 'cloze', unitId: u.unitId })}
                  className="btn-ghost flex flex-col items-center gap-1 px-2 py-2.5 text-xs font-bold text-ink"
                >
                  <PenLine size={17} strokeWidth={1.8} className="text-primary" />
                  プリント穴埋め
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
