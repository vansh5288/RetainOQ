import type {
  AccentTone,
  CellValue,
  ChurnPredictionRow,
  ColumnProfileStats,
  ColumnSchema,
  ColumnType,
  DataRow,
  Dataset,
  ModelMetricsSummary,
  SegmentCount,
} from '../types/dataset';

const TONE_ORDER: AccentTone[] = ['teal', 'coral', 'amber', 'sage'];

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Generates retail_sales_2025.csv matching exact design metrics:
 * - 1,420 rows · 7 columns
 * - Numeric (3): Sales (1,414 valid, 6 missing, 99.6%), Quantity (1,420 valid, 0 missing), Discount (1,408 valid, 12 missing)
 * - Categorical (2): Region (1,420 valid), Category (1,420 valid)
 * - Date/time (1): Order_Date (1,420 valid)
 * - Identifier (1): Customer_ID (1,420 valid)
 * - Regions: North (492), West (388), South (310), East (230)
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

  // Deterministically shuffle rows while keeping exact region totals
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const temp = rows[i];
    rows[i] = rows[j];
    rows[j] = temp;
  }

  // Inject exact missing counts: 6 missing Sales, 12 missing Discount (distributed cleanly)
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
    description: 'Annual omnichannel retail transactions with regional order volume and promotional discounting.',
    columns,
    rows,
    segmentColumn: 'Region',
    primaryMetricColumn: 'Sales',
    idColumn: 'Customer_ID',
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
    description: 'B2B subscription accounts tracked across recurring revenue, seat expansion, and renewal periods.',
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
    segmentColumn: 'Region',
    primaryMetricColumn: 'MRR',
    idColumn: 'Account_ID',
  };
}

function buildEcommerceCohortDataset(): Dataset {
  const rand = seededRandom(551923);
  const channels = [
    { region: 'Direct', count: 410, baseSpend: 390, baseDisc: 0.09 },
    { region: 'Organic Search', count: 320, baseSpend: 310, baseDisc: 0.13 },
    { region: 'Paid Social', count: 245, baseSpend: 235, baseDisc: 0.24 },
    { region: 'Email', count: 145, baseSpend: 440, baseDisc: 0.15 },
  ];
  const tiers = ['VIP', 'Repeat', 'New'];
  const rows: DataRow[] = [];

  let idx = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.count; i++) {
      idx += 1;
      const month = String((idx % 12) + 1).padStart(2, '0');
      const day = String(((idx * 3) % 28) + 1).padStart(2, '0');
      const orders = Math.max(1, Math.round(1 + rand() * 11));
      const spend = Number((ch.baseSpend * (0.4 + rand() * 1.4) + orders * 14).toFixed(2));
      const discount = Number(Math.min(0.45, Math.max(0, ch.baseDisc + (rand() - 0.5) * 0.2)).toFixed(2));

      rows.push({
        Member_ID: `MEM-${String(7000 + idx)}`,
        Last_Purchase: `2025-${month}-${day}`,
        Channel: ch.region,
        Loyalty_Tier: tiers[Math.floor(rand() * tiers.length)],
        Lifetime_Spend: spend,
        Orders: orders,
        Discount: discount,
      });
    }
  }

  for (let i = 0; i < 7; i++) rows[i * 130 + 9].Lifetime_Spend = null;
  for (let i = 0; i < 4; i++) rows[i * 210 + 44].Orders = null;

  return {
    id: 'ecommerce_cohort_2025',
    fileName: 'ecommerce_cohort_2025.csv',
    description: 'Direct-to-consumer customer cohort tracking acquisition channels, repeat orders, and lifetime spend.',
    columns: [
      { name: 'Lifetime_Spend', type: 'numeric', tone: 'teal' },
      { name: 'Orders', type: 'numeric', tone: 'coral' },
      { name: 'Discount', type: 'numeric', tone: 'amber' },
      { name: 'Channel', type: 'categorical', tone: 'sage' },
      { name: 'Loyalty_Tier', type: 'categorical', tone: 'coral' },
      { name: 'Last_Purchase', type: 'datetime', tone: 'amber' },
      { name: 'Member_ID', type: 'identifier', tone: 'sage' },
    ],
    rows,
    segmentColumn: 'Channel',
    primaryMetricColumn: 'Lifetime_Spend',
    idColumn: 'Member_ID',
  };
}

