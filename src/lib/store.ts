import type { ReviewWord, Unit, UnitProgress } from '../types';
import { initialUnits } from '../data/initialUnits';

const KEYS = {
  playerName: 'chiri.playerName',
  units: 'chiri.units',
  progress: 'chiri.progress',
  badges: 'chiri.badges',
  reviewWords: 'chiri.reviewWords',
} as const;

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

export const store = {
  getPlayerName(): string {
    return read<string>(KEYS.playerName, '');
  },
  setPlayerName(name: string) {
    write(KEYS.playerName, name);
  },
  getUnits(): Unit[] {
    const saved = read<Unit[] | null>(KEYS.units, null);
    if (saved && Array.isArray(saved) && saved.length > 0) return saved;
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
