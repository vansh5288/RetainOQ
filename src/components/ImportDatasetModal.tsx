import { Check, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { parseCSVString, SAMPLE_DATASETS } from '../data/datasets';
import type { Dataset } from '../types/dataset';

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

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    setErrorMsg(null);
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setErrorMsg('Please select a valid .csv file.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseCSVString(text, file.name);
      onDatasetLoaded(parsed);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse CSV file.');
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-gray-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h2 id="import-modal-title" className="text-lg font-bold text-gray-900">
              Import dataset
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Upload a CSV file or switch to a curated benchmark dataset.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
              dragActive
                ? 'border-[#0D7A74] bg-[#F0FAF7]'
                : 'border-gray-300 bg-gray-50/70 hover:border-gray-400'
            }`}
          >
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#D6F0E8] text-[#0D7A74]">
              <Upload className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-gray-900">
              Drop your CSV file here, or browse from your device
            </p>
            <p className="mt-1 text-xs text-gray-500">
              RetainIQ automatically profiles numeric, categorical, date/time, and ID columns.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#0D7A74] px-4 text-xs font-semibold text-white hover:bg-[#0A645F]"
            >
              Choose CSV file
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Sample Datasets */}
          <div>
            <h3 className="text-xs font-semibold text-gray-500">Or load a dataset</h3>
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
                        ? 'border-[#0D7A74] bg-[#F0FAF7]'
                        : 'border-gray-200 bg-white hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600">
                        <FileSpreadsheet className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-gray-900 truncate">
                          {sample.fileName}
                        </div>
                        <div className="text-xs text-gray-500 tabular-nums">
                          {sample.rows.length.toLocaleString()} rows · {sample.columns.length} columns
                        </div>
                      </div>
                    </div>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D7A74]">
                        <Check className="h-4 w-4" />
                        Active
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#0D7A74]">Load</span>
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
