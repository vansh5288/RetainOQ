export type NavTab = 'overview' | 'import' | 'predictions' | 'performance';

export type ColumnType = 'numeric' | 'categorical' | 'datetime' | 'identifier';

export type AccentTone = 'teal' | 'coral' | 'amber' | 'sage';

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
  uniqueCount?: number;
  topValue?: string;
}

export interface SegmentCount {
  label: string;
  count: number;
  tone: AccentTone;
  avgValue: number;
  churnRate: number;
}

export interface Dataset {
  id: string;
  fileName: string;
  description: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  segmentColumn: string;
  primaryMetricColumn: string;
  idColumn: string;
}

export interface ChurnPredictionRow {
  rowId: string;
  customerId: string;
  segment: string;
  salesValue: number;
  quantityValue: number;
  discountValue: number;
  churnProbability: number;
  riskTier: 'High' | 'Medium' | 'Low';
  topDriver: string;
  recommendedAction: string;
  retentionLiftPotential: number;
}

export interface FeatureImportanceItem {
  feature: string;
  importance: number;
  direction: 'Increases churn' | 'Reduces churn';
  tone: AccentTone;
}

export interface ConfusionMatrixCounts {
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
}

export interface ModelMetricsSummary {
  modelName: string;
  aucRoc: number;
  precision: number;
  recall: number;
  f1Score: number;
  accuracy: number;
  calibrationError: number;
  confusionMatrix: ConfusionMatrixCounts;
  rocCurve: Array<{ fpr: number; tpr: number }>;
  featureImportance: FeatureImportanceItem[];
}