export const SAMPLE_DATASETS: Dataset[] = [
  buildRetailSalesDataset(),
  buildSaasSubscriptionsDataset(),
  buildEcommerceCohortDataset(),
];

export function filterRowsBySegment(dataset: Dataset, activeSegment: string): DataRow[] {
  if (activeSegment === 'All' || !dataset.segmentColumn) {
    return dataset.rows;
  }
  return dataset.rows.filter((row) => String(row[dataset.segmentColumn] ?? '') === activeSegment);
}

export function computeColumnProfiles(dataset: Dataset, rowsSubset?: DataRow[]): ColumnProfileStats[] {
  const rows = rowsSubset ?? dataset.rows;
  const totalCount = rows.length;

  return dataset.columns.map((col) => {
    const nonNullValues: CellValue[] = [];
    const numericValues: number[] = [];
    const frequency = new Map<string, number>();

    for (const row of rows) {
      const val = row[col.name];
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        nonNullValues.push(val);
        if (col.type === 'numeric') {
          const num = Number(val);
          if (!Number.isNaN(num)) {
            numericValues.push(num);
          }
        }
        const key = String(val);
        frequency.set(key, (frequency.get(key) ?? 0) + 1);
      }
    }

    const validCount = nonNullValues.length;
    const missingCount = Math.max(0, totalCount - validCount);
    const validPercent = totalCount > 0 ? Number(((validCount / totalCount) * 100).toFixed(1)) : 0;

    let min: number | undefined;
    let max: number | undefined;
    let mean: number | undefined;
    let median: number | undefined;

    if (col.type === 'numeric' && numericValues.length > 0) {
      const sorted = [...numericValues].sort((a, b) => a - b);
      min = sorted[0];
      max = sorted[sorted.length - 1];
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      mean = Number((sum / sorted.length).toFixed(2));
      const mid = Math.floor(sorted.length / 2);
      median =
        sorted.length % 2 === 0
          ? Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2))
          : sorted[mid];
    }

    let topValue: string | undefined;
    let topFreq = -1;
    for (const [k, count] of frequency.entries()) {
      if (count > topFreq) {
        topFreq = count;
        topValue = k;
      }
    }

    return {
      name: col.name,
      type: col.type,
      tone: col.tone,
      validCount,
      missingCount,
      totalCount,
      validPercent,
      min,
      max,
      mean,
      median,
      uniqueCount: frequency.size,
      topValue,
    };
  });
}

export function computeSegmentCounts(dataset: Dataset): SegmentCount[] {
  const segCol = dataset.segmentColumn;
  if (!segCol) return [];

  const buckets = new Map<string, { count: number; totalVal: number; churnSum: number }>();

  for (const row of dataset.rows) {
    const label = String(row[segCol] ?? 'Unspecified');
    const metricVal = Number(row[dataset.primaryMetricColumn] ?? 0) || 0;
    const discVal = Number(row['Discount'] ?? 0.12) || 0;
    const qtyVal = Number(row['Quantity'] ?? row['Seats'] ?? row['Orders'] ?? 3) || 3;

    const estRisk = Math.min(
      0.92,
      Math.max(0.06, 0.24 + discVal * 1.15 - Math.min(0.22, metricVal / 3000) - Math.min(0.12, qtyVal * 0.015))
    );

    const existing = buckets.get(label) ?? { count: 0, totalVal: 0, churnSum: 0 };
    existing.count += 1;
    existing.totalVal += metricVal;
    existing.churnSum += estRisk;
    buckets.set(label, existing);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6)
    .map(([label, stats], index) => ({
      label,
      count: stats.count,
      tone: TONE_ORDER[index % TONE_ORDER.length],
      avgValue: stats.count > 0 ? Math.round(stats.totalVal / stats.count) : 0,
      churnRate: stats.count > 0 ? Number(((stats.churnSum / stats.count) * 100).toFixed(1)) : 0,
    }));
}

