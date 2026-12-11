import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, FileText, Play, Search, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ToneIcon } from '../components/ToneIcon';
import { computeColumnProfiles, SAMPLE_DATASETS } from '../data/datasets';
import {
  inspectExcelSheets,
  parseExcelSheetRemote,
  postBatchPredict,
  type BatchPredictionResponse,
} from '../services/api';
import type { AccentTone, ColumnType, DataRow, Dataset } from '../types/dataset';
import {
  autoMapTelcoColumns,
  buildDatasetFromRecords,
  parseDelimitedString,
  parseJSONRecordsString,
  TELCO_REQUIRED_FEATURES,
} from '../utils/tabular';

interface ImportAnalyzeViewProps {
  dataset: Dataset;
  liveDataset?: Dataset | null;
  onDatasetLoaded: (dataset: Dataset) => void;
  onColumnTypeChange: (columnName: string, nextType: ColumnType) => void;
  onNavigatePredictions?: () => void;
}

const PAGE_SIZE = 12;

export function ImportAnalyzeView({
  dataset,
  liveDataset = null,
  onDatasetLoaded,
  onColumnTypeChange,
  onNavigatePredictions,
}: ImportAnalyzeViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Excel multi-sheet state
  const [pendingExcelFile, setPendingExcelFile] = useState<File | null>(null);
  const [excelSheets, setExcelSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');

  // Telecom batch mapping & scoring
  const [showMapper, setShowMapper] = useState(false);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchPredictionResponse | null>(null);

  useEffect(() => {
    setColumnMapping(autoMapTelcoColumns(dataset.columns));
    setBatchResult(null);
    setBatchError(null);
  }, [dataset.id, dataset.columns]);

  const profiles = useMemo(() => computeColumnProfiles(dataset), [dataset]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.rows;
    return dataset.rows.filter((row) =>
      Object.values(row).some((val) => val !== null && String(val).toLowerCase().includes(q))
    );
  }, [dataset.rows, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const loadExcelSheet = async (file: File, sheetName: string) => {
    setUploading(true);
    setUploadError(null);
    try {
      const parsed = await parseExcelSheetRemote(file, sheetName);
      const next = buildDatasetFromRecords(
        parsed.columns,
        parsed.rows,
        file.name,
        `Imported Excel sheet "${parsed.sheet_name}" (${parsed.row_count.toLocaleString()} rows across ${parsed.columns.length} columns).`,
        { sheetName: parsed.sheet_name }
      );
      setPendingExcelFile(null);
      setExcelSheets([]);
      onDatasetLoaded(next);
      setPage(1);
      setSearchQuery('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to parse Excel sheet.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.xlsx')) {
        setUploading(true);
        const info = await inspectExcelSheets(file);
        if (info.sheet_names.length > 1) {
          setPendingExcelFile(file);
          setExcelSheets(info.sheet_names);
          setSelectedSheet(info.sheet_names[0]);
          setUploading(false);
          return;
        }
        await loadExcelSheet(file, info.sheet_names[0]);
        return;
      }

      const text = await file.text();
      let parsed: Dataset;
      if (lower.endsWith('.tsv')) {
        parsed = parseDelimitedString(text, file.name, '\t');
      } else if (lower.endsWith('.json')) {
        parsed = parseJSONRecordsString(text, file.name);
      } else if (lower.endsWith('.csv') || file.type === 'text/csv') {
        parsed = parseDelimitedString(text, file.name, ',');
      } else {
        setUploadError('Unsupported format. Please upload .csv, .xlsx, .json, or .tsv.');
        return;
      }
      onDatasetLoaded(parsed);
      setPage(1);
      setSearchQuery('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to parse uploaded file.');
    } finally {
      setUploading(false);
    }
  };

  const mappedFeatureCount = TELCO_REQUIRED_FEATURES.filter((f) => Boolean(columnMapping[f])).length;

  const handleRunBatchPredict = async () => {
    setBatchError(null);
    setBatchLoading(true);
    try {
      const res = await postBatchPredict({
        rows: dataset.rows,
        column_mapping: columnMapping,
        id_column: dataset.idColumn || undefined,
      });
      setBatchResult(res);

      if (res.valid_count > 0) {
        const scoredRows: DataRow[] = res.predictions.map((p) => ({
          CustomerID: p.customerID,
          Contract: p.contract,
          Tenure: p.tenure,
          MonthlyCharges: p.monthlyCharges,
          RiskScore: Number((p.riskScore * 100).toFixed(1)),
          RiskTier: p.riskTier,
        }));
        const scoredDataset: Dataset = {
          id: `scored-${Date.now()}`,
          fileName: `${dataset.fileName} (Batch Scored)`,
          description: `Uploaded telecom batch scored by ${res.modelName} (${res.modelVersion}). ${res.valid_count} valid rows scored; ${res.invalid_count} invalid rows excluded.`,
          sourceKind: 'uploaded_telco_scored',
          columns: [
            { name: 'MonthlyCharges', type: 'numeric', tone: 'teal' as AccentTone },
            { name: 'Tenure', type: 'numeric', tone: 'coral' as AccentTone },
            { name: 'RiskScore', type: 'numeric', tone: 'amber' as AccentTone },
            { name: 'Contract', type: 'categorical', tone: 'sage' as AccentTone },
            { name: 'RiskTier', type: 'categorical', tone: 'coral' as AccentTone },
            { name: 'CustomerID', type: 'identifier', tone: 'sage' as AccentTone },
          ],
          rows: scoredRows,
          originalRows: scoredRows.map((r) => ({ ...r })),
          segmentColumn: 'Contract',
          primaryMetricColumn: 'MonthlyCharges',
          idColumn: 'CustomerID',
        };
        onDatasetLoaded(scoredDataset);
      }
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Batch prediction failed.');
    } finally {
      setBatchLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
            Import &amp; analyze
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#17212B]">
              <FileText className="h-4 w-4 text-[#64748B]" />
              {dataset.fileName}
            </span>
            <span className="text-[#CBD5E1]">|</span>
            <span className="tabular-nums text-[#64748B]">
              {dataset.rows.length.toLocaleString()} rows · {dataset.columns.length} columns
              {dataset.sheetName ? ` · Sheet: ${dataset.sheetName}` : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.json,.xlsx,text/csv,text/tab-separated-values,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileUpload(file);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#006D70] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#00575A] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {uploading ? 'Parsing…' : 'Upload file'}
          </button>
        </div>
      </div>

      {/* Drag and drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFileUpload(file);
        }}
        className={`mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border-2 border-dashed px-5 py-4 sm:flex-row transition-colors ${
          dragActive
            ? 'border-[#006D70] bg-[#E6F4F4]/60'
            : 'border-[#CBD5E1] bg-white hover:border-[#94A3B8]'
        }`}
      >
        <div className="text-xs text-[#64748B]">
          <span className="font-semibold text-[#17212B]">Universal file dropzone:</span> Drag and drop{' '}
          <span className="font-mono text-[#17212B]">.csv</span>,{' '}
          <span className="font-mono text-[#17212B]">.xlsx</span>,{' '}
          <span className="font-mono text-[#17212B]">.json</span> (array of records), or{' '}
          <span className="font-mono text-[#17212B]">.tsv</span>. Original values and leading-zero IDs are preserved.
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#17212B] hover:bg-[#E2E8F0]/60 whitespace-nowrap"
        >
          Browse device
        </button>
      </div>

      {pendingExcelFile && excelSheets.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#006D70] bg-[#E6F4F4]/40 px-4 py-3">
          <div className="text-xs font-medium text-[#17212B]">
            Choose worksheet from <span className="font-semibold">{pendingExcelFile.name}</span>:
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Select Excel sheet"
              value={selectedSheet}
              onChange={(e) => setSelectedSheet(e.target.value)}
              className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#17212B]"
            >
              {excelSheets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadExcelSheet(pendingExcelFile, selectedSheet)}
              className="h-8 rounded-lg bg-[#006D70] px-3 text-xs font-semibold text-white hover:bg-[#00575A]"
            >
              Load sheet
            </button>
          </div>
        </div>
      )}

      {uploadError && (
        <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#DC2626]">
          {uploadError}
        </div>
      )}

      <hr className="my-5 border-[#E2E8F0]" />

      {/* Dataset Switcher */}
      <section>
        <h2 className="text-[15.5px] font-bold text-[#17212B]">Available datasets</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {liveDataset && (
            <button
              key={liveDataset.id}
              type="button"
              onClick={() => {
                onDatasetLoaded(liveDataset);
                setPage(1);
              }}
              className={`flex flex-col justify-between rounded-xl p-4 text-left transition-colors ${
                liveDataset.id === dataset.id
                  ? 'border-[1.5px] border-[#006D70] bg-[#E6F4F4]/50'
                  : 'border border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F7F9FA]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#17212B] truncate">
                    {liveDataset.fileName} (Live)
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      liveDataset.id === dataset.id ? 'text-[#006D70]' : 'text-[#64748B]'
                    }`}
                  >
                    {liveDataset.id === dataset.id ? 'Active' : 'Select'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                  {liveDataset.description}
                </p>
              </div>
              <div className="mt-3 text-xs font-medium text-[#006D70] tabular-nums">
                FastAPI · {liveDataset.rows.length.toLocaleString()} held-out rows
              </div>
            </button>
          )}
          {SAMPLE_DATASETS.map((sample) => {
            const isSelected = sample.id === dataset.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  onDatasetLoaded(sample);
                  setPage(1);
                }}
                className={`flex flex-col justify-between rounded-xl p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-[1.5px] border-[#006D70] bg-[#E6F4F4]/50'
                    : 'border border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F7F9FA]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#17212B] truncate">{sample.fileName}</span>
                    <span
                      className={`text-xs font-semibold ${
                        isSelected ? 'text-[#006D70]' : 'text-[#64748B]'
                      }`}
                    >
                      {isSelected ? 'Active' : 'Select'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">{sample.description}</p>
                </div>
                <div className="mt-3 text-xs font-medium text-[#64748B] tabular-nums">
                  {sample.rows.length.toLocaleString()} rows · {sample.columns.length} columns
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Telecom Column Mapping & Batch Prediction */}
      {dataset.sourceKind !== 'live_telco_api' && (
        <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[16px] font-bold text-[#17212B]">
                Telecom churn column mapping &amp; batch scoring
              </h2>
              <p className="text-xs text-[#64748B]">
                Map compatible telecom columns ({mappedFeatureCount}/19 matched automatically) to score uploaded rows via FastAPI. Non-telecom files remain in general analytics mode.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMapper((prev) => !prev)}
              className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] px-3.5 py-2 text-xs font-semibold text-[#17212B] hover:bg-[#E2E8F0]/60 whitespace-nowrap"
            >
              {showMapper ? 'Hide mapper' : 'Configure mapping'}
            </button>
          </div>

          {showMapper && (
            <div className="mt-4 space-y-4 border-t border-[#E2E8F0] pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {TELCO_REQUIRED_FEATURES.map((feat) => (
                  <label key={feat} className="space-y-1 text-xs">
                    <span className="font-mono font-semibold text-[#17212B]">{feat}</span>
                    <select
                      value={columnMapping[feat] ?? ''}
                      onChange={(e) =>
                        setColumnMapping((prev) => ({ ...prev, [feat]: e.target.value }))
                      }
                      className="h-8 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs text-[#17212B]"
                    >
                      <option value="">-- Unmapped --</option>
                      {dataset.columns.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#64748B] tabular-nums">
                  Mapped {mappedFeatureCount} of {TELCO_REQUIRED_FEATURES.length} required telecom features.
                </div>
                <button
                  type="button"
                  disabled={batchLoading || mappedFeatureCount < TELCO_REQUIRED_FEATURES.length}
                  onClick={() => void handleRunBatchPredict()}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#006D70] px-4 text-xs font-semibold text-white hover:bg-[#00575A] disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" />
                  {batchLoading ? 'Scoring batch…' : 'Run batch churn prediction'}
                </button>
              </div>

              {batchError && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#DC2626]">
                  {batchError}
                </div>
              )}

              {batchResult && (
                <div className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#16A34A]">
                        <CheckCircle2 className="h-4 w-4" />
                        {batchResult.valid_count} rows scored
                      </span>
                      {batchResult.invalid_count > 0 && (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#F59E0B]">
                          <AlertTriangle className="h-4 w-4" />
                          {batchResult.invalid_count} invalid rows excluded
                        </span>
                      )}
                    </div>
                    {batchResult.valid_count > 0 && onNavigatePredictions && (
                      <button
                        type="button"
                        onClick={onNavigatePredictions}
                        className="text-xs font-semibold text-[#006D70] hover:underline"
                      >
                        View scored predictions →
                      </button>
                    )}
                  </div>

                  {batchResult.invalid_rows.length > 0 && (
                    <div className="max-h-40 overflow-y-auto rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                      <div className="font-semibold">Invalid rows (not scored):</div>
                      <ul className="mt-1 space-y-1">
                        {batchResult.invalid_rows.slice(0, 20).map((inv) => (
                          <li key={inv.row_number}>
                            Row {inv.row_number} ({inv.customerID}): {inv.reasons.join('; ')}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Schema & Column Type Classifier */}
      <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[16px] font-bold text-[#17212B]">Schema &amp; type assignment</h2>
          <p className="text-xs text-[#64748B]">
            Reclassify any column to recalculate dataset profile and statistical summaries.
          </p>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                <th className="py-2.5 pr-4">Column</th>
                <th className="px-3 py-2.5">Assigned type</th>
                <th className="px-3 py-2.5">Valid / Missing</th>
                <th className="px-3 py-2.5">Unique values</th>
                <th className="py-2.5 pl-3 text-right">Range / Top value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {profiles.map((col) => (
                <tr key={col.name} className="hover:bg-[#F7F9FA]">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <ToneIcon kind={col.type} tone={col.tone} size="sm" />
                      <span className="font-semibold text-[#17212B]">{col.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Column type for ${col.name}`}
                      value={col.type}
                      onChange={(e) => onColumnTypeChange(col.name, e.target.value as ColumnType)}
                      className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#17212B] focus:border-[#006D70] focus:outline-none"
                    >
                      <option value="numeric">Numeric</option>
                      <option value="categorical">Categorical</option>
                      <option value="datetime">Date/time</option>
                      <option value="identifier">Identifier</option>
                    </select>
                  </td>
                  <td className="px-3 py-3 tabular-nums text-[#17212B]">
                    {col.validCount.toLocaleString()} valid ·{' '}
                    <span className={col.missingCount > 0 ? 'font-medium text-[#DC2626]' : 'text-[#64748B]'}>
                      {col.missingCount} missing
                    </span>
                  </td>
                  <td className="px-3 py-3 tabular-nums text-[#17212B]">
                    {col.uniqueCount?.toLocaleString() ?? '—'}
                  </td>
                  <td className="py-3 pl-3 text-right tabular-nums text-[#64748B]">
                    {col.type === 'numeric' && col.min !== undefined && col.max !== undefined
                      ? `${col.min.toLocaleString()} – ${col.max.toLocaleString()}`
                      : col.topValue ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Data Preview */}
      <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-[#17212B]">Raw record explorer</h2>
            <p className="text-xs text-[#64748B] tabular-nums">
              Showing {paginatedRows.length} of {filteredRows.length.toLocaleString()} matching records
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search records..."
              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pr-3 pl-9 text-sm text-[#17212B] placeholder:text-[#94A3B8] focus:border-[#006D70] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                {dataset.columns.map((col) => (
                  <th key={col.name} className="px-3 py-2.5 first:pl-0 last:pr-0 whitespace-nowrap">
                    {col.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={dataset.columns.length}
                    className="py-8 text-center text-sm text-[#64748B]"
                  >
                    No records match your search query.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F7F9FA]">
                    {dataset.columns.map((col) => {
                      const val = row[col.name];
                      return (
                        <td
                          key={col.name}
                          className={`px-3 py-2.5 first:pl-0 last:pr-0 whitespace-nowrap tabular-nums ${
                            val === null ? 'italic text-[#94A3B8]' : 'text-[#17212B]'
                          }`}
                        >
                          {val === null ? 'missing' : String(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B] tabular-nums">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 font-medium text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 font-medium text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
