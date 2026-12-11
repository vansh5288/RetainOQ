import { ArrowDown, ArrowUp, Check, FileText, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeColumnProfiles, computeSegmentCounts, filterRowsBySegment } from '../data/datasets';
import type { OverviewResponse } from '../lib/api';
import type { AccentTone, ColumnType, Dataset, SegmentCount } from '../types/dataset';
import { ToneIcon } from './ToneIcon';

interface OverviewViewProps {
  dataset: Dataset;
  activeSegment: string;
  onSegmentChange: (segment: string) => void;
  onOpenImportModal: () => void;
  liveOverview?: OverviewResponse | null;
}

type SortKey = 'name' | 'type' | 'validCount' | 'missingCount' | 'validPercent';
type SortDirection = 'asc' | 'desc';

const CATEGORY_CARDS: Array<{
  type: ColumnType;
  label: string;
  tone: AccentTone;
}> = [
  { type: 'numeric', label: 'Numeric', tone: 'teal' },
  { type: 'categorical', label: 'Categorical', tone: 'coral' },
  { type: 'datetime', label: 'Date/time', tone: 'amber' },
  { type: 'identifier', label: 'Identifier', tone: 'sage' },
];

const BAR_COLORS: Record<AccentTone, string> = {
  teal: '#0D7A74',
  coral: '#FA7F6F',
  sage: '#82C49A',
  amber: '#FBBF42',
};

const TYPE_DISPLAY_LABELS: Record<ColumnType, string> = {
  numeric: 'Numeric',
  categorical: 'Categorical',
  datetime: 'Date/time',
  identifier: 'Identifier',
};