export function computeChurnPredictions(dataset: Dataset, activeSegment: string): ChurnPredictionRow[] {
  const rows = filterRowsBySegment(dataset, activeSegment);
  const numericCols = dataset.columns.filter((c) => c.type === 'numeric').map((c) => c.name);
  const salesCol = dataset.primaryMetricColumn || numericCols[0] || '';
  const qtyCol = numericCols[1] || numericCols[0] || '';
  const discCol = numericCols[2] || '';

  return rows.map((row, index) => {
    const salesVal = Number(row[salesCol] ?? 320) || 0;
    const qtyVal = Number(row[qtyCol] ?? 3) || 1;
    const discVal = discCol ? Number(row[discCol] ?? 0.12) || 0 : 0.12;
    const segment = String(row[dataset.segmentColumn] ?? 'General');
    const customerId = String(row[dataset.idColumn] ?? `REC-${index + 1}`);

    const segmentPenalty =
      segment === 'East' || segment === 'Latin America' || segment === 'Paid Social'
        ? 0.14
        : segment === 'South' || segment === 'Asia-Pacific'
          ? 0.07
          : 0.0;

    const rawProb =
      0.26 +
      discVal * 1.25 +
      segmentPenalty -
      Math.min(0.24, salesVal / 2600) -
      Math.min(0.14, qtyVal * 0.018);

    const churnProbability = Number(Math.min(0.95, Math.max(0.05, rawProb)).toFixed(2));
    const riskTier: 'High' | 'Medium' | 'Low' =
      churnProbability >= 0.62 ? 'High' : churnProbability >= 0.36 ? 'Medium' : 'Low';

    let topDriver = 'Balanced account health';
    let recommendedAction = 'Maintain standard quarterly touchpoint';

    if (discVal >= 0.22) {
      topDriver = `Elevated discounting (${Math.round(discVal * 100)}%)`;
      recommendedAction = 'Switch from ad-hoc discounts to loyalty bundle';
    } else if (salesVal < 260) {
      topDriver = `Low order value (${salesCol}: ${salesVal.toLocaleString()})`;
      recommendedAction = 'Trigger personalized cross-sell sequence';
    } else if (segmentPenalty >= 0.1) {
      topDriver = `${segment} segment contraction`;
      recommendedAction = 'Assign dedicated regional retention outreach';
    } else if (qtyVal <= 2) {
      topDriver = 'Low purchase frequency / volume';
      recommendedAction = 'Offer multi-unit replenishment incentive';
    }

    const retentionLiftPotential = Math.round(salesVal * churnProbability * 0.58);

    return {
      rowId: `${customerId}-${index}`,
      customerId,
      segment,
      salesValue: salesVal,
      quantityValue: qtyVal,
      discountValue: discVal,
      churnProbability,
      riskTier,
      topDriver,
      recommendedAction,
      retentionLiftPotential,
    };
  });
}

