export interface OptionItem {
  id: string;
  text: string;
  explanation?: string;
}

export interface Question {
  id: string;
  type: 'multiple_choice' | 'ordering';
  questionText: string;
  imageUrl?: string;
  correctOptionId?: string;
  correctOrder?: string[];
  options: OptionItem[];
  explanation?: string;
}

export interface Unit {
  unitId: string;
  unitTitle: string;
  badgeTitle: string;
  studySheetText: string;
  questions: Question[];
}

export interface UnitProgress {
  answered: number;
  correct: number;
  completedRuns: number;
  bestAccuracy: number;
}

export interface ReviewWord {
  unitId: string;
  word: string;
}

export type Screen =
  | { name: 'home' }
  | { name: 'redsheet'; unitId: string }
  | { name: 'solo'; unitId: string }
  | { name: 'cloze'; unitId: string }
  | { name: 'lobby' }
  | { name: 'manager' };

export interface BattleQuestionResult {
  question: Question;
  playerOptionId: string | null;
  playerCorrect: boolean;
  playerPoints: number;
  botOptionId: string | null;
  botCorrect: boolean;
  botPoints: number;
  timedOut: boolean;
}
