import type {
  ColumnProfileStats,
  ColumnSchema,
  DataRow,
  Dataset,
  SegmentCount,
} from '../types/dataset';
import {
  computeColumnProfilesDetailed,
  computeSegmentCountsFromData,
  parseDelimitedString,
} from '../utils/tabular';

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Explicitly labeled demonstration sample dataset: retail_sales_2025.csv
 */
function buildRetailSalesDataset(): Dataset {
  const rand = seededRandom(20250410);
  const regionDistribution: Array<{ region: string; count: number; baseSales: number; baseDisc: number }> = [
    { region: 'North', count: 492, baseSales: 485, baseDisc: 0.11 },
    { region: 'West', count: 388, baseSales: 420, baseDisc: 0.14 },
    { region: 'South', count: 310, baseSales: 355, baseDisc: 0.18 },
    { region: 'East', count: 230, baseSales: 310, baseDisc: 0.21 },
  ];

  const categories = ['Apparel', 'Home & Living', 'Electronics', 'Accessories', 'Beauty'];
  const rows: DataRow[] = [];

  let idx = 0;
  for (const reg of regionDistribution) {
    for (let i = 0; i < reg.count; i++) {
      idx += 1;
      const month = String((idx % 12) + 1).padStart(2, '0');
      const day = String(((idx * 7) % 28) + 1).padStart(2, '0');
      const quantity = Math.max(1, Math.min(18, Math.round(1 + rand() * 8)));
      const sales = Number((reg.baseSales * (0.45 + rand() * 1.35) + quantity * 18).toFixed(2));
      const discount = Number(Math.min(0.45, Math.max(0, reg.baseDisc + (rand() - 0.45) * 0.22)).toFixed(2));
      const category = categories[Math.floor(rand() * categories.length)];

      rows.push({
        Customer_ID: `CUST-${String(10000 + idx)}`,
        Order_Date: `2025-${month}-${day}`,
        Region: reg.region,
        Category: category,
        Sales: sales,
        Quantity: quantity,
        Discount: discount,
      });
    }
  }

  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const temp = rows[i];
    rows[i] = rows[j];
    rows[j] = temp;
  }

  const salesMissingIndices = [24, 198, 412, 705, 980, 1290];
  for (const mIdx of salesMissingIndices) {
    rows[mIdx].Sales = null;
  }

  const discountMissingIndices = [15, 88, 164, 290, 410, 522, 680, 811, 945, 1082, 1210, 1365];
  for (const dIdx of discountMissingIndices) {
    rows[dIdx].Discount = null;
  }

  const columns: ColumnSchema[] = [
    { name: 'Sales', type: 'numeric', tone: 'teal' },
    { name: 'Quantity', type: 'numeric', tone: 'coral' },
    { name: 'Discount', type: 'numeric', tone: 'amber' },
    { name: 'Region', type: 'categorical', tone: 'sage' },
    { name: 'Category', type: 'categorical', tone: 'coral' },
    { name: 'Order_Date', type: 'datetime', tone: 'amber' },
    { name: 'Customer_ID', type: 'identifier', tone: 'sage' },
  ];

  return {
    id: 'retail_sales_2025',
    fileName: 'retail_sales_2025.csv',
    description: 'Demonstration sample dataset: omnichannel retail transactions across regions and categories.',
    sourceKind: 'demo_sample',
    columns,
    rows,
    originalRows: rows.map((r) => ({ ...r })),
    segmentColumn: 'Region',
    primaryMetricColumn: 'Sales',
    idColumn: 'Customer_ID',
    cleaningHistory: [],
  };
}

