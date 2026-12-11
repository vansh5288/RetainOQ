import type {
  AccentTone,
  CellValue,
  ColumnProfileStats,
  ColumnSchema,
  ColumnType,
  CorrelationMatrix,
  DataQualitySummary,
  DataRow,
  Dataset,
  SegmentCount,
} from '../types/dataset';

export const TONE_ORDER: AccentTone[] = ['teal', 'coral', 'amber', 'sage'];

export const TELCO_REQUIRED_FEATURES = [
  'SeniorCitizen',
  'tenure',
  'MonthlyCharges',
  'TotalCharges',
  'gender',
  'Partner',
  'Dependents',
  'PhoneService',
  'MultipleLines',
  'InternetService',
  'OnlineSecurity',
  'OnlineBackup',
  'DeviceProtection',
  'TechSupport',
  'StreamingTV',
  'StreamingMovies',
  'Contract',
  'PaperlessBilling',
  'PaymentMethod',
] as const;

export function splitDelimitedLine(line: string, delimiter: string): string[] {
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
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function hasLeadingZeroCode(val: string): boolean {
  return /^0\d+$/.test(val.trim());
}

export function inferColumnType(name: string, values: string[]): ColumnType {
  const nonEmpty = values.filter(
    (v) => v !== '' && v.toLowerCase() !== 'null' && v.toLowerCase() !== 'na' && v.toLowerCase() !== 'nan'
  );
  if (nonEmpty.length === 0) return 'categorical';

  const lowerName = name.toLowerCase();
  if (
    lowerName === 'customerid' ||
    lowerName.endsWith('_id') ||
    lowerName === 'id' ||
    lowerName.includes('customer_id') ||
    lowerName.includes('account_id') ||
    lowerName.includes('member_id') ||
    lowerName.includes('student_id') ||
    lowerName.includes('order_id') ||
    lowerName.includes('zip') ||
    lowerName.includes('postal')
  ) {
    return 'identifier';
  }

  // Preserve leading-zero numeric codes (e.g., 00412) as identifiers rather than numbers
  const leadingZeroRatio = nonEmpty.filter(hasLeadingZeroCode).length / nonEmpty.length;
  if (leadingZeroRatio > 0.1) {
    return 'identifier';
  }

  const numericMatches = nonEmpty.filter((v) => {
    const cleaned = v.replace(/[$,%\s,]/g, '');
    return cleaned !== '' && !Number.isNaN(Number(cleaned));
  }).length;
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

export function buildDatasetFromRecords(
  headers: string[],
  rawRows: Array<Record<string, unknown>>,
  fileName: string,
  description: string,
  extra?: Partial<Dataset>
): Dataset {
  const stringifiedColumns: Record<string, string[]> = {};
  headers.forEach((h) => {
    stringifiedColumns[h] = [];
  });

  for (const raw of rawRows) {
    for (const h of headers) {
      const v = raw[h];
      stringifiedColumns[h].push(v === null || v === undefined ? '' : String(v).trim());
    }
  }

  const columns: ColumnSchema[] = headers.map((header, idx) => ({
    name: header,
    type: inferColumnType(header, stringifiedColumns[header]),
    tone: TONE_ORDER[idx % TONE_ORDER.length],
  }));

  const rows: DataRow[] = rawRows.map((raw) => {
    const row: DataRow = {};
    for (const col of columns) {
      const rawVal = raw[col.name];
      if (rawVal === null || rawVal === undefined) {
        row[col.name] = null;
        continue;
      }
      const str = String(rawVal).trim();
      if (!str || str.toLowerCase() === 'null' || str.toLowerCase() === 'na' || str.toLowerCase() === 'nan') {
        row[col.name] = null;
      } else if (col.type === 'numeric' && !hasLeadingZeroCode(str)) {
        const cleaned = Number(str.replace(/[$,%\s,]/g, ''));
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

  const originalRows = rows.map((r) => ({ ...r }));

  return {
    id: `custom-${Date.now()}`,
    fileName,
    description,
    sourceKind: 'uploaded_general',
    columns,
    rows,
    originalRows,
    segmentColumn: categoricalCols[0]?.name ?? columns[0]?.name ?? '',
    primaryMetricColumn: numericCols[0]?.name ?? columns[0]?.name ?? '',
    idColumn: idCols[0]?.name ?? columns[0]?.name ?? '',
    cleaningHistory: [],
    ...extra,
  };
}

export function parseDelimitedString(text: string, fileName: string, delimiter = ','): Dataset {
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('File must include a header row and at least one data row.');
  }

  const rawHeaders = splitDelimitedLine(lines[0], delimiter);
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h || `Column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rawRows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitDelimitedLine(lines[i], delimiter);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? '';
    });
    rawRows.push(obj);
  }

  const formatLabel = delimiter === '\t' ? 'TSV' : 'CSV';
  return buildDatasetFromRecords(
    headers,
    rawRows,
    fileName,
    `Imported ${formatLabel} dataset (${rawRows.length.toLocaleString()} rows across ${headers.length} columns).`
  );
}

export function parseJSONRecordsString(jsonText: string, fileName: string): Dataset {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON file. Expected a JSON array of objects.');
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || typeof parsed[0] !== 'object' || parsed[0] === null) {
    throw new Error('JSON dataset must be a non-empty array of record objects.');
  }
  const records = parsed as Array<Record<string, unknown>>;
  const headerSet = new Set<string>();
  for (const rec of records) {
    if (rec && typeof rec === 'object') {
      Object.keys(rec).forEach((k) => headerSet.add(k));
    }
  }
  const headers = Array.from(headerSet);
  if (headers.length === 0) {
    throw new Error('JSON records contain no columns.');
  }
  return buildDatasetFromRecords(
    headers,
    records,
    fileName,
    `Imported JSON dataset (${records.length.toLocaleString()} rows across ${headers.length} columns).`
  );
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function computeColumnProfilesDetailed(dataset: Dataset, rowsSubset?: DataRow[]): ColumnProfileStats[] {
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
    let stdDev: number | undefined;
    let q1: number | undefined;
    let q3: number | undefined;
    let iqr: number | undefined;
    let outlierCount: number | undefined;

    if (col.type === 'numeric' && numericValues.length > 0) {
      const sorted = [...numericValues].sort((a, b) => a - b);
      min = sorted[0];
      max = sorted[sorted.length - 1];
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const rawMean = sum / sorted.length;
      mean = Number(rawMean.toFixed(2));
      median = Number(quantile(sorted, 0.5).toFixed(2));
      const variance = sorted.reduce((acc, v) => acc + (v - rawMean) ** 2, 0) / sorted.length;
      stdDev = Number(Math.sqrt(variance).toFixed(2));
      const rawQ1 = quantile(sorted, 0.25);
      const rawQ3 = quantile(sorted, 0.75);
      const rawIqr = rawQ3 - rawQ1;
      q1 = Number(rawQ1.toFixed(2));
      q3 = Number(rawQ3.toFixed(2));
      iqr = Number(rawIqr.toFixed(2));
      const lowFence = rawQ1 - 1.5 * rawIqr;
      const highFence = rawQ3 + 1.5 * rawIqr;
      outlierCount = sorted.filter((v) => v < lowFence || v > highFence).length;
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
      stdDev,
      q1,
      q3,
      iqr,
      outlierCount,
      uniqueCount: frequency.size,
      topValue,
    };
  });
}

export function computePearsonCorrelation(dataset: Dataset, rowsSubset?: DataRow[]): CorrelationMatrix {
  const rows = rowsSubset ?? dataset.rows;
  const numericCols = dataset.columns
    .filter((c) => c.type === 'numeric')
    .map((c) => c.name)
    .slice(0, 8);

  const matrix: number[][] = numericCols.map(() => numericCols.map(() => 0));

  for (let i = 0; i < numericCols.length; i++) {
    for (let j = i; j < numericCols.length; j++) {
      if (i === j) {
        matrix[i][j] = 1;
        continue;
      }
      const pairs: Array<[number, number]> = [];
      for (const row of rows) {
        const a = row[numericCols[i]];
        const b = row[numericCols[j]];
        if (typeof a === 'number' && typeof b === 'number' && !Number.isNaN(a) && !Number.isNaN(b)) {
          pairs.push([a, b]);
        }
      }
      if (pairs.length < 3) {
        matrix[i][j] = 0;
        matrix[j][i] = 0;
        continue;
      }
      const meanA = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
      const meanB = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (const [a, b] of pairs) {
        const da = a - meanA;
        const db = b - meanB;
        num += da * db;
        denA += da * da;
        denB += db * db;
      }
      const denom = Math.sqrt(denA * denB);
      const corr = denom > 0 ? Number((num / denom).toFixed(3)) : 0;
      matrix[i][j] = corr;
      matrix[j][i] = corr;
    }
  }

  return { columns: numericCols, matrix };
}

export function countDuplicateRows(rows: DataRow[], columns: ColumnSchema[]): number {
  const seen = new Set<string>();
  let dupes = 0;
  for (const row of rows) {
    const key = columns.map((c) => String(row[c.name] ?? '')).join('\u0001');
    if (seen.has(key)) {
      dupes += 1;
    } else {
      seen.add(key);
    }
  }
  return dupes;
}

export function computeDataQualitySummary(dataset: Dataset, rowsSubset?: DataRow[]): DataQualitySummary {
  const rows = rowsSubset ?? dataset.rows;
  const profiles = computeColumnProfilesDetailed(dataset, rows);
  const totalCells = rows.length * dataset.columns.length;
  const missingCells = profiles.reduce((sum, p) => sum + p.missingCount, 0);
  const completenessPercent =
    totalCells > 0 ? Number((((totalCells - missingCells) / totalCells) * 100).toFixed(2)) : 100;
  const duplicateRowCount = countDuplicateRows(rows, dataset.columns);
  const totalOutliers = profiles.reduce((sum, p) => sum + (p.outlierCount ?? 0), 0);
  const correlation = computePearsonCorrelation(dataset, rows);

  return {
    totalRows: rows.length,
    totalColumns: dataset.columns.length,
    totalCells,
    missingCells,
    completenessPercent,
    duplicateRowCount,
    totalOutliers,
    columnProfiles: profiles,
    correlation,
  };
}

export function computeSegmentCountsFromData(dataset: Dataset): SegmentCount[] {
  const segCol = dataset.segmentColumn;
  if (!segCol) return [];

  const buckets = new Map<string, { count: number; totalVal: number }>();
  for (const row of dataset.rows) {
    const label = String(row[segCol] ?? 'Unspecified');
    const metricVal = Number(row[dataset.primaryMetricColumn] ?? 0) || 0;
    const existing = buckets.get(label) ?? { count: 0, totalVal: 0 };
    existing.count += 1;
    existing.totalVal += metricVal;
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
      churnRate: null,
    }));
}

export function autoMapTelcoColumns(columns: ColumnSchema[]): Record<string, string> {
  const lowerLookup = new Map<string, string>();
  for (const col of columns) {
    lowerLookup.set(col.name.toLowerCase().replace(/[^a-z0-9]/g, ''), col.name);
  }
  const mapping: Record<string, string> = {};
  for (const feat of TELCO_REQUIRED_FEATURES) {
    const normalized = feat.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = columns.find((c) => c.name === feat)?.name;
    const fuzzy = lowerLookup.get(normalized);
    if (exact) {
      mapping[feat] = exact;
    } else if (fuzzy) {
      mapping[feat] = fuzzy;
    }
  }
  return mapping;
}

export function isTelcoSchemaCompatible(dataset: Dataset): boolean {
  if (dataset.sourceKind === 'live_telco_api' || dataset.sourceKind === 'uploaded_telco_scored') {
    return true;
  }
  const mapping = autoMapTelcoColumns(dataset.columns);
  return Object.keys(mapping).length === TELCO_REQUIRED_FEATURES.length;
}

export function applyDatasetCleaning(
  dataset: Dataset,
  action: 'deduplicate' | 'impute_numeric_median' | 'impute_categorical_mode' | 'drop_missing' | 'reset'
): Dataset {
  if (action === 'reset') {
    if (!dataset.originalRows) return dataset;
    return {
      ...dataset,
      rows: dataset.originalRows.map((r) => ({ ...r })),
      cleaningHistory: [],
    };
  }

  const currentRows = dataset.rows.map((r) => ({ ...r }));
  let nextRows = currentRows;
  let affected = 0;
  let label = '';

  if (action === 'deduplicate') {
    const seen = new Set<string>();
    nextRows = [];
    for (const row of currentRows) {
      const key = dataset.columns.map((c) => String(row[c.name] ?? '')).join('\u0001');
      if (!seen.has(key)) {
        seen.add(key);
        nextRows.push(row);
      } else {
        affected += 1;
      }
    }
    label = 'Removed exact duplicate rows';
  } else if (action === 'drop_missing') {
    nextRows = currentRows.filter((row) => {
      const hasMissing = dataset.columns.some(
        (c) => row[c.name] === null || row[c.name] === undefined || String(row[c.name]).trim() === ''
      );
      if (hasMissing) affected += 1;
      return !hasMissing;
    });
    label = 'Dropped rows containing missing values';
  } else if (action === 'impute_numeric_median') {
    const profiles = computeColumnProfilesDetailed(dataset, currentRows);
    const medians = new Map<string, number>();
    for (const p of profiles) {
      if (p.type === 'numeric' && p.median !== undefined) {
        medians.set(p.name, p.median);
      }
    }
    for (const row of nextRows) {
      for (const [col, med] of medians.entries()) {
        if (row[col] === null || row[col] === undefined || String(row[col]).trim() === '') {
          row[col] = med;
          affected += 1;
        }
      }
    }
    label = 'Imputed missing numeric cells with column median';
  } else if (action === 'impute_categorical_mode') {
    const profiles = computeColumnProfilesDetailed(dataset, currentRows);
    const modes = new Map<string, string>();
    for (const p of profiles) {
      if (p.type === 'categorical' && p.topValue !== undefined) {
        modes.set(p.name, p.topValue);
      }
    }
    for (const row of nextRows) {
      for (const [col, mode] of modes.entries()) {
        if (row[col] === null || row[col] === undefined || String(row[col]).trim() === '') {
          row[col] = mode;
          affected += 1;
        }
      }
    }
    label = 'Imputed missing categorical cells with column mode';
  }

  return {
    ...dataset,
    rows: nextRows,
    cleaningHistory: [
      ...(dataset.cleaningHistory ?? []),
      {
        id: `${action}-${Date.now()}`,
        action: label,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        rowsAffected: affected,
      },
    ],
  };
}

export function datasetToCsvString(dataset: Dataset, rowsOverride?: DataRow[]): string {
  const rows = rowsOverride ?? dataset.rows;
  const headers = dataset.columns.map((c) => c.name);
  const escape = (val: CellValue) => {
    if (val === null || val === undefined) return '';
    const s = String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    headers.map((h) => escape(h)).join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');
}
