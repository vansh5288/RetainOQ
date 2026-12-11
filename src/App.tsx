/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ChurnPredictionsView } from './components/ChurnPredictionsView';
import { ImportAnalyzeView } from './components/ImportAnalyzeView';
import { ImportDatasetModal } from './components/ImportDatasetModal';
import { ModelPerformanceView } from './components/ModelPerformanceView';
import { OverviewView } from './components/OverviewView';
import { TopBar, type DataSourceMode } from './components/TopBar';
import { SAMPLE_DATASETS } from './data/datasets';
import {
  buildLiveTelcoDataset,
  fetchHealth,
  fetchModelMetrics,
  fetchOverview,
  fetchRetention,
  type ModelMetricsResponse,
  type OverviewResponse,
} from './lib/api';
import type { ColumnType, Dataset, NavTab } from './types/dataset';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [dataset, setDataset] = useState<Dataset>(SAMPLE_DATASETS[0]);
  const [liveDataset, setLiveDataset] = useState<Dataset | null>(null);
  const [liveOverview, setLiveOverview] = useState<OverviewResponse | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<ModelMetricsResponse | null>(null);
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>('loading');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [activeSegment, setActiveSegment] = useState<string>('All');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++loadSeqRef.current;

    async function connectLiveBackend() {
      try {
        const [health, overview, retention, metrics] = await Promise.all([
          fetchHealth(),
          fetchOverview(),
          fetchRetention('all', 2000),
          fetchModelMetrics(),
        ]);

        if (seq !== loadSeqRef.current) return;

        if (!health.ready) {
          throw new Error(health.detail || 'Backend model or database is not ready');
        }

        const built = buildLiveTelcoDataset(overview, retention);
        setLiveOverview(overview);
        setLiveMetrics(metrics);
        setLiveDataset(built);
        setDataset((current) =>
          current.id === SAMPLE_DATASETS[0].id || current.id === 'telco_churn_live'
            ? built
            : current
        );
        setDataSourceMode((currentMode) => (currentMode === 'local' ? 'local' : 'live'));
        setLiveError(null);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setLiveDataset(null);
        setLiveOverview(null);
        setLiveMetrics(null);
        setDataSourceMode((currentMode) => (currentMode === 'local' ? 'local' : 'fallback'));
        setLiveError(err instanceof Error ? err.message : 'Could not connect to FastAPI backend');
      }
    }

    void connectLiveBackend();
  }, [retryTick]);

  const handleDatasetLoaded = (nextDataset: Dataset) => {
    setDataset(nextDataset);
    setActiveSegment('All');
    setDataSourceMode(nextDataset.id === 'telco_churn_live' ? 'live' : 'local');
  };

  const handleColumnTypeChange = (columnName: string, nextType: ColumnType) => {
    setDataset((prev) => {
      const updatedColumns = prev.columns.map((col) =>
        col.name === columnName ? { ...col, type: nextType } : col
      );
      const categoricalCol = updatedColumns.find((c) => c.type === 'categorical');
      const numericCol = updatedColumns.find((c) => c.type === 'numeric');
      const idCol = updatedColumns.find((c) => c.type === 'identifier');

      return {
        ...prev,
        columns: updatedColumns,
        segmentColumn: categoricalCol?.name ?? prev.segmentColumn,
        primaryMetricColumn: numericCol?.name ?? prev.primaryMetricColumn,
        idColumn: idCol?.name ?? prev.idColumn,
      };
    });
  };

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <TopBar activeTab={activeTab} onTabChange={setActiveTab} dataSourceMode={dataSourceMode} />

      {liveError && dataSourceMode === 'fallback' && (
        <div
          role="alert"
          className="mx-auto mt-3 flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 lg:px-8"
        >
          <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <div>
              <strong className="font-semibold">Live FastAPI backend unreachable.</strong>{' '}
              <span>Showing clearly labeled demo sample dataset ({liveError}).</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDataSourceMode('loading');
                setRetryTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      )}

      <main>
        {activeTab === 'overview' && (
          <OverviewView
            dataset={dataset}
            activeSegment={activeSegment}
            onSegmentChange={setActiveSegment}
            onOpenImportModal={() => setImportModalOpen(true)}
            liveOverview={liveOverview}
          />
        )}

        {activeTab === 'import' && (
          <ImportAnalyzeView
            dataset={dataset}
            liveDataset={liveDataset}
            onDatasetLoaded={handleDatasetLoaded}
            onColumnTypeChange={handleColumnTypeChange}
          />
        )}

        {activeTab === 'predictions' && (
          <ChurnPredictionsView
            dataset={dataset}
            activeSegment={activeSegment}
            onSegmentChange={setActiveSegment}
          />
        )}

        {activeTab === 'performance' && (
          <ModelPerformanceView
            dataset={dataset}
            activeSegment={activeSegment}
            onOpenImportModal={() => setImportModalOpen(true)}
            liveMetrics={liveMetrics}
          />
        )}
      </main>

      <ImportDatasetModal
        isOpen={importModalOpen}
        activeDatasetId={dataset.id}
        liveDataset={liveDataset}
        onClose={() => setImportModalOpen(false)}
        onDatasetLoaded={handleDatasetLoaded}
      />
    </div>
  );
}
