import { ChevronLeft, ChevronRight, FileText, Search, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { computeColumnProfiles, parseCSVString, SAMPLE_DATASETS } from '../data/datasets';
import type { ColumnType, Dataset } from '../types/dataset';
import { ToneIcon } from './ToneIcon';

interface ImportAnalyzeViewProps {
  dataset: Dataset;
  liveDataset?: Dataset | null;
  onDatasetLoaded: (dataset: Dataset) => void;
  onColumnTypeChange: (columnName: string, nextType: ColumnType) => void;
}

const PAGE_SIZE = 12;

export function ImportAnalyzeView({
  dataset,
  liveDataset = null,
  onDatasetLoaded,
  onColumnTypeChange,
}: ImportAnalyzeViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [uploadError, setUploadError] = useState<string | null>(null);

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

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    try {
      const text = await file.text();
      const parsed = parseCSVString(text, file.name);
      onDatasetLoaded(parsed);
      setPage(1);
      setSearchQuery('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-gray-900 leading-tight">
            Import &amp; analyze
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
              <FileText className="h-4 w-4 text-gray-500" />
              {dataset.fileName}
            </span>
            <span className="text-gray-300">|</span>
            <span className="tabular-nums text-gray-500">
              {dataset.rows.length.toLocaleString()} rows · {dataset.columns.length} columns
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileUpload(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D7A74] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0A645F] whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            Upload CSV
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {uploadError}
        </div>
      )}

      <hr className="my-5 border-gray-200" />

      {/* Sample Datasets Switcher */}
      <section>
        <h2 className="text-[15.5px] font-bold text-gray-900">Available datasets</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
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
                  ? 'border-[1.5px] border-[#0D7A74] bg-[#F0FAF7]'
                  : 'border border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-gray-900 truncate">
                    {liveDataset.fileName} (Live)
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      liveDataset.id === dataset.id ? 'text-[#0D7A74]' : 'text-gray-400'
                    }`}
                  >
                    {liveDataset.id === dataset.id ? 'Active' : 'Select'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
                  {liveDataset.description}
                </p>
              </div>
              <div className="mt-3 text-xs font-medium text-[#0D7A74] tabular-nums">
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
                    ? 'border-[1.5px] border-[#0D7A74] bg-[#F0FAF7]'
                    : 'border border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-gray-900 truncate">{sample.fileName}</span>
                    <span
                      className={`text-xs font-semibold ${
                        isSelected ? 'text-[#0D7A74]' : 'text-gray-400'
                      }`}
                    >
                      {isSelected ? 'Active' : 'Select'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-gray-600">{sample.description}</p>
                </div>
                <div className="mt-3 text-xs font-medium text-gray-500 tabular-nums">
                  {sample.rows.length.toLocaleString()} rows · {sample.columns.length} columns
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Schema & Column Type Classifier */}
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[16px] font-bold text-gray-900">Schema &amp; type assignment</h2>
          <p className="text-xs text-gray-500">
            Reclassify any column to recalculate dataset profile and prediction features.
          </p>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-gray-200 text-xs font-medium text-gray-600">
                <th className="py-2.5 pr-4">Column</th>
                <th className="px-3 py-2.5">Assigned type</th>
                <th className="px-3 py-2.5">Valid / Missing</th>
                <th className="px-3 py-2.5">Unique values</th>
                <th className="py-2.5 pl-3 text-right">Range / Top value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200/80">
              {profiles.map((col) => (
                <tr key={col.name} className="hover:bg-gray-50/70">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <ToneIcon kind={col.type} tone={col.tone} size="sm" />
                      <span className="font-semibold text-gray-900">{col.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Column type for ${col.name}`}
                      value={col.type}
                      onChange={(e) => onColumnTypeChange(col.name, e.target.value as ColumnType)}
                      className="h-8 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-800 focus:border-[#0D7A74] focus:outline-none"
                    >
                      <option value="numeric">Numeric</option>
                      <option value="categorical">Categorical</option>
                      <option value="datetime">Date/time</option>
                      <option value="identifier">Identifier</option>
                    </select>
                  </td>
                  <td className="px-3 py-3 tabular-nums text-gray-700">
                    {col.validCount.toLocaleString()} valid ·{' '}
                    <span className={col.missingCount > 0 ? 'font-medium text-[#E86452]' : 'text-gray-500'}>
                      {col.missingCount} missing
                    </span>
                  </td>
                  <td className="px-3 py-3 tabular-nums text-gray-700">
                    {col.uniqueCount?.toLocaleString() ?? '—'}
                  </td>
                  <td className="py-3 pl-3 text-right tabular-nums text-gray-600">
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
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-gray-900">Raw record explorer</h2>
            <p className="text-xs text-gray-500 tabular-nums">
              Showing {paginatedRows.length} of {filteredRows.length.toLocaleString()} matching records
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search records..."
              className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-800 placeholder:text-gray-400 focus:border-[#0D7A74] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-gray-200 text-xs font-medium text-gray-600">
                {dataset.columns.map((col) => (
                  <th key={col.name} className="px-3 py-2.5 first:pl-0 last:pr-0 whitespace-nowrap">
                    {col.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200/70">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={dataset.columns.length}
                    className="py-8 text-center text-sm text-gray-500"
                  >
                    No records match your search query.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-gray-50/70">
                    {dataset.columns.map((col) => {
                      const val = row[col.name];
                      return (
                        <td
                          key={col.name}
                          className={`px-3 py-2.5 first:pl-0 last:pr-0 whitespace-nowrap tabular-nums ${
                            val === null ? 'italic text-gray-400' : 'text-gray-800'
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

        {/* Pagination */}
        <div className="mt-4 flex items-center justify-between border-t border-gray-200 pt-3 text-xs text-gray-600 tabular-nums">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-2.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-2.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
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
