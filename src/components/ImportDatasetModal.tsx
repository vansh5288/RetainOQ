import { Check, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { SAMPLE_DATASETS } from '../data/datasets';
import { inspectExcelSheets, parseExcelSheetRemote } from '../services/api';
import type { Dataset } from '../types/dataset';
import {
  buildDatasetFromRecords,
  parseDelimitedString,
  parseJSONRecordsString,
} from '../utils/tabular';

interface ImportDatasetModalProps {
  isOpen: boolean;
  activeDatasetId: string;
  liveDataset?: Dataset | null;
  onClose: () => void;
  onDatasetLoaded: (dataset: Dataset) => void;
}

export function ImportDatasetModal({
  isOpen,
  activeDatasetId,
  liveDataset = null,
  onClose,
  onDatasetLoaded,
}: ImportDatasetModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingExcelFile, setPendingExcelFile] = useState<File | null>(null);
  const [excelSheets, setExcelSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');

  if (!isOpen) return null;

  const loadExcelSheet = async (file: File, sheetName: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const parsed = await parseExcelSheetRemote(file, sheetName);
      const dataset = buildDatasetFromRecords(
        parsed.columns,
        parsed.rows,
        file.name,
        `Imported Excel sheet "${parsed.sheet_name}" (${parsed.row_count.toLocaleString()} rows across ${parsed.columns.length} columns).`,
        { sheetName: parsed.sheet_name }
      );
      setPendingExcelFile(null);
      setExcelSheets([]);
      onDatasetLoaded(dataset);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse Excel sheet.');
    } finally {
      setLoading(false);
    }
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    const lower = file.name.toLowerCase();

    try {
      if (lower.endsWith('.xlsx')) {
        setLoading(true);
        const info = await inspectExcelSheets(file);
        if (info.sheet_names.length > 1) {
          setPendingExcelFile(file);
          setExcelSheets(info.sheet_names);
          setSelectedSheet(info.sheet_names[0]);
          setLoading(false);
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
        setErrorMsg('Unsupported file format. Please upload .csv, .tsv, .json, or .xlsx.');
        return;
      }
      onDatasetLoaded(parsed);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse uploaded file.');
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17212B]/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h2 id="import-modal-title" className="text-lg font-bold text-[#17212B]">
              Import dataset
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Upload CSV, Excel (.xlsx), TSV, or JSON records, or switch to a reference dataset.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F7F9FA] hover:text-[#17212B]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
              dragActive
                ? 'border-[#006D70] bg-[#E6F4F4]/60'
                : 'border-[#CBD5E1] bg-[#F7F9FA] hover:border-[#94A3B8]'
            }`}
          >
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#E6F4F4] text-[#006D70]">
              <Upload className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-[#17212B]">
              Drop CSV, XLSX, TSV, or JSON file here, or browse
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Preserves leading-zero IDs, detects types automatically, and keeps original data intact.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.json,.xlsx,text/csv,text/tab-separated-values,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processFile(file);
              }}
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#006D70] px-4 text-xs font-semibold text-white hover:bg-[#00575A] disabled:opacity-50"
            >
              {loading ? 'Processing…' : 'Choose file'}
            </button>
          </div>

          {pendingExcelFile && excelSheets.length > 0 && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-4">
              <div className="text-xs font-semibold text-[#17212B]">
                Select Excel worksheet from {pendingExcelFile.name}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <select
                  aria-label="Excel sheet selector"
                  value={selectedSheet}
                  onChange={(e) => setSelectedSheet(e.target.value)}
                  className="h-9 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#17212B]"
                >
                  {excelSheets.map((sheet) => (
                    <option key={sheet} value={sheet}>
                      {sheet}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadExcelSheet(pendingExcelFile, selectedSheet)}
                  className="h-9 rounded-lg bg-[#006D70] px-4 text-xs font-semibold text-white hover:bg-[#00575A]"
                >
                  Load sheet
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
              {errorMsg}
            </div>
          )}

          <div>
            <h3 className="text-xs font-semibold text-[#64748B]">Or load a dataset</h3>
            <div className="mt-2.5 space-y-2 max-h-60 overflow-y-auto">
              {[...(liveDataset ? [liveDataset] : []), ...SAMPLE_DATASETS].map((sample) => {
                const isActive = sample.id === activeDatasetId;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onDatasetLoaded(sample);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                      isActive
                        ? 'border-[#006D70] bg-[#E6F4F4]/50'
                        : 'border-[#E2E8F0] bg-white hover:bg-[#F7F9FA]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F7F9FA] text-[#64748B]">
                        <FileSpreadsheet className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#17212B] truncate">
                          {sample.fileName}
                        </div>
                        <div className="text-xs text-[#64748B] tabular-nums">
                          {sample.rows.length.toLocaleString()} rows · {sample.columns.length} columns
                        </div>
                      </div>
                    </div>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#006D70]">
                        <Check className="h-4 w-4" />
                        Active
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#006D70]">Load</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