export function OverviewView({
  dataset,
  activeSegment,
  onSegmentChange,
  onOpenImportModal,
  liveOverview = null,
}: OverviewViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<ColumnType>('numeric');
  const [selectedColumnName, setSelectedColumnName] = useState<string | null>(null);
  const [showAllColumns, setShowAllColumns] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [userSorted, setUserSorted] = useState(false);
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const filteredRows = useMemo(
    () => filterRowsBySegment(dataset, activeSegment),
    [dataset, activeSegment]
  );

  const profiles = useMemo(
    () => computeColumnProfiles(dataset, filteredRows),
    [dataset, filteredRows]
  );

  const segmentCounts = useMemo<SegmentCount[]>(() => {
    const base = computeSegmentCounts(dataset);
    if (!liveOverview || dataset.id !== 'telco_churn_live') {
      return base;
    }
    const tones: AccentTone[] = ['teal', 'coral', 'amber', 'sage'];
    const avgByContract = new Map(base.map((item) => [item.label, item.avgValue]));
    return liveOverview.by_contract.map((item, index) => ({
      label: item.contract,
      count: item.customer_count,
      tone: tones[index % tones.length],
      avgValue: avgByContract.get(item.contract) ?? 0,
      churnRate: Number((item.historical_churn_rate * 100).toFixed(1)),
    }));
  }, [dataset, liveOverview]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ColumnType, number> = {
      numeric: 0,
      categorical: 0,
      datetime: 0,
      identifier: 0,
    };
    for (const col of dataset.columns) {
      counts[col.type] += 1;
    }
    return counts;
  }, [dataset.columns]);

  const activeCategoryColumns = useMemo(
    () => profiles.filter((p) => p.type === selectedCategory),
    [profiles, selectedCategory]
  );

  const selectedColumnProfile = useMemo(
    () => profiles.find((p) => p.name === selectedColumnName) ?? null,
    [profiles, selectedColumnName]
  );

  const regionOptions = useMemo(
    () => ['All', ...segmentCounts.map((s) => s.label)],
    [segmentCounts]
  );

  // Preserve exact Stitch row order (Sales, Quantity, Discount, Region) until user clicks a sort header
  const sortedProfiles = useMemo(() => {
    if (!userSorted) {
      return profiles;
    }
    return [...profiles].sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'name') return a.name.localeCompare(b.name) * mul;
      if (sortKey === 'type') return a.type.localeCompare(b.type) * mul;
      return (a[sortKey] - b[sortKey]) * mul;
    });
  }, [profiles, userSorted, sortKey, sortDir]);

  const visibleTableRows = showAllColumns ? sortedProfiles : sortedProfiles.slice(0, 4);

  const handleSort = (key: SortKey) => {
    if (userSorted && sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setUserSorted(true);
      setSortKey(key);
      setSortDir(key === 'name' || key === 'type' ? 'asc' : 'desc');
    }
  };

  // Axis scale calculation matching 0..500 cleanly for retail_sales_2025, or dynamic round max
  const maxBarCount = useMemo(() => {
    const rawMax = Math.max(10, ...segmentCounts.map((s) => s.count));
    if (rawMax <= 500 && rawMax >= 450) return 500;
    const step =
      rawMax <= 100
        ? 20
        : rawMax <= 500
          ? 100
          : rawMax <= 1500
            ? 250
            : 1000;
    return Math.ceil(rawMax / step) * step;
  }, [segmentCounts]);

  const xTicks = useMemo(() => {
    const count = 5;
    const ticks: number[] = [];
    for (let i = 0; i <= count; i++) {
      ticks.push(Math.round((maxBarCount / count) * i));
    }
    return ticks;
  }, [maxBarCount]);

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      {/* Page Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-gray-900 leading-tight">
            Dataset overview
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
              <FileText className="h-4 w-4 text-gray-500" aria-hidden="true" />
              {dataset.fileName}
            </span>
            <span className="text-gray-300" aria-hidden="true">
              |
            </span>
            <span className="tabular-nums text-gray-500">
              {liveOverview && dataset.id === 'telco_churn_live'
                ? `${liveOverview.total_customers.toLocaleString()} historical rows · ${dataset.rows.length.toLocaleString()} held-out scored · ${dataset.columns.length} columns`
                : `${dataset.rows.length.toLocaleString()} rows · ${dataset.columns.length} columns`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenImportModal}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0D7A74] px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#0A645F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74] whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          Import dataset
        </button>
      </div>

      <hr className="my-5 border-gray-200" />

      {/* Dataset Profile Section */}
      <section aria-labelledby="dataset-profile-heading">
        <h2 id="dataset-profile-heading" className="text-[15.5px] font-bold text-gray-900">
          Dataset profile
        </h2>

        {/* Row 1: 4 Category Selector Cards */}
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORY_CARDS.map((card) => {
            const count = categoryCounts[card.type];
            const isSelected = selectedCategory === card.type;
            return (
              <button
                key={card.type}
                type="button"
                onClick={() => {
                  setSelectedCategory(card.type);
                  setSelectedColumnName(null);
                }}
                aria-pressed={isSelected}
                className={`flex items-center justify-between rounded-xl px-4 py-3 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74] ${
                  isSelected
                    ? 'border-[1.5px] border-[#0D7A74] bg-[#F0FAF7]'
                    : 'border border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <ToneIcon kind={card.type} tone={card.tone} />
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-bold text-gray-900 truncate">{card.label}</div>
                    <div className="text-[13px] text-gray-600 tabular-nums">
                      {count} {count === 1 ? 'column' : 'columns'}
                    </div>
                  </div>
                </div>
                {isSelected && (
                  <Check className="h-4.5 w-4.5 shrink-0 text-[#0D7A74]" strokeWidth={2.5} aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Row 2: Active Category Column Cards */}
        {activeCategoryColumns.length > 0 ? (
          <div
            className={`mt-4 grid gap-4 ${
              activeCategoryColumns.length === 1
                ? 'grid-cols-1 sm:max-w-sm'
                : activeCategoryColumns.length === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {activeCategoryColumns.map((col) => {
              const isHighlighted = selectedColumnName === col.name;
              return (
                <button
                  key={col.name}
                  type="button"
                  onClick={() =>
                    setSelectedColumnName((prev) => (prev === col.name ? null : col.name))
                  }
                  className={`flex items-center gap-3.5 rounded-xl px-4 py-3 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74] ${
                    isHighlighted
                      ? 'border-[1.5px] border-[#0D7A74] bg-[#F5FBF9]'
                      : 'border border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70'
                  }`}
                >
                  <ToneIcon kind={col.type} tone={col.tone} />
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-bold text-gray-900 truncate">{col.name}</div>
                    <div className="text-[13px] text-gray-600 tabular-nums">
                      {col.validCount.toLocaleString()} valid values
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 px-4 py-3 text-sm text-gray-500">
            No {TYPE_DISPLAY_LABELS[selectedCategory].toLowerCase()} columns found in {dataset.fileName}.
          </div>
        )}

        {/* Optional concise column inspection bar when a column summary card is clicked */}
        {selectedColumnProfile && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50/80 px-4 py-2.5 text-[13px] text-gray-700">
            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span className="font-semibold text-gray-900">{selectedColumnProfile.name} summary:</span>
              {selectedColumnProfile.type === 'numeric' && selectedColumnProfile.mean !== undefined ? (
                <>
                  <span>Min: {selectedColumnProfile.min?.toLocaleString()}</span>
                  <span className="text-gray-300">·</span>
                  <span>Median: {selectedColumnProfile.median?.toLocaleString()}</span>
                  <span className="text-gray-300">·</span>
                  <span>Mean: {selectedColumnProfile.mean?.toLocaleString()}</span>
                  <span className="text-gray-300">·</span>
                  <span>Max: {selectedColumnProfile.max?.toLocaleString()}</span>
                </>
              ) : (
                <>
                  <span>Unique values: {selectedColumnProfile.uniqueCount?.toLocaleString()}</span>
                  {selectedColumnProfile.topValue && (
                    <>
                      <span className="text-gray-300">·</span>
                      <span>Most frequent: {selectedColumnProfile.topValue}</span>
                    </>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedColumnName(null)}
              className="text-xs font-medium text-[#0D7A74] hover:underline"
            >
              Clear selection
            </button>
          </div>
        )}
      </section>

      {/* Region Filter Row */}
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <span className="mr-1 text-sm font-bold text-gray-900">
          {dataset.segmentColumn || 'Region'} filter:
        </span>
        {regionOptions.map((region) => {
          const isActive = activeSegment === region;
          return (
            <button
              key={region}
              type="button"
              onClick={() => onSegmentChange(region)}
              aria-pressed={isActive}
              className={`whitespace-nowrap shrink-0 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74] ${
                isActive
                  ? 'bg-[#0D7A74] font-semibold text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200/80 hover:text-gray-900'
              }`}
            >
              {region}
            </button>
          );
        })}
      </div>

      {/* Bottom 2-Column Grid: Records by Region & Column Details */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        {/* Left Card: Records by region */}
        <section className="flex flex-col rounded-xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[16.5px] font-bold text-gray-900">
              Records by {dataset.segmentColumn ? dataset.segmentColumn.toLowerCase() : 'region'}
            </h2>
            {activeSegment !== 'All' && (
              <button
                type="button"
                onClick={() => onSegmentChange('All')}
                className="text-xs font-medium text-[#0D7A74] hover:underline"
              >
                Reset filter
              </button>
            )}
          </div>

          <div className="mt-5 flex-1">
            <div className="relative">
              {/* Bar rows + vertical gridlines */}
              <div className="space-y-4">
                {segmentCounts.map((item) => {
                  const widthPct = Math.max(2, (item.count / maxBarCount) * 100);
                  const isDimmed = activeSegment !== 'All' && activeSegment !== item.label;
                  const isHovered = hoveredBar === item.label;
                  const totalForShare =
                    liveOverview && dataset.id === 'telco_churn_live'
                      ? liveOverview.total_customers
                      : dataset.rows.length;
                  const sharePct =
                    totalForShare > 0
                      ? ((item.count / totalForShare) * 100).toFixed(1)
                      : '0.0';

                  return (
                    <div
                      key={item.label}
                      className="group relative grid grid-cols-[96px_1fr] items-center gap-3"
                    >
                      <span className="truncate text-right text-[13px] font-medium text-gray-700">
                        {item.label}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          onSegmentChange(activeSegment === item.label ? 'All' : item.label)
                        }
                        onMouseEnter={() => setHoveredBar(item.label)}
                        onMouseLeave={() => setHoveredBar(null)}
                        aria-label={`${item.label}: ${item.count} records (${sharePct}%)`}
                        className="relative flex h-7 w-full items-center text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74]"
                      >
                        {/* Subtle background grid lines */}
                        <span
                          className="pointer-events-none absolute inset-0 flex justify-between"
                          aria-hidden="true"
                        >
                          {xTicks.map((tick) => (
                            <span
                              key={tick}
                              className="h-full border-l border-dashed border-gray-100 first:border-solid first:border-gray-300"
                            />
                          ))}
                        </span>

                        <span
                          className="relative z-10 h-5 rounded-r-[3px] transition-all duration-200"
                          style={{
                            width: `calc(${widthPct}% - 36px)`,
                            backgroundColor: BAR_COLORS[item.tone],
                            opacity: isDimmed ? 0.3 : 1,
                          }}
                        />
                        <span
                          className={`relative z-10 ml-2.5 text-[13px] font-semibold tabular-nums transition-opacity ${
                            isDimmed ? 'text-gray-400' : 'text-gray-800'
                          }`}
                        >
                          {item.count.toLocaleString()}
                        </span>
                      </button>

                      {/* Hover Tooltip */}
                      {isHovered && (
                        <div className="pointer-events-none absolute -top-9 left-24 z-20 rounded-md bg-gray-900 px-2.5 py-1 text-xs font-medium text-white shadow-sm whitespace-nowrap tabular-nums">
                          {item.label}: {item.count.toLocaleString()} records ({sharePct}%) ·{' '}
                          {liveOverview && dataset.id === 'telco_churn_live'
                            ? `Historical churn: ${item.churnRate}%`
                            : `Avg ${dataset.primaryMetricColumn}: ${item.avgValue.toLocaleString()}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* X-Axis ticks */}
              <div className="mt-3 grid grid-cols-[96px_1fr] gap-3">
                <span />
                <div className="border-t border-gray-300 pt-1.5">
                  <div className="flex justify-between text-[11.5px] font-medium text-gray-500 tabular-nums">
                    {xTicks.map((tick) => (
                      <span key={tick}>{tick.toLocaleString()}</span>
                    ))}
                  </div>
                  <div className="mt-1.5 text-center text-[12px] font-medium text-gray-600">
                    Number of records
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Card: Column details */}
        <section className="flex flex-col rounded-xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[16.5px] font-bold text-gray-900">Column details</h2>
            {profiles.length > 4 && (
              <button
                type="button"
                onClick={() => setShowAllColumns((prev) => !prev)}
                className="text-xs font-medium text-[#0D7A74] hover:underline whitespace-nowrap shrink-0"
              >
                {showAllColumns ? 'Show 4 columns' : `Show all ${profiles.length} columns`}
              </button>
            )}
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-gray-200 text-[12.5px] font-medium text-gray-600">
                  <th className="py-2.5 pr-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-gray-900"
                    >
                      Column
                      {(!userSorted || sortKey === 'name') && (
                        sortDir === 'desc' && userSorted ? (
                          <ArrowDown className="h-3.5 w-3.5 text-gray-500" />
                        ) : (
                          <ArrowUp className="h-3.5 w-3.5 text-gray-500" />
                        )
                      )}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('type')}
                      className="inline-flex items-center gap-1 hover:text-gray-900"
                    >
                      Type
                      {userSorted && sortKey === 'type' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('validCount')}
                      className="inline-flex items-center gap-1 hover:text-gray-900"
                    >
                      Valid values
                      {userSorted && sortKey === 'validCount' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('missingCount')}
                      className="inline-flex items-center gap-1 hover:text-gray-900"
                    >
                      Missing
                      {userSorted && sortKey === 'missingCount' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 text-right font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('validPercent')}
                      className="inline-flex items-center justify-end gap-1 hover:text-gray-900"
                    >
                      % Valid
                      {userSorted && sortKey === 'validPercent' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ))}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200/80">
                {visibleTableRows.map((col) => {
                  const isHighlighted = selectedColumnName === col.name;
                  return (
                    <tr
                      key={col.name}
                      onClick={() =>
                        setSelectedColumnName((prev) => (prev === col.name ? null : col.name))
                      }
                      className={`cursor-pointer transition-colors ${
                        isHighlighted ? 'bg-[#F0FAF7]' : 'hover:bg-gray-50/80'
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <ToneIcon kind={col.type} tone={col.tone} size="sm" />
                          <span className="font-semibold text-gray-900">{col.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-gray-600">{TYPE_DISPLAY_LABELS[col.type]}</td>
                      <td
                        className={`px-3 py-3 tabular-nums ${
                          col.type === 'categorical'
                            ? 'font-semibold text-[#0D7A74]'
                            : 'font-medium text-gray-800'
                        }`}
                      >
                        {col.validCount.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 tabular-nums text-gray-700">
                        {col.missingCount.toLocaleString()}
                      </td>
                      <td className="py-3 pl-3 text-right font-medium tabular-nums text-gray-800">
                        {col.validPercent.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Footer record count bar */}
      <div className="mt-6 border-t border-gray-200 pt-3.5 text-[13px] font-medium text-gray-700 tabular-nums">
        {filteredRows.length.toLocaleString()}{' '}
        {liveOverview && dataset.id === 'telco_churn_live' ? 'held-out scored records' : 'records'}
        {activeSegment !== 'All' && (
          <span className="ml-2 text-gray-500">
            · Filtered by {dataset.segmentColumn || 'Region'}: {activeSegment}
          </span>
        )}
      </div>
    </div>
  );
}
