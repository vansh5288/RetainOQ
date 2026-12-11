/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RotateCcw } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { ChurnPredictionsView } from './components/ChurnPredictionsView';
import { ImportAnalyzeView } from './components/ImportAnalyzeView';
import { ImportDatasetModal } from './components/ImportDatasetModal';
import { ModelPerformanceView } from './components/ModelPerformanceView';
import { OverviewView } from './components/OverviewView';
import { SidebarNav, TopBar, type DataSourceMode } from './components/TopBar';
import { SAMPLE_DATASETS } from './data/datasets';
import { BusinessInsightsPage } from './pages/BusinessInsightsPage';
import { CustomerExplorerPage } from './pages/CustomerExplorerPage';
import { DataQualityPage } from './pages/DataQualityPage';
import { ExplainableAIPage } from './pages/ExplainableAIPage';
import { ReportsPage } from './pages/ReportsPage';
import {
  buildLiveTelcoDataset,
  fetchHealth,
  fetchModelMetrics,
  fetchOverview,
  fetchRetention,
  type ModelMetricsResponse,
  type OverviewResponse,
} from './services/api';
import type { ColumnType, Dataset, NavTab } from './types/dataset';

const VALID_TABS: NavTab[] = [
  'overview',
  'import',
  'quality',
  'predictions',
  'explorer',
  'performance',
  'explainability',
  'insights',
  'reports',
];

function getInitialTab(): NavTab {
  if (typeof window === 'undefined') return 'overview';
  const param = new URLSearchParams(window.location.search).get('tab') as NavTab | null;
  return param && VALID_TABS.includes(param) ? param : 'overview';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [dataset, setDataset] = useState<Dataset>(SAMPLE_DATASETS[0]);
  const [liveDataset, setLiveDataset] = useState<Dataset | null>(null);
  const [liveOverview, setLiveOverview] = useState<OverviewResponse | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<ModelMetricsResponse | null>(null);
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>('loading');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [activeSegment, setActiveSegment] = useState<string>('All');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [shapCustomerId, setShapCustomerId] = useState<string | null>(null);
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
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F7F9FA] text-[#17212B] flex flex-col">
        <TopBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          dataSourceMode={dataSourceMode}
          datasetName={dataset.fileName}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
        />

        <div className="flex flex-1 min-h-0">
          <SidebarNav
            activeTab={activeTab}
            onTabChange={setActiveTab}
            collapsed={sidebarCollapsed}
          />

          <div className="flex-1 min-w-0">
            {liveError && dataSourceMode === 'fallback' && (
              <div
                role="alert"
                className="mx-auto mt-3 flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 lg:px-8"
              >
                <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E]">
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
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-white px-2.5 py-1 font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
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
                  onNavigatePredictions={() => setActiveTab('predictions')}
                />
              )}

              {activeTab === 'quality' && (
                <DataQualityPage
                  dataset={dataset}
                  onDatasetUpdated={(updated) => setDataset(updated)}
                />
              )}

              {activeTab === 'predictions' && (
                <ChurnPredictionsView
                  dataset={dataset}
                  activeSegment={activeSegment}
                  onSegmentChange={setActiveSegment}
                  liveDataset={liveDataset}
                  onSelectDataset={handleDatasetLoaded}
                  onOpenImport={() => setActiveTab('import')}
                />
              )}

              {activeTab === 'explorer' && (
                <CustomerExplorerPage
                  onInspectInShap={(custId) => {
                    setShapCustomerId(custId);
                    setActiveTab('explainability');
                  }}
                />
              )}

              {activeTab === 'performance' && (
                <ModelPerformanceView
                  dataset={dataset}
                  onOpenImportModal={() => setImportModalOpen(true)}
                  liveMetrics={liveMetrics}
                  liveDataset={liveDataset}
                  onSelectDataset={handleDatasetLoaded}
                />
              )}

              {activeTab === 'explainability' && (
                <ExplainableAIPage initialCustomerId={shapCustomerId} />
              )}

              {activeTab === 'insights' && <BusinessInsightsPage />}

              {activeTab === 'reports' && (
                <ReportsPage
                  dataset={dataset}
                  activeSegment={activeSegment}
                  liveMetrics={liveMetrics}
                />
              )}
            </main>
          </div>
        </div>

        <ImportDatasetModal
          isOpen={importModalOpen}
          activeDatasetId={dataset.id}
          liveDataset={liveDataset}
          onClose={() => setImportModalOpen(false)}
          onDatasetLoaded={handleDatasetLoaded}
        />
      </div>
    </MotionConfig>
  );
}
