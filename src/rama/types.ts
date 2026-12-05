export interface RamaFunction {
  id: string;
  expression: string;
  color: string;
  visible: boolean;
}

export interface RamaView {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export interface RamaEntry {
  id: string;
  expression: string;
  result: string;
  ok: boolean;
  at: number;
}

export interface RamaSheet {
  version: 1;
  vars: Record<string, number>;
  history: RamaEntry[];
  functions: RamaFunction[];
  view: RamaView;
  degrees: boolean;
}

export const CURVE_COLORS = ['#5B8CFF', '#FF5C38', '#5FE0A0', '#F5B23D'] as const;
