import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Building2,
  Cpu,
  FileBarChart2,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Pill,
  Settings,
  ShieldCheck,
  Snowflake,
  Sun,
  Truck,
  User,
  X,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { useTheme } from '@/src/context/ThemeContext';
import { formatISTDateTime } from '@/shared/northeast';

export type NavPageId =
  | 'authority'
  | 'map'
  | 'dashboard'
  | 'live'
  | 'shipments'
  | 'passports'
  | 'medicines'
  | 'alerts'
  | 'reports'
  | 'devices'
  | 'settings';

interface AppShellProps {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavPageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'authority', label: 'Authority Command', icon: Building2 },
  { id: 'map', label: 'Eastern India GPS Map', icon: MapPin },
  { id: 'dashboard', label: 'Thermal Overview', icon: LayoutDashboard },
  { id: 'live', label: 'Live Monitoring', icon: Activity },
  { id: 'shipments', label: 'Shipments', icon: Truck },
  { id: 'passports', label: 'Evidence Passports', icon: FileCheck2 },
  { id: 'medicines', label: 'Medicine Profiles', icon: Pill },
  { id: 'alerts', label: 'Alert Queue', icon: Bell },
  { id: 'reports', label: 'Compliance Reports', icon: FileBarChart2 },
  { id: 'devices', label: 'ESP32 & GPS Devices', icon: Cpu },
  { id: 'settings', label: 'Settings & Users', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({ activePage, onNavigate, children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { state, nowMs, currentUser, activeDevice, unacknowledgedCount, wsConnected, logout, saveThemePreference } =
    useMediTemp();
  const { resolvedTheme } = useTheme();

  const isDemo = state?.settings.operation_mode === 'DEMO';
  const devStatus = activeDevice?.connection_status ?? 'OFFLINE';

  const statusTone =
    devStatus === 'ONLINE'
      ? isDemo
        ? 'text-[#D97706] dark:text-amber-300'
        : 'text-emerald-600 dark:text-emerald-400'
      : devStatus === 'DATA_STALE'
      ? 'text-[#D97706] dark:text-amber-400'
      : 'text-[#E5484D] dark:text-red-400';

  const statusLabel = isDemo
    ? `SIMULATED DATA · ${devStatus}`
    : `${activeDevice?.id ?? 'ESP32'} · ${devStatus.replaceAll('_', ' ')}`;

  const handleNav = (id: NavPageId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const handleToggleTheme = () => {
    saveThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const formattedDateTime = formatISTDateTime(nowMs);

  return (
    <div className="min-h-screen text-[var(--mt-text)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface)] backdrop-blur-xl shadow-[4px_0_24px_-16px_rgba(23,37,84,0.12)] dark:shadow-none no-print">
        {/* Brand Header */}
        <div className="h-16 px-5 flex items-center gap-3 border-b border-[var(--mt-border)] bg-[#FFF9F0]/60 dark:bg-transparent shrink-0">
          <div className="h-9 w-9 rounded-xl dark:rounded-lg bg-gradient-to-br from-[#172554] via-[#4169E1] to-[#6366F1] dark:from-violet-500 dark:to-purple-600 flex items-center justify-center text-white shrink-0 shadow-md dark:shadow-[0_0_18px_rgba(168,85,247,0.45)]">
            {resolvedTheme === 'dark' ? (
              <ShieldCheck className="h-5 w-5 stroke-[2.2]" />
            ) : (
              <Snowflake className="h-5 w-5 stroke-[2.2]" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold font-display text-[var(--mt-text)] tracking-tight truncate">
              MediTemp Guardian
            </p>
            <p className="text-[11px] text-[var(--mt-text-muted)] truncate">Eastern India Authority</p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl dark:rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-[#4169E1] to-[#5B7CFA] text-white border border-[#4169E1] shadow-[0_8px_18px_-8px_rgba(65,105,225,0.65)] dark:bg-none dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-violet-400/40 dark:shadow-none'
                    : 'text-[#172554]/80 hover:bg-[#F0EBFF]/80 hover:text-[#172554] dark:text-[var(--mt-text-muted)] dark:hover:bg-[var(--mt-surface-alt)] dark:hover:text-[var(--mt-text)] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? 'text-white dark:text-[var(--mt-accent)]'
                        : 'text-[#4169E1]/80 dark:text-[var(--mt-text-subtle)]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && unacknowledgedCount > 0 && (
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full dark:px-0 dark:py-0 dark:bg-transparent ${
                      active
                        ? 'bg-white/20 text-white dark:text-red-300'
                        : 'bg-[#FEECEC] text-[#E5484D] dark:text-red-300'
                    }`}
                  >
                    {unacknowledgedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Hardware Stream Status & Sign Out */}
        <div className="p-4 border-t border-[var(--mt-border)] bg-[#FFF9F0]/65 dark:bg-transparent text-xs space-y-2">
          <div className="flex items-center justify-between text-[var(--mt-text-muted)]">
            <span>Realtime Stream</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <span
                className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-[#F59E0B] dark:bg-amber-500'}`}
              />
              {wsConnected ? 'WS Live' : 'Reconnecting'}
            </span>
          </div>
          <p className="text-[11px] text-[var(--mt-text-subtle)] truncate">
            {isDemo ? 'Mode A: Demo Simulation' : 'Mode B: ESP32 Live IoT'}
          </p>
          <button
            onClick={logout}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl dark:rounded-lg border border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-solid)] text-[var(--mt-text-muted)] hover:text-[#172554] dark:hover:text-[var(--mt-text)] hover:bg-[#EAF4FF] dark:hover:bg-[var(--mt-surface-alt)] cursor-pointer text-xs transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Switch Portal / Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50 dark:bg-[#030414]/80 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#FFFFFF] dark:bg-[var(--mt-surface-solid)] border-r border-[var(--mt-border)] flex flex-col h-full z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--mt-border)] bg-[#FFF9F0]/60 dark:bg-transparent">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl dark:rounded-lg bg-gradient-to-br from-[#172554] via-[#4169E1] to-[#6366F1] dark:from-violet-500 dark:to-purple-600 flex items-center justify-center text-white">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold font-display text-[var(--mt-text)]">MediTemp Guardian</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-[var(--mt-text-muted)] hover:text-[var(--mt-text)] hover:bg-[var(--mt-surface-alt)]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl dark:rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#4169E1] to-[#5B7CFA] text-white border border-[#4169E1] dark:bg-none dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-violet-400/40'
                        : 'text-[#172554]/80 hover:bg-[#F0EBFF]/80 hover:text-[#172554] dark:text-[var(--mt-text-muted)] dark:hover:bg-[var(--mt-surface-alt)] dark:hover:text-[var(--mt-text)]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'alerts' && unacknowledgedCount > 0 && (
                      <span
                        className={`font-mono text-xs font-bold px-2 py-0.5 rounded-full dark:px-0 dark:py-0 dark:bg-transparent ${
                          active ? 'bg-white/20 text-white dark:text-red-400' : 'bg-[#FEECEC] text-[#E5484D] dark:text-red-400'
                        }`}
                      >
                        {unacknowledgedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[var(--mt-border)]">
              <button
                onClick={logout}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-[var(--mt-border)] text-[var(--mt-text-muted)] hover:text-[var(--mt-text)] text-xs cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Viewport Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-[var(--mt-border)] bg-[#FFFFFF]/95 dark:bg-[var(--mt-surface)] backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[var(--mt-text-muted)] hover:bg-[var(--mt-surface-alt)] hover:text-[var(--mt-text)] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-5 w-5 text-[var(--mt-accent)] shrink-0" />
              <span className="text-sm font-bold font-display text-[var(--mt-text)] truncate">MediTemp Guardian</span>
            </div>
            <div className="hidden lg:flex items-center gap-3 text-xs">
              <span className="font-semibold dark:font-medium text-[var(--mt-text)] whitespace-nowrap">
                {NAV_ITEMS.find((n) => n.id === activePage)?.label}
              </span>
              <span className="text-[var(--mt-text-subtle)]">·</span>
              <span
                className={`font-mono font-medium whitespace-nowrap px-2.5 py-0.5 rounded-full bg-[#FFF9F0] border border-[#DCE6F5] dark:bg-transparent dark:border-transparent dark:px-0 dark:py-0 ${statusTone}`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline-block font-mono text-xs text-[var(--mt-text-muted)] tabular-nums whitespace-nowrap">
              {formattedDateTime}
            </span>

            {/* Navbar Light / Dark Mode Switch */}
            <button
              type="button"
              onClick={handleToggleTheme}
              title={resolvedTheme === 'dark' ? 'Switch to Light Medical Theme' : 'Switch to Dark Telemetry Theme'}
              aria-label="Toggle Light or Dark Theme"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl dark:rounded-lg border border-[var(--mt-border)] bg-[#EAF4FF] dark:bg-[var(--mt-surface-solid)] text-[var(--mt-text)] hover:bg-[#DCEBFF] dark:hover:bg-[var(--mt-surface-alt)] transition-colors cursor-pointer text-xs font-medium min-h-[36px]"
            >
              {resolvedTheme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#4169E1]" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              onClick={() => onNavigate('alerts')}
              className="relative p-2 rounded-xl dark:rounded-lg text-[var(--mt-text-muted)] hover:bg-[#EAF4FF] dark:hover:bg-[var(--mt-surface-alt)] hover:text-[#172554] dark:hover:text-[var(--mt-text)] transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="View alerts"
            >
              <Bell className="h-4 w-4" />
              {unacknowledgedCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#E5484D] dark:bg-red-500" />
              )}
            </button>

            <button
              onClick={() => onNavigate('settings')}
              className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-xl dark:rounded-lg border border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-solid)] hover:bg-[#F0EBFF]/75 dark:hover:bg-[var(--mt-surface-alt)] transition-colors cursor-pointer shrink-0"
            >
              <div className="h-6 w-6 rounded-md bg-[#F0EBFF] dark:bg-[var(--mt-accent-soft)] text-[#4169E1] dark:text-[var(--mt-accent-text)] flex items-center justify-center">
                <User className="h-3.5 w-3.5" />
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-xs font-medium text-[var(--mt-text)] whitespace-nowrap">
                  {currentUser?.name ?? 'Operator'}
                </p>
                <p className="text-[10px] text-[var(--mt-text-muted)] capitalize whitespace-nowrap">
                  {currentUser?.role ?? 'authority'}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
