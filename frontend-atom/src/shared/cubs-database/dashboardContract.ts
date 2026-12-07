export const DASHBOARD_COLUMNS = { desktop: 12, tablet: 6 } as const;
export const DASHBOARD_MAX_WIDGETS = 8;
export const DASHBOARD_MAX_POINTS = 50;
export const DASHBOARD_RECORD_LIMIT = 25;
export const DASHBOARD_AGGREGATIONS = ['rows', 'count', 'sum', 'average', 'median', 'min', 'max'] as const;
export type DashboardAggregation = typeof DASHBOARD_AGGREGATIONS[number];
export const DASHBOARD_ARITHMETIC = ['+', '-', '*', '/'] as const;
export type DashboardOperator = typeof DASHBOARD_ARITHMETIC[number];
export const DASHBOARD_MAX_VARIABLES = 20;

export type DashboardVariable = { id: string; name: string } & (
  | { kind: 'aggregate'; operation: DashboardAggregation; columnId?: string }
  | { kind: 'arithmetic'; leftId: string; operator: DashboardOperator; rightId: string }
);

export interface DashboardClause {
  columnId: string;
  condition: 'equals' | 'contains' | 'greaterThan' | 'lessThan' | 'between' | 'isNotEmpty';
  values: string[];
}

export type DashboardComparison =
  | { kind: 'segments'; current: DashboardClause[]; baseline: DashboardClause[] }
  | { kind: 'period'; columnId: string; from: string; to: string }
  | { kind: 'column'; columnId: string };

interface WidgetBase {
  id: string;
  title: string;
  conditions: DashboardClause[];
  comparison?: DashboardComparison;
}

export type DashboardWidget = WidgetBase & (
  | { kind: 'metric'; display: 'indicator' | 'bar' | 'line'; operation: DashboardAggregation | 'variable'; columnId?: string; groupBy?: string;
      variableId?: string; rowCalculation?: { leftColumnId: string; operator: DashboardOperator; rightColumnId: string } }
  | { kind: 'records' | 'first'; fields: string[]; sort: { columnId: string; direction: 'asc' | 'desc' } }
);

export interface DashboardPosition { i: string; x: number; y: number; w: number; h: number }
export interface DashboardConfig {
  version: 1;
  revision: number;
  timeZone: string;
  widgets: DashboardWidget[];
  variables?: DashboardVariable[];
  layouts: Record<keyof typeof DASHBOARD_COLUMNS, DashboardPosition[]>;
}

export type DashboardScalar = string | number | boolean | string[] | null;
export interface DashboardRecord { id: string; title: string | null; values: Record<string, DashboardScalar> }
export interface DashboardPoint { label: string; value: number | null; baseline?: number | null; baselineLabel?: string }
export interface DashboardRecords { rows: DashboardRecord[]; total: number; page: number }
export type DashboardWidgetResult =
  | { kind: 'unavailable'; message: string }
  | { kind: 'metric'; value: number | null; baseline?: number | null; points: DashboardPoint[]; truncated?: boolean }
  | { kind: 'records'; current: DashboardRecords; baseline?: DashboardRecords };

export interface DashboardQuery {
  pages?: Record<string, { current?: number; baseline?: number }>;
  preview?: { widget: DashboardWidget; variables: DashboardVariable[] };
}

export interface DashboardResult {
  revision: number;
  widgets: Record<string, DashboardWidgetResult>;
  dependencies: string[];
}

export function emptyDashboard(timeZone = 'America/Sao_Paulo'): DashboardConfig {
  return { version: 1, revision: 0, timeZone, widgets: [], layouts: { desktop: [], tablet: [] } };
}
