import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { NavTab } from '../types/dataset';

export type DataSourceMode = 'loading' | 'live' | 'fallback' | 'local';

interface TopBarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  dataSourceMode: DataSourceMode;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'import', label: 'Import & Analyze' },
  { id: 'predictions', label: 'Churn Predictions' },
  { id: 'performance', label: 'Model Performance' },
];

const STATUS_META: Record<DataSourceMode, { label: string; dotClass: string; badgeClass: string }> = {
  loading: {
    label: 'Connecting API…',
    dotClass: 'bg-gray-400',
    badgeClass: 'border-gray-200 bg-gray-50 text-gray-600',
  },
  live: {
    label: 'Live API',
    dotClass: 'bg-emerald-600',
    badgeClass: 'border-emerald-200 bg-emerald-50/70 text-emerald-800',
  },
  fallback: {
    label: 'Demo data (API offline)',
    dotClass: 'bg-amber-600',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  local: {
    label: 'Local CSV / sample',
    dotClass: 'bg-sky-600',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
  },
};

export function TopBar({ activeTab, onTabChange, dataSourceMode }: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const status = STATUS_META[dataSourceMode];

  const handleSelect = (tab: NavTab) => {
    onTabChange(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-6 lg:px-8">
        <div className="flex items-center gap-6 min-w-0">
          {/* Brand Zone: single clean wordmark with RetainIQ R icon */}
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0D7A74] text-sm font-bold text-white">
              R
            </span>
            <span className="text-[17px] font-bold tracking-tight text-gray-900">RetainIQ</span>
          </button>

          <span className="hidden h-5 w-px bg-gray-200 md:inline-block" aria-hidden="true" />

          {/* Desktop Navigation Tabs */}
          <nav className="hidden md:flex items-center gap-2" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A74] ${
                    isActive
                      ? 'bg-[#E6F4F1] font-semibold text-[#0D7A74]'
                      : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${status.badgeClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${status.dotClass}`} aria-hidden="true" />
            <span>{status.label}</span>
          </div>

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <nav
          className="border-t border-gray-200 bg-white px-6 py-3 md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#E6F4F1] font-semibold text-[#0D7A74]'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