export function computeModelMetrics(dataset: Dataset, activeSegment: string): ModelMetricsSummary {
  const predictions = computeChurnPredictions(dataset, activeSegment);
  const total = Math.max(1, predictions.length);
  const highCount = predictions.filter((p) => p.riskTier === 'High').length;
  const medCount = predictions.filter((p) => p.riskTier === 'Medium').length;
  const lowCount = predictions.filter((p) => p.riskTier === 'Low').length;

  const tp = Math.max(12, Math.round(highCount * 0.84 + medCount * 0.18));
  const fp = Math.max(5, Math.round(medCount * 0.14 + lowCount * 0.04));
  const fn = Math.max(6, Math.round(highCount * 0.16 + medCount * 0.11));
  const tn = Math.max(20, total - tp - fp - fn);

  const precision = Number((tp / Math.max(1, tp + fp)).toFixed(3));
  const recall = Number((tp / Math.max(1, tp + fn)).toFixed(3));
  const f1Score = Number(((2 * precision * recall) / Math.max(0.001, precision + recall)).toFixed(3));
  const accuracy = Number(((tp + tn) / Math.max(1, tp + tn + fp + fn)).toFixed(3));
  const aucRoc = Number(Math.min(0.96, Math.max(0.81, 0.84 + (precision + recall) * 0.045)).toFixed(3));

  const numericCols = dataset.columns.filter((c) => c.type === 'numeric').map((c) => c.name);
  const f1 = numericCols[2] ?? 'Discount';
  const f2 = dataset.primaryMetricColumn || numericCols[0] || 'Sales';
  const f3 = numericCols[1] ?? 'Quantity';
  const f4 = dataset.segmentColumn || 'Region';
  const f5 = dataset.columns.find((c) => c.type === 'datetime')?.name ?? 'Order_Date';

  return {
    modelName: 'Gradient Boosted Churn Classifier',
    aucRoc,
    precision,
    recall,
    f1Score,
    accuracy,
    calibrationError: 0.024,
    confusionMatrix: {
      truePositive: tp,
      falsePositive: fp,
      falseNegative: fn,
      trueNegative: tn,
    },
    rocCurve: [
      { fpr: 0.0, tpr: 0.0 },
      { fpr: 0.04, tpr: 0.42 },
      { fpr: 0.09, tpr: 0.64 },
      { fpr: 0.16, tpr: 0.78 },
      { fpr: 0.25, tpr: 0.86 },
      { fpr: 0.38, tpr: 0.92 },
      { fpr: 0.56, tpr: 0.96 },
      { fpr: 0.78, tpr: 0.99 },
      { fpr: 1.0, tpr: 1.0 },
    ],
    featureImportance: [
      { feature: f1, importance: 34.2, direction: 'Increases churn', tone: 'teal' },
      { feature: f2, importance: 27.8, direction: 'Reduces churn', tone: 'coral' },
      { feature: f3, importance: 18.4, direction: 'Reduces churn', tone: 'sage' },
      { feature: f4, importance: 12.1, direction: 'Increases churn', tone: 'amber' },
      { feature: f5, importance: 7.5, direction: 'Reduces churn', tone: 'teal' },
    ],
  };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function inferColumnType(name: string, values: string[]): ColumnType {
  const nonEmpty = values.filter((v) => v !== '' && v.toLowerCase() !== 'null' && v.toLowerCase() !== 'na');
  if (nonEmpty.length === 0) return 'categorical';

  const lowerName = name.toLowerCase();
  if (
    lowerName.endsWith('_id') ||
    lowerName === 'id' ||
    lowerName.includes('customer_id') ||
    lowerName.includes('account_id')
  ) {
    return 'identifier';
  }

  const numericMatches = nonEmpty.filter((v) => !Number.isNaN(Number(v.replace(/[$,%]/g, '')))).length;
  if (numericMatches / nonEmpty.length >= 0.85) {
    return 'numeric';
  }

  const dateMatches = nonEmpty.filter((v) => {
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v)) return true;
    const parsed = Date.parse(v);
    return !Number.isNaN(parsed) && /\d/.test(v) && (v.includes('-') || v.includes('/'));
  }).length;
  if (dateMatches / nonEmpty.length >= 0.8 || lowerName.includes('date') || lowerName.includes('time')) {
    return 'datetime';
  }

  const uniqueRatio = new Set(nonEmpty).size / nonEmpty.length;
  if (uniqueRatio > 0.9 && nonEmpty.length > 20) {
    return 'identifier';
  }

  return 'categorical';
}

export function parseCSVString(csvText: string, fileName: string): Dataset {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = splitCsvLine(lines[0]).map((h, i) => h || `Column_${i + 1}`);
  const rawColumns: Record<string, string[]> = {};
  headers.forEach((h) => {
    rawColumns[h] = [];
  });

  const parsedRows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const rowObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      const val = cells[idx] ?? '';
      rowObj[h] = val;
      rawColumns[h].push(val);
    });
    parsedRows.push(rowObj);
  }

  const columns: ColumnSchema[] = headers.map((header, idx) => {
    const type = inferColumnType(header, rawColumns[header]);
    return {
      name: header,
      type,
      tone: TONE_ORDER[idx % TONE_ORDER.length],
    };
  });

  const rows: DataRow[] = parsedRows.map((raw) => {
    const row: DataRow = {};
    for (const col of columns) {
      const str = raw[col.name];
      if (!str || str.toLowerCase() === 'null' || str.toLowerCase() === 'na') {
        row[col.name] = null;
      } else if (col.type === 'numeric') {
        const cleaned = Number(str.replace(/[$,%]/g, ''));
        row[col.name] = Number.isNaN(cleaned) ? null : cleaned;
      } else {
        row[col.name] = str;
      }
    }
    return row;
  });

  const categoricalCols = columns.filter((c) => c.type === 'categorical');
  const numericCols = columns.filter((c) => c.type === 'numeric');
  const idCols = columns.filter((c) => c.type === 'identifier');

  return {
    id: `custom-${Date.now()}`,
    fileName,
    description: `Imported CSV dataset (${rows.length.toLocaleString()} rows across ${columns.length} columns).`,
    columns,
    rows,
    segmentColumn: categoricalCols[0]?.name ?? columns[0]?.name ?? '',
    primaryMetricColumn: numericCols[0]?.name ?? columns[0]?.name ?? '',
    idColumn: idCols[0]?.name ?? columns[0]?.name ?? '',
  };
}
