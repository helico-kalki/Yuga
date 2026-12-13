export interface MathFunction {
  id: string;
  expression: string;
  color: string;
  visible: boolean;
}

export interface MathView {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export interface MathEntry {
  id: string;
  expression: string;
  result: string;
  ok: boolean;
  at: number;
}

export interface MathSheet {
  version: 1;
  vars: Record<string, number>;
  history: MathEntry[];
  functions: MathFunction[];
  view: MathView;
  degrees: boolean;
}

export const CURVE_COLORS = ['#5B8CFF', '#FF5C38', '#5FE0A0', '#F5B23D'] as const;