function buildSaasSubscriptionsDataset(): Dataset {
  const rand = seededRandom(884210);
  const regionDist = [
    { region: 'North America', count: 360, baseMrr: 1450, baseDisc: 0.08 },
    { region: 'Europe', count: 255, baseMrr: 1180, baseDisc: 0.12 },
    { region: 'Asia-Pacific', count: 165, baseMrr: 940, baseDisc: 0.16 },
    { region: 'Latin America', count: 80, baseMrr: 680, baseDisc: 0.22 },
  ];
  const plans = ['Enterprise', 'Growth', 'Pro', 'Starter'];
  const rows: DataRow[] = [];

  let idx = 0;
  for (const reg of regionDist) {
    for (let i = 0; i < reg.count; i++) {
      idx += 1;
      const month = String((idx % 12) + 1).padStart(2, '0');
      const day = String(((idx * 5) % 28) + 1).padStart(2, '0');
      const seats = Math.max(2, Math.round(3 + rand() * 35));
      const mrr = Number((reg.baseMrr * (0.5 + rand() * 1.2) + seats * 22).toFixed(2));
      const discount = Number(Math.min(0.4, Math.max(0, reg.baseDisc + (rand() - 0.5) * 0.18)).toFixed(2));

      rows.push({
        Account_ID: `ACCT-${String(4000 + idx)}`,
        Renewal_Date: `2025-${month}-${day}`,
        Region: reg.region,
        Plan_Tier: plans[Math.floor(rand() * plans.length)],
        MRR: mrr,
        Seats: seats,
        Discount: discount,
      });
    }
  }

  for (let i = 0; i < 5; i++) rows[i * 140 + 12].MRR = null;
  for (let i = 0; i < 8; i++) rows[i * 95 + 20].Discount = null;

  return {
    id: 'saas_subscriptions_q4',
    fileName: 'saas_subscriptions_q4.csv',
    description: 'Demonstration sample dataset: B2B subscription accounts across recurring revenue and seat tiers.',
    sourceKind: 'demo_sample',
    columns: [
      { name: 'MRR', type: 'numeric', tone: 'teal' },
      { name: 'Seats', type: 'numeric', tone: 'coral' },
      { name: 'Discount', type: 'numeric', tone: 'amber' },
      { name: 'Region', type: 'categorical', tone: 'sage' },
      { name: 'Plan_Tier', type: 'categorical', tone: 'coral' },
      { name: 'Renewal_Date', type: 'datetime', tone: 'amber' },
      { name: 'Account_ID', type: 'identifier', tone: 'sage' },
    ],
    rows,
    originalRows: rows.map((r) => ({ ...r })),
    segmentColumn: 'Region',
    primaryMetricColumn: 'MRR',
    idColumn: 'Account_ID',
    cleaningHistory: [],
  };
}

function buildStudentPerformanceDataset(): Dataset {
  const rand = seededRandom(551923);
  const subjects = [
    { subject: 'Mathematics', count: 140, baseScore: 76 },
    { subject: 'Data Science', count: 140, baseScore: 81 },
    { subject: 'Algorithms', count: 120, baseScore: 73 },
    { subject: 'Databases', count: 120, baseScore: 79 },
  ];
  const cohorts = ['Cohort A', 'Cohort B', 'Cohort C'];
  const rows: DataRow[] = [];

  let idx = 0;
  for (const sub of subjects) {
    for (let i = 0; i < sub.count; i++) {
      idx += 1;
      const attendance = Number(Math.min(100, Math.max(52, 68 + rand() * 30)).toFixed(1));
      const marks = Number(Math.min(100, Math.max(35, sub.baseScore + (attendance - 80) * 0.45 + (rand() - 0.5) * 22)).toFixed(1));
      const studyHours = Number(Math.max(1, Math.min(28, 6 + rand() * 16)).toFixed(1));

      rows.push({
        Student_ID: `00${String(1000 + idx)}`,
        Exam_Date: `2025-05-${String((idx % 28) + 1).padStart(2, '0')}`,
        Subject: sub.subject,
        Cohort: cohorts[idx % cohorts.length],
        Marks: marks,
        Attendance_Pct: attendance,
        Weekly_Study_Hours: studyHours,
      });
    }
  }

  rows[11].Marks = null;
  rows[87].Attendance_Pct = null;

  return {
    id: 'student_performance_demo',
    fileName: 'student_performance_demo.csv',
    description: 'Demonstration sample dataset: student assessment marks, attendance, and subject cohorts.',
    sourceKind: 'demo_sample',
    columns: [
      { name: 'Marks', type: 'numeric', tone: 'teal' },
      { name: 'Attendance_Pct', type: 'numeric', tone: 'coral' },
      { name: 'Weekly_Study_Hours', type: 'numeric', tone: 'amber' },
      { name: 'Subject', type: 'categorical', tone: 'sage' },
      { name: 'Cohort', type: 'categorical', tone: 'coral' },
      { name: 'Exam_Date', type: 'datetime', tone: 'amber' },
      { name: 'Student_ID', type: 'identifier', tone: 'sage' },
    ],
    rows,
    originalRows: rows.map((r) => ({ ...r })),
    segmentColumn: 'Subject',
    primaryMetricColumn: 'Marks',
    idColumn: 'Student_ID',
    cleaningHistory: [],
  };
}

export const SAMPLE_DATASETS: Dataset[] = [
  buildRetailSalesDataset(),
  buildSaasSubscriptionsDataset(),
  buildStudentPerformanceDataset(),
];

export function filterRowsBySegment(dataset: Dataset, activeSegment: string): DataRow[] {
  if (activeSegment === 'All' || !dataset.segmentColumn) {
    return dataset.rows;
  }
  return dataset.rows.filter((row) => String(row[dataset.segmentColumn] ?? '') === activeSegment);
}

export function computeColumnProfiles(dataset: Dataset, rowsSubset?: DataRow[]): ColumnProfileStats[] {
  return computeColumnProfilesDetailed(dataset, rowsSubset);
}

export function computeSegmentCounts(dataset: Dataset): SegmentCount[] {
  return computeSegmentCountsFromData(dataset);
}

export function parseCSVString(csvText: string, fileName: string): Dataset {
  return parseDelimitedString(csvText, fileName, ',');
}
