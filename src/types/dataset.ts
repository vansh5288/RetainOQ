export type NavTab =
  | 'overview'
  | 'import'
  | 'quality'
  | 'predictions'
  | 'explorer'
  | 'performance'
  | 'explainability'
  | 'insights'
  | 'reports';

export type ColumnType = 'numeric' | 'categorical' | 'datetime' | 'identifier';

export type AccentTone = 'teal' | 'coral' | 'amber' | 'sage';

export type DatasetSourceKind =
  | 'live_telco_api'
  | 'uploaded_telco_scored'
  | 'uploaded_general'
  | 'demo_sample';

export interface ColumnSchema {
  name: string;
  type: ColumnType;
  tone: AccentTone;
}

export type CellValue = string | number | null;

export type DataRow = Record<string, CellValue>;

export interface ColumnProfileStats {
  name: string;
  type: ColumnType;
  tone: AccentTone;
  validCount: number;
  missingCount: number;
  totalCount: number;
  validPercent: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  q1?: number;
  q3?: number;
  iqr?: number;
  outlierCount?: number;
  uniqueCount?: number;
  topValue?: string;
}

export interface SegmentCount {
  label: string;
  count: number;
  tone: AccentTone;
  avgValue: number;
  churnRate?: number | null;
}

export interface CleaningLogEntry {
  id: string;
  action: string;
  timestamp: string;
  rowsAffected: number;
}

export interface Dataset {
  id: string;
  fileName: string;
  description: string;
  sourceKind: DatasetSourceKind;
  columns: ColumnSchema[];
  rows: DataRow[];
  originalRows?: DataRow[];
  segmentColumn: string;
  primaryMetricColumn: string;
  idColumn: string;
  cleaningHistory?: CleaningLogEntry[];
  sheetName?: string;
}

export interface ChurnPredictionRow {
  rowId: string;
  customerId: string;
  segment: string;
  salesValue: number;
  quantityValue: number;
  churnProbability: number;
  riskTier: 'High' | 'Medium' | 'Low';
  topDriver: string;
  recommendedAction: string;
  historicalChurn?: boolean | null;
}

export interface CorrelationMatrix {
  columns: string[];
  matrix: number[][];
}

export interface DataQualitySummary {
  totalRows: number;
  totalColumns: number;
  totalCells: number;
  missingCells: number;
  completenessPercent: number;
  duplicateRowCount: number;
  totalOutliers: number;
  columnProfiles: ColumnProfileStats[];
  correlation: CorrelationMatrix;
}
