export interface OptionItem {
  id: string;
  text: string;
  explanation?: string;
}


export type ChartPanel =
  | {
      kind: 'bar';
      title: string;
      unit?: string;
      max?: number;
      items: { label: string; value: number; color?: string; valueLabel?: string }[];
    }
  | {
      kind: 'stacked';
      title: string;
      segments: { label: string; color: string }[];
      rows: { label: string; values: number[] }[];
    }
  | {
      kind: 'line';
      title: string;
      xLabels: string[];
      yUnit?: string;
      max?: number;
      min?: number;
      series: { label: string; color: string; values: number[] }[];
    }
  | {
      kind: 'scatter';
      title: string;
      xLabel: string;
      yLabel: string;
      xMax: number;
      yMax: number;
      points: { label: string; x: number; y: number; color?: string }[];
    }
  | { kind: 'table'; title: string; columns: string[]; rows: string[][] }
  | {
      kind: 'calendar';
      title: string;
      rows: {
        label: string;
        harvest: [number, number];
        sow: [number, number];
        sowLabel: string;
      }[];
    }
  | {
      kind: 'flow';
      title: string;
      flows: { from: string; to: string; label?: string; width?: number }[];
    }
  | {
      kind: 'groups';
      title: string;
      groups: { label: string; places: string[] }[];
    };

export interface QuestionChart {
  title?: string;
  note?: string;
  panels: ChartPanel[];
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
  chart?: QuestionChart;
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
