import { Calculator, Database, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  fetchSqlQueries,
  runSqlQuery,
  type SqlQueryMeta,
  type SqlQueryResult,
} from '../services/api';

export function BusinessInsightsPage() {
  const [queries, setQueries] = useState<SqlQueryMeta[]>([]);
  const [activeQueryId, setActiveQueryId] = useState<string>('');
  const [queryResult, setQueryResult] = useState<SqlQueryResult | null>(null);
  const [sqlLoading, setSqlLoading] = useState(true);
  const [sqlError, setSqlError] = useState<string | null>(null);

  // Interactive Retention Budget Simulator (scenario-based)
  const [customersContacted, setCustomersContacted] = useState(100);
  const [costPerContact, setCostPerContact] = useState(18);
  const [retentionSuccessRate, setRetentionSuccessRate] = useState(22);
  const [assumedContributionValue, setAssumedContributionValue] = useState(420);

  useEffect(() => {
    let cancelled = false;
    fetchSqlQueries()
      .then((res) => {
        if (cancelled) return;
        setQueries(res.queries);
        if (res.queries.length > 0) {
          setActiveQueryId(res.queries[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) setSqlError(err instanceof Error ? err.message : 'Unable to load SQL queries');
        setSqlLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeQueryId) return;
    let cancelled = false;
    setSqlLoading(true);
    setSqlError(null);
    runSqlQuery(activeQueryId)
      .then((res) => {
        if (!cancelled) setQueryResult(res);
      })
      .catch((err) => {
        if (!cancelled) setSqlError(err instanceof Error ? err.message : 'SQL execution failed');
      })
      .finally(() => {
        if (!cancelled) setSqlLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeQueryId]);

  const simulation = useMemo(() => {
    const campaignCost = customersContacted * costPerContact;
    const potentialRetainedCustomers = customersContacted * (retentionSuccessRate / 100);
    const potentialRetainedValue = potentialRetainedCustomers * assumedContributionValue;
    const netBenefit = potentialRetainedValue - campaignCost;
    const roiPct = campaignCost > 0 ? (netBenefit / campaignCost) * 100 : 0;
    return {
      campaignCost,
      potentialRetainedCustomers,
      potentialRetainedValue,
      netBenefit,
      roiPct,
    };
  }, [customersContacted, costPerContact, retentionSuccessRate, assumedContributionValue]);

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
          Business insights &amp; SQL analytics
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Execute documented SQLite business queries against <span className="font-mono text-[#17212B]">data/churn.db</span> and model hypothetical retention campaign economics.
        </p>
      </div>

      <hr className="my-5 border-[#E2E8F0]" />

      {/* SQL Analytics Section */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Database className="h-4.5 w-4.5 text-[#006D70]" />
            <div>
              <h2 className="text-[16px] font-bold text-[#17212B]">SQL business analytics explorer</h2>
              <p className="text-xs text-[#64748B]">
                9 documented queries using CTEs, CASE statements, joins, aggregations, and window functions.
              </p>
            </div>
          </div>

          {queryResult && (
            <span className="rounded-full bg-[#E6F4F4] px-3 py-1 text-xs font-semibold text-[#006D70] tabular-nums">
              {queryResult.row_count} rows · {queryResult.execution_ms} ms
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[290px_1fr]">
          {/* Query Selector List */}
          <div className="space-y-1.5">
            {queries.map((q) => {
              const isActive = q.id === activeQueryId;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveQueryId(q.id)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                    isActive
                      ? 'border-[#006D70] bg-[#E6F4F4]/60 font-semibold text-[#006D70]'
                      : 'border-[#E2E8F0] bg-white text-[#17212B] hover:bg-[#F7F9FA]'
                  }`}
                >
                  <span className="truncate pr-2">{q.title}</span>
                  <Play className="h-3 w-3 shrink-0" />
                </button>
              );
            })}
          </div>

          {/* SQL Preview & Live Execution Results */}
          <div className="min-w-0 space-y-4">
            {sqlError && (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
                {sqlError}
              </div>
            )}

            {queryResult && (
              <>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#006D70]">
                      sql/{queryResult.filename}
                    </span>
                    <span className="text-xs text-[#64748B]">{queryResult.description}</span>
                  </div>
                  <pre className="mt-2.5 max-h-48 overflow-auto rounded-md bg-[#17212B] p-3 font-mono text-[11.5px] leading-relaxed text-[#F7F9FA]">
                    {queryResult.sql}
                  </pre>
                </div>

                <div className="overflow-x-auto max-h-80 rounded-lg border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-[#F7F9FA]">
                      <tr className="border-b border-[#E2E8F0] font-semibold text-[#64748B]">
                        {queryResult.columns.map((col) => (
                          <th key={col} className="px-3 py-2.5 whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                      {sqlLoading ? (
                        <tr>
                          <td colSpan={queryResult.columns.length} className="py-6 text-center text-[#64748B]">
                            Running SQL query…
                          </td>
                        </tr>
                      ) : (
                        queryResult.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-[#F7F9FA]">
                            {queryResult.columns.map((col) => (
                              <td key={col} className="px-3 py-2 whitespace-nowrap text-[#17212B]">
                                {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Interactive Retention Budget Simulator */}
      <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-4.5 w-4.5 text-[#006D70]" />
            <div>
              <h2 className="text-[16px] font-bold text-[#17212B]">
                Retention budget simulator (scenario-based)
              </h2>
              <p className="text-xs text-[#64748B]">
                Sensitivity calculator for outreach planning under user-supplied assumptions.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#B45309]">
            Scenario simulation — not proven causal impact
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-[#17212B]">
                <span>Number of high-risk customers contacted</span>
                <span className="font-bold text-[#006D70] tabular-nums">{customersContacted}</span>
              </div>
              <input
                type="range"
                aria-label="Number of customers contacted"
                min={10}
                max={500}
                step={10}
                value={customersContacted}
                onChange={(e) => setCustomersContacted(Number(e.target.value))}
                className="w-full accent-[#006D70]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-[#17212B]">
                <span>Cost per outreach / retention offer ($)</span>
                <span className="font-bold text-[#006D70] tabular-nums">${costPerContact}</span>
              </div>
              <input
                type="range"
                aria-label="Cost per contact"
                min={2}
                max={100}
                step={1}
                value={costPerContact}
                onChange={(e) => setCostPerContact(Number(e.target.value))}
                className="w-full accent-[#006D70]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-[#17212B]">
                <span>Assumed retention success rate among contacted churners (%)</span>
                <span className="font-bold text-[#006D70] tabular-nums">{retentionSuccessRate}%</span>
              </div>
              <input
                type="range"
                aria-label="Estimated retention success rate"
                min={5}
                max={60}
                step={1}
                value={retentionSuccessRate}
                onChange={(e) => setRetentionSuccessRate(Number(e.target.value))}
                className="w-full accent-[#006D70]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-[#17212B]">
                <span>Assumed customer contribution value ($)</span>
                <span className="font-bold text-[#006D70] tabular-nums">${assumedContributionValue}</span>
              </div>
              <input
                type="range"
                aria-label="Assumed customer contribution value"
                min={100}
                max={1500}
                step={20}
                value={assumedContributionValue}
                onChange={(e) => setAssumedContributionValue(Number(e.target.value))}
                className="w-full accent-[#006D70]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F7F9FA] p-4">
              <div className="text-xs font-medium text-[#64748B]">Estimated campaign cost</div>
              <div className="mt-1.5 text-2xl font-bold text-[#17212B] tabular-nums">
                ${simulation.campaignCost.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">
                {customersContacted} × ${costPerContact}
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F7F9FA] p-4">
              <div className="text-xs font-medium text-[#64748B]">Potential retained value</div>
              <div className="mt-1.5 text-2xl font-bold text-[#006D70] tabular-nums">
                ${Math.round(simulation.potentialRetainedValue).toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                ~{simulation.potentialRetainedCustomers.toFixed(1)} assumed retained accounts
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs font-medium text-[#64748B]">Simulated net benefit</div>
              <div
                className={`mt-1.5 text-2xl font-bold tabular-nums ${
                  simulation.netBenefit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                ${Math.round(simulation.netBenefit).toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">Retained value minus cost</div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs font-medium text-[#64748B]">Simulated scenario ROI</div>
              <div
                className={`mt-1.5 text-2xl font-bold tabular-nums ${
                  simulation.roiPct >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {simulation.roiPct.toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-[#64748B]">Requires A/B test to validate lift</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
