import { ChevronLeft, ChevronRight, Search, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchCustomerExplanation,
  fetchCustomers,
  type CustomerDirectoryItem,
  type CustomerShapExplanation,
} from '../services/api';

interface CustomerExplorerPageProps {
  onInspectInShap?: (customerId: string) => void;
}

export function CustomerExplorerPage({ onInspectInShap }: CustomerExplorerPageProps) {
  const [search, setSearch] = useState('');
  const [contract, setContract] = useState('all');
  const [internetService, setInternetService] = useState('all');
  const [scope, setScope] = useState<'heldout' | 'all'>('heldout');
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const [customers, setCustomers] = useState<CustomerDirectoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<CustomerShapExplanation | null>(null);
  const [expLoading, setExpLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchCustomers({
      search,
      contract,
      internet_service: internetService,
      scope,
      limit,
      offset,
    })
      .then((res) => {
        if (cancelled) return;
        setCustomers(res.customers);
        setTotal(res.total);
        if (res.customers.length > 0 && !res.customers.some((c) => c.customerID === selectedId)) {
          setSelectedId(res.customers[0].customerID);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load customer directory');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, contract, internetService, scope, offset]);

  useEffect(() => {
    if (!selectedId) {
      setExplanation(null);
      return;
    }
    let cancelled = false;
    setExpLoading(true);
    fetchCustomerExplanation(selectedId)
      .then((res) => {
        if (!cancelled) setExplanation(res);
      })
      .catch(() => {
        if (!cancelled) setExplanation(null);
      })
      .finally(() => {
        if (!cancelled) setExpLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
            Customer explorer
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Search and inspect individual Telco customer records stored in SQLite (<span className="font-mono text-[#17212B]">data/churn.db</span>).
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#E2E8F0]/60 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setScope('heldout');
              setOffset(0);
            }}
            className={`rounded-md px-3 py-1.5 font-medium ${
              scope === 'heldout' ? 'bg-white font-semibold text-[#17212B] shadow-xs' : 'text-[#64748B]'
            }`}
          >
            Held-out test set
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('all');
              setOffset(0);
            }}
            className={`rounded-md px-3 py-1.5 font-medium ${
              scope === 'all' ? 'bg-white font-semibold text-[#17212B] shadow-xs' : 'text-[#64748B]'
            }`}
          >
            All historical (7,043)
          </button>
        </div>
      </div>

      <hr className="my-5 border-[#E2E8F0]" />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Search customer ID or payment..."
            className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pr-3 pl-9 text-sm text-[#17212B] placeholder:text-[#94A3B8] focus:border-[#006D70] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by contract"
          value={contract}
          onChange={(e) => {
            setContract(e.target.value);
            setOffset(0);
          }}
          className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#17212B]"
        >
          <option value="all">All contracts</option>
          <option value="Month-to-month">Month-to-month</option>
          <option value="One year">One year</option>
          <option value="Two year">Two year</option>
        </select>

        <select
          aria-label="Filter by internet service"
          value={internetService}
          onChange={(e) => {
            setInternetService(e.target.value);
            setOffset(0);
          }}
          className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#17212B]"
        >
          <option value="all">All internet services</option>
          <option value="Fiber optic">Fiber optic</option>
          <option value="DSL">DSL</option>
          <option value="No">No internet</option>
        </select>

        <span className="ml-auto text-xs text-[#64748B] tabular-nums">
          {total.toLocaleString()} matching accounts
        </span>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
          {error}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3 items-start">
        <section className="lg:col-span-2 rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 pr-3">Customer ID</th>
                  <th className="px-3 py-2.5">Contract</th>
                  <th className="px-3 py-2.5">Internet</th>
                  <th className="px-3 py-2.5 text-right">Tenure</th>
                  <th className="px-3 py-2.5 text-right">Monthly</th>
                  <th className="px-3 py-2.5 text-right">Model Risk</th>
                  <th className="py-2.5 pl-3 text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[#64748B]">
                      Loading customer records…
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[#64748B]">
                      No customers matched your filter criteria.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => {
                    const isSelected = c.customerID === selectedId;
                    return (
                      <tr
                        key={c.customerID}
                        onClick={() => setSelectedId(c.customerID)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#E6F4F4]/50' : 'hover:bg-[#F7F9FA]'
                        }`}
                      >
                        <td className="py-3 pr-3 font-mono font-semibold text-[#17212B]">
                          {c.customerID}
                        </td>
                        <td className="px-3 py-3 text-[#64748B]">{c.contract}</td>
                        <td className="px-3 py-3 text-[#64748B]">{c.internetService ?? '—'}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{c.tenure} mo</td>
                        <td className="px-3 py-3 text-right tabular-nums">${c.monthlyCharges.toFixed(2)}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-[#006D70]">
                          {c.riskScore !== null ? `${(c.riskScore * 100).toFixed(1)}%` : 'Train split'}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              c.historicalChurn
                                ? 'bg-[#FEE2E2] text-[#DC2626]'
                                : 'bg-[#DCFCE7] text-[#15803D]'
                            }`}
                          >
                            {c.historicalChurn ? 'Churned' : 'Retained'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B] tabular-nums">
            <span>
              Page {currentPage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset <= 0}
                onClick={() => setOffset((o) => Math.max(0, o - limit))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 font-medium text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={offset + limit >= total}
                onClick={() => setOffset((o) => o + limit)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 font-medium text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Customer Detail & SHAP Summary Card */}
        <aside className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4.5 w-4.5 text-[#006D70]" />
            <h2 className="text-[16px] font-bold text-[#17212B]">Customer profile</h2>
          </div>

          {expLoading ? (
            <p className="mt-4 text-xs text-[#64748B]">Computing SHAP explanation…</p>
          ) : explanation ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-[#17212B]">
                    {explanation.customerID}
                  </span>
                  <span className="text-lg font-bold text-[#006D70] tabular-nums">
                    {(explanation.riskScore * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1 text-xs text-[#64748B]">
                  {explanation.inHeldoutSet ? 'Held-out evaluation customer' : 'Training split customer'} · Observed:{' '}
                  <strong className="text-[#17212B]">
                    {explanation.historicalChurn ? 'Churned' : 'Retained'}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-[#E2E8F0] p-2.5">
                  <div className="text-[#64748B]">Contract</div>
                  <div className="font-semibold text-[#17212B]">{explanation.attributes.Contract}</div>
                </div>
                <div className="rounded-md border border-[#E2E8F0] p-2.5">
                  <div className="text-[#64748B]">Tenure</div>
                  <div className="font-semibold text-[#17212B] tabular-nums">
                    {explanation.attributes.tenure} mo
                  </div>
                </div>
                <div className="rounded-md border border-[#E2E8F0] p-2.5">
                  <div className="text-[#64748B]">Monthly Charges</div>
                  <div className="font-semibold text-[#17212B] tabular-nums">
                    ${explanation.attributes.MonthlyCharges.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-md border border-[#E2E8F0] p-2.5">
                  <div className="text-[#64748B]">Internet</div>
                  <div className="font-semibold text-[#17212B]">
                    {explanation.attributes.InternetService}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#17212B]">Top SHAP contributing factors</div>
                <div className="mt-2 space-y-1.5 text-xs">
                  {explanation.top_increasing_factors.slice(0, 3).map((f) => (
                    <div key={f.feature} className="flex items-center justify-between rounded bg-[#FEF2F2] px-2.5 py-1.5">
                      <span className="truncate pr-2 text-[#17212B]">{f.description}</span>
                      <span className="font-mono font-semibold text-[#DC2626] tabular-nums">
                        +{f.shap_value.toFixed(2)}
                      </span>
                    </div>
                  ))}
                  {explanation.top_decreasing_factors.slice(0, 2).map((f) => (
                    <div key={f.feature} className="flex items-center justify-between rounded bg-[#F0FDF4] px-2.5 py-1.5">
                      <span className="truncate pr-2 text-[#17212B]">{f.description}</span>
                      <span className="font-mono font-semibold text-[#16A34A] tabular-nums">
                        {f.shap_value.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {onInspectInShap && (
                <button
                  type="button"
                  onClick={() => onInspectInShap(explanation.customerID)}
                  className="w-full rounded-lg border border-[#006D70] bg-white px-3 py-2 text-xs font-semibold text-[#006D70] hover:bg-[#E6F4F4]/50"
                >
                  Open full SHAP waterfall →
                </button>
              )}
            </div>
          ) : (
            <p className="mt-4 text-xs text-[#64748B]">
              Select a customer from the table to inspect full account attributes and SHAP drivers.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
