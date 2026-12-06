import type { ReviewWord, Unit, UnitProgress } from '../types';
import { initialUnits } from '../data/initialUnits';

const KEYS = {
  playerName: 'chiri.playerName',
  units: 'chiri.units',
  initialUnitsVersion: 'chiri.initialUnitsVersion',
  progress: 'chiri.progress',
  badges: 'chiri.badges',
  reviewWords: 'chiri.reviewWords',
} as const;

const INITIAL_UNITS_VERSION = 5;

// 解答照合で修正した問題。保存済みデータ内の旧版も初期データの最新版に置き換える。
const CORRECTED_QUESTION_IDS = new Set([
  'q20_06',
  'q22_03',
  'q25_01',
  'q25_02',
  'q25_03',
  'q25_05',
  'q25_06',
  'q25_07',
  'q25_08',
  'q26_01',
  'q26_02',
  'q26_03',
  'q26_04',
  'q26_06',
  'q26_07',
  'q27_01',
  'q27_02',
  'q27_03',
  'q27_04',
  'q27_05',
  'q27_06',
  'q27_07',
  'q28_01',
  'q28_02',
  'q28_03',
  'q28_04',
  'q28_05',
  'q28_06',
]);

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full / unavailable: ignore
  }
}

/**
 * 初期データの誤り修正マップ（問題ID -> 正しい問題文）。
 * 保存済みデータにも自動で適用され、ユーザーが追加した単元には影響しない。
 */
const QUESTION_TEXT_FIXES: Record<string, string> = {
  q21_04: '次の国々を、世界の米の生産量が多い順に1位から並べ替えなさい。',
  q21_08: '世界の豚の飼育頭数が多い国を、1位から順に並べ替えなさい。',
  q22_04: '世界の漁獲量トップになった国を、時代の古い順に並べ替えなさい。',
  q24_04: '原油を加熱して分留する際、蒸留塔の上から順に取り出される石油製品を並べ替えなさい。',
  q24_08: '日本のLNG（液化天然ガス）の輸入相手国を、輸入割合が大きい順に1位から並べ替えなさい。',
};

function repairQuestionTexts(units: Unit[]): { units: Unit[]; changed: boolean } {
  let changed = false;
  const repaired = units.map((unit) => ({
    ...unit,
    questions: unit.questions.map((q) => {
      const fixed = QUESTION_TEXT_FIXES[q.id];
      if (fixed && q.questionText !== fixed) {
        changed = true;
        return { ...q, questionText: fixed };
      }
      return q;
    }),
  }));
  return { units: repaired, changed };
}

export const store = {
  getPlayerName(): string {
    return read<string>(KEYS.playerName, '');
  },
  setPlayerName(name: string) {
    write(KEYS.playerName, name);
  },
  getUnits(): Unit[] {
    const saved = read<Unit[] | null>(KEYS.units, null);
    if (saved && Array.isArray(saved) && saved.length > 0) {
      const repaired = repairQuestionTexts(saved);
      let units = repaired.units;
      let changed = repaired.changed;

      // 新しく追加された初期単元を、既存の保存データにも一度だけ取り込む。
      // バージョンを記録することで、後から削除した単元が復活しないようにする。
      const savedVersion = read<number>(KEYS.initialUnitsVersion, 0);
      if (savedVersion < INITIAL_UNITS_VERSION) {
        const correctedQuestions = new Map(
          initialUnits
            .flatMap((unit) => unit.questions)
            .filter((question) => CORRECTED_QUESTION_IDS.has(question.id))
            .map((question) => [question.id, question]),
        );
        units = units.map((unit) => ({
          ...unit,
          questions: unit.questions.map(
            (question) => correctedQuestions.get(question.id) ?? question,
          ),
        }));
        changed = true;

        const savedUnitIds = new Set(units.map((unit) => unit.unitId));
        const missingInitialUnits = initialUnits.filter(
          (unit) => !savedUnitIds.has(unit.unitId),
        );
        if (missingInitialUnits.length > 0) {
          units = [...units, ...missingInitialUnits];
          changed = true;
        }
        write(KEYS.initialUnitsVersion, INITIAL_UNITS_VERSION);
      }

      if (changed) write(KEYS.units, units);
      return units;
    }
    write(KEYS.initialUnitsVersion, INITIAL_UNITS_VERSION);
    return initialUnits;
  },
  setUnits(units: Unit[]) {
    write(KEYS.units, units);
  },
  resetUnits() {
    localStorage.removeItem(KEYS.units);
  },
  getProgress(): Record<string, UnitProgress> {
    return read<Record<string, UnitProgress>>(KEYS.progress, {});
  },
  setProgress(p: Record<string, UnitProgress>) {
    write(KEYS.progress, p);
  },
  getBadges(): string[] {
    return read<string[]>(KEYS.badges, []);
  },
  setBadges(b: string[]) {
    write(KEYS.badges, b);
  },
  getReviewWords(): ReviewWord[] {
    return read<ReviewWord[]>(KEYS.reviewWords, []);
  },
  setReviewWords(w: ReviewWord[]) {
    write(KEYS.reviewWords, w);
  },
};

/** studySheetText の {{重要語句}} を分解する */
export interface SheetSegment {
  text: string;
  isTerm: boolean;
  termIndex: number; // 用語の通し番号 (0-based)。通常テキストでは -1
}

export function parseSheet(text: string): SheetSegment[] {
  const segments: SheetSegment[] = [];
  const re = /\{\{(.+?)\}\}/g;
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      segments.push({ text: text.slice(last, m.index), isTerm: false, termIndex: -1 });
    }
    segments.push({ text: m[1], isTerm: true, termIndex: idx });
    idx += 1;
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    segments.push({ text: text.slice(last), isTerm: false, termIndex: -1 });
  }
  return segments;
}

export function sheetTerms(text: string): string[] {
  return parseSheet(text)
    .filter((s) => s.isTerm)
    .map((s) => s.text);
}

export function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 共有コード: JSON を UTF-8 Base64 にした文字列 */
export function encodeShareCode(data: unknown): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return 'CHIRI1-' + btoa(bin);
}

export function decodeShareCode(code: string): unknown {
  const trimmed = code.trim();
  const body = trimmed.startsWith('CHIRI1-') ? trimmed.slice('CHIRI1-'.length) : trimmed;
  const bin = atob(body);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

export function isValidUnit(u: unknown): u is Unit {
  if (typeof u !== 'object' || u === null) return false;
  const unit = u as Record<string, unknown>;
  return (
    typeof unit.unitId === 'string' &&
    typeof unit.unitTitle === 'string' &&
    typeof unit.studySheetText === 'string' &&
    Array.isArray(unit.questions)
  );
}

export function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
