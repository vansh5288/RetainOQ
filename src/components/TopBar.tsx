import {
  Activity,
  BarChart3,
  Briefcase,
  Brain,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { NavTab } from '../types/dataset';

export type DataSourceMode = 'loading' | 'live' | 'fallback' | 'local';

export const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  group: 'Data' | 'Modeling' | 'Decisioning';
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', group: 'Data', icon: LayoutDashboard },
  { id: 'import', label: 'Import & Analyze', group: 'Data', icon: Database },
  { id: 'quality', label: 'Data Quality', group: 'Data', icon: ShieldCheck },
  { id: 'predictions', label: 'Churn Predictions', group: 'Modeling', icon: TrendingUp },
  { id: 'explorer', label: 'Customer Explorer', group: 'Modeling', icon: Users },
  { id: 'performance', label: 'Model Performance', group: 'Modeling', icon: Activity },
  { id: 'explainability', label: 'Explainable AI', group: 'Modeling', icon: Brain },
  { id: 'insights', label: 'Business Insights', group: 'Decisioning', icon: Briefcase },
  { id: 'reports', label: 'Reports', group: 'Decisioning', icon: FileSpreadsheet },
];

const STATUS_META: Record<DataSourceMode, { label: string; dotClass: string; badgeClass: string }> = {
  loading: {
    label: 'Connecting API…',
    dotClass: 'bg-[#64748B]',
    badgeClass: 'border-[#E2E8F0] bg-[#F7F9FA] text-[#64748B]',
  },
  live: {
    label: 'Live API',
    dotClass: 'bg-[#16A34A]',
    badgeClass: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
  },
  fallback: {
    label: 'Demo data (API offline)',
    dotClass: 'bg-[#F59E0B]',
    badgeClass: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  },
  local: {
    label: 'Local CSV / sample',
    dotClass: 'bg-[#139D91]',
    badgeClass: 'border-[#99F6E4] bg-[#F0FDFA] text-[#006D70]',
  },
};

interface TopBarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  dataSourceMode: DataSourceMode;
  datasetName: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export function TopBar({
  activeTab,
  onTabChange,
  dataSourceMode,
  datasetName,
  sidebarCollapsed,
  onToggleSidebar,
}: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const status = STATUS_META[dataSourceMode];

  const handleSelect = (tab: NavTab) => {
    onTabChange(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
      <div className="flex h-14 items-center justify-between gap-4 px-4 lg:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F7F9FA] hover:text-[#17212B]"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006D70]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#006D70] text-sm font-bold text-white">
              R
            </span>
            <span className="text-[17px] font-bold tracking-tight text-[#17212B]">RetainIQ</span>
          </button>

          <span className="hidden h-5 w-px bg-[#E2E8F0] sm:inline-block" aria-hidden="true" />

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#64748B] min-w-0">
            <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[#006D70]" aria-hidden="true" />
            <span className="truncate font-medium text-[#17212B]">{datasetName}</span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${status.badgeClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${status.dotClass}`} aria-hidden="true" />
            <span>{status.label}</span>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F7F9FA] lg:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          className="border-t border-[#E2E8F0] bg-white px-4 py-3 lg:hidden"
          aria-label="Mobile navigation"
        >
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#E6F4F4] font-semibold text-[#006D70]'
                      : 'text-[#17212B] hover:bg-[#F7F9FA]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}

interface SidebarNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  collapsed: boolean;
}

export function SidebarNav({ activeTab, onTabChange, collapsed }: SidebarNavProps) {
  const groups: Array<'Data' | 'Modeling' | 'Decisioning'> = ['Data', 'Modeling', 'Decisioning'];

  return (
    <aside
      className={`hidden lg:flex shrink-0 flex-col border-r border-[#E2E8F0] bg-white transition-all duration-200 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <nav className="flex-1 space-y-5 p-3" aria-label="Primary navigation">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group);
          return (
            <div key={group}>
              {!collapsed && (
                <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {group}
                </div>
              )}
              <div className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onTabChange(item.id)}
                      title={collapsed ? item.label : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006D70] ${
                        isActive
                          ? 'bg-[#E6F4F4] font-semibold text-[#006D70]'
                          : 'text-[#17212B] hover:bg-[#F7F9FA]'
                      } ${collapsed ? 'justify-center px-2' : ''}`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#006D70]' : 'text-[#64748B]'}`}
                        aria-hidden="true"
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
