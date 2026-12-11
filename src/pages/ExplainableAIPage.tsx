import { Brain, Search, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchCustomerExplanation,
  fetchCustomers,
  fetchGlobalShap,
  type CustomerShapExplanation,
  type GlobalShapSummary,
} from '../services/api';

interface ExplainableAIPageProps {
  initialCustomerId?: string | null;
}

export function ExplainableAIPage({ initialCustomerId = null }: ExplainableAIPageProps) {
  const [globalShap, setGlobalShap] = useState<GlobalShapSummary | null>(null);
  const [customerIds, setCustomerIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialCustomerId || '');
  const [searchId, setSearchId] = useState('');
  const [customerExp, setCustomerExp] = useState<CustomerShapExplanation | null>(null);
  const [loadingGlobal, setLoadingGlobal] = useState(true);
  const [loadingCustomer, setLoadingCustomer] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCustomerId) {
      setSelectedId(initialCustomerId);
    }
  }, [initialCustomerId]);

  useEffect(() => {
    let cancelled = false;
    setLoadingGlobal(true);
    Promise.all([
      fetchGlobalShap(),
      fetchCustomers({ scope: 'heldout', limit: 40, offset: 0 }),
    ])
      .then(([shapRes, custRes]) => {
        if (cancelled) return;
        setGlobalShap(shapRes);
        const ids = custRes.customers.map((c) => c.customerID);
        setCustomerIds(ids);
        if (!initialCustomerId && ids.length > 0) {
          setSelectedId((prev) => prev || ids[0]);
        }
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load SHAP artifacts');
      })
      .finally(() => {
        if (!cancelled) setLoadingGlobal(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoadingCustomer(true);
    fetchCustomerExplanation(selectedId)
      .then((res) => {
        if (!cancelled) {
          setCustomerExp(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Customer explanation unavailable');
      })
      .finally(() => {
        if (!cancelled) setLoadingCustomer(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchId.trim();
    if (trimmed) {
      setSelectedId(trimmed);
    }
  };

  const maxGlobalImp = Math.max(
    0.01,
    ...(globalShap?.global_importance.map((g) => g.relative_importance_pct) ?? [1])
  );

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
          Explainable AI (SHAP)
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Global feature importance and individual prediction attributions computed by SHAP on the trained Telco churn model.
        </p>
      </div>

      <hr className="my-5 border-[#E2E8F0]" />

      {error && (
        <div className="mb-5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        {/* Global SHAP Importance */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4.5 w-4.5 text-[#006D70]" />
              <h2 className="text-[16px] font-bold text-[#17212B]">Global SHAP feature importance</h2>
            </div>
            {globalShap && (
              <span className="rounded-full bg-[#E6F4F4] px-2.5 py-0.5 text-xs font-semibold text-[#006D70]">
                {globalShap.model_version}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            Mean |SHAP| share across {globalShap?.sample_size ?? 400} held-out evaluations, aggregated across one-hot encoded categories.
          </p>

          {loadingGlobal ? (
            <p className="mt-6 text-xs text-[#64748B]">Loading global SHAP summary…</p>
          ) : globalShap ? (
            <div className="mt-5 space-y-3">
              {globalShap.global_importance.slice(0, 12).map((item) => (
                <div key={item.feature} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#17212B]">{item.feature}</span>
                    <span className="text-[#64748B] tabular-nums">
                      mean |SHAP| {item.mean_abs_shap.toFixed(3)} ·{' '}
                      <strong className="text-[#17212B]">{item.relative_importance_pct.toFixed(1)}%</strong>
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full bg-[#006D70]"
                      style={{ width: `${Math.max(2, (item.relative_importance_pct / maxGlobalImp) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-[11px] leading-relaxed text-[#64748B]">
                {globalShap.non_causal_note}
              </p>
            </div>
          ) : null}
        </section>

        {/* Individual Customer SHAP Explanation */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-[16px] font-bold text-[#17212B]">Individual prediction explanation</h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Select a ranked customer or enter any Customer ID from the dataset to inspect local SHAP attributions.
          </p>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <select
              aria-label="Select held-out customer"
              value={customerIds.includes(selectedId) ? selectedId : ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-9 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#17212B]"
            >
              {customerIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>

            <form onSubmit={handleLookupSubmit} className="flex gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                <input
                  id="shap-customer-lookup"
                  name="customerId"
                  type="text"
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                  placeholder="ID e.g. 5178-LMXOP"
                  className="h-9 w-44 rounded-lg border border-[#E2E8F0] bg-white pr-3 pl-8 text-xs text-[#17212B]"
                />
              </div>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#006D70] px-3 text-xs font-semibold text-white hover:bg-[#00575A]"
              >
                Explain
              </button>
            </form>
          </div>

          {loadingCustomer ? (
            <p className="mt-6 text-xs text-[#64748B]">Computing SHAP attributions…</p>
          ) : customerExp ? (
            <div className="mt-5 space-y-5">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#64748B]">Customer ID</div>
                    <div className="font-mono text-base font-bold text-[#17212B]">
                      {customerExp.customerID}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-[#64748B]">Predicted churn risk</div>
                    <div className="text-xl font-bold text-[#006D70] tabular-nums">
                      {(customerExp.riskScore * 100).toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-3 border-t border-[#E2E8F0] pt-2 text-xs text-[#64748B] tabular-nums">
                  <span>Base log-odds: {customerExp.base_value_log_odds.toFixed(3)}</span>
                  <span>·</span>
                  <span>Predicted log-odds: {customerExp.predicted_log_odds.toFixed(3)}</span>
                  <span>·</span>
                  <span>
                    Actual outcome:{' '}
                    <strong className="text-[#17212B]">
                      {customerExp.historicalChurn ? 'Churned' : 'Retained'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#DC2626]">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Top factors increasing risk
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {customerExp.top_increasing_factors.length === 0 ? (
                      <li className="text-[#64748B]">No positive risk-increasing contributions.</li>
                    ) : (
                      customerExp.top_increasing_factors.map((f) => (
                        <li
                          key={f.feature}
                          className="flex items-start justify-between gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5"
                        >
                          <span className="leading-snug text-[#17212B]">{f.description}</span>
                          <span className="shrink-0 font-mono font-semibold text-[#DC2626] tabular-nums">
                            +{f.shap_value.toFixed(3)}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#16A34A]">
                    <TrendingDown className="h-3.5 w-3.5" />
                    Top factors decreasing risk
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {customerExp.top_decreasing_factors.length === 0 ? (
                      <li className="text-[#64748B]">No negative risk-decreasing contributions.</li>
                    ) : (
                      customerExp.top_decreasing_factors.map((f) => (
                        <li
                          key={f.feature}
                          className="flex items-start justify-between gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5"
                        >
                          <span className="leading-snug text-[#17212B]">{f.description}</span>
                          <span className="shrink-0 font-mono font-semibold text-[#16A34A] tabular-nums">
                            {f.shap_value.toFixed(3)}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>

              {/* Bidirectional SHAP Contribution Bar Chart */}
              <div>
                <div className="mb-2 text-xs font-bold text-[#17212B]">
                  Feature contribution chart (log-odds shift)
                </div>
                <div className="space-y-1.5">
                  {(() => {
                    const top10 = customerExp.all_contributions.slice(0, 10);
                    const maxAbs = Math.max(0.05, ...top10.map((c) => c.abs_shap));
                    return top10.map((c) => {
                      const pct = Math.min(100, (c.abs_shap / maxAbs) * 100);
                      const positive = c.shap_value >= 0;
                      return (
                        <div key={c.feature} className="grid grid-cols-[140px_1fr_56px] items-center gap-2 text-xs">
                          <span className="truncate font-medium text-[#17212B]" title={c.description}>
                            {c.feature}
                          </span>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(2, pct)}%`,
                                backgroundColor: positive ? '#DC2626' : '#16A34A',
                              }}
                            />
                          </div>
                          <span
                            className={`text-right font-mono font-semibold tabular-nums ${
                              positive ? 'text-[#DC2626]' : 'text-[#16A34A]'
                            }`}
                          >
                            {positive ? `+${c.shap_value.toFixed(2)}` : c.shap_value.toFixed(2)}
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3 text-[11px] text-[#64748B]">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span>{customerExp.non_causal_note}</span>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
