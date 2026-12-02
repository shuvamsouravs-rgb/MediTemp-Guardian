import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Building2,
  Cpu,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Pill,
  Settings,
  ShieldCheck,
  Truck,
  User,
  X,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { formatISTDateTime } from '@/shared/northeast';

export type NavPageId =
  | 'authority'
  | 'map'
  | 'dashboard'
  | 'live'
  | 'shipments'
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
  { id: 'map', label: 'NE India GPS Map', icon: MapPin },
  { id: 'dashboard', label: 'Thermal Overview', icon: LayoutDashboard },
  { id: 'live', label: 'Live Monitoring', icon: Activity },
  { id: 'shipments', label: 'Shipments', icon: Truck },
  { id: 'medicines', label: 'Medicine Profiles', icon: Pill },
  { id: 'alerts', label: 'Alert Queue', icon: Bell },
  { id: 'reports', label: 'Compliance Reports', icon: FileBarChart2 },
  { id: 'devices', label: 'ESP32 & GPS Devices', icon: Cpu },
  { id: 'settings', label: 'Settings & Users', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({ activePage, onNavigate, children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { state, nowMs, currentUser, activeDevice, unacknowledgedCount, wsConnected, logout } = useMediTemp();

  const isDemo = state?.settings.operation_mode === 'DEMO';
  const devStatus = activeDevice?.connection_status ?? 'OFFLINE';

  const statusTone =
    devStatus === 'ONLINE'
      ? isDemo
        ? 'text-amber-300'
        : 'text-emerald-400'
      : devStatus === 'DATA_STALE'
      ? 'text-amber-400'
      : 'text-red-400';

  const statusLabel = isDemo
    ? `SIMULATED DATA · ${devStatus}`
    : `${activeDevice?.id ?? 'ESP32'} · ${devStatus.replaceAll('_', ' ')}`;

  const handleNav = (id: NavPageId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const formattedDateTime = formatISTDateTime(nowMs);

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#1E3356] bg-[#081224] no-print">
        {/* Brand Header */}
        <div className="h-16 px-5 flex items-center gap-3 border-b border-[#1E3356] shrink-0">
          <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center text-slate-950 shrink-0 shadow-[0_0_16px_rgba(6,182,212,0.3)]">
            <ShieldCheck className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold font-display text-white tracking-tight truncate">
              MediTemp Guardian
            </p>
            <p className="text-[11px] text-slate-400 truncate">NE India Authority Portal</p>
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
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#122647] text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-300 hover:bg-[#0E1C36] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && unacknowledgedCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-red-300 tabular-nums">
                    {unacknowledgedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Hardware Stream Status & Sign Out */}
        <div className="p-4 border-t border-[#1E3356] text-xs space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span>Realtime Stream</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <span
                className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}
              />
              {wsConnected ? 'WS Live' : 'Reconnecting'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            {isDemo ? 'Mode A: Demo Simulation' : 'Mode B: ESP32 Live IoT'}
          </p>
          <button
            onClick={logout}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#1E3356] text-slate-300 hover:text-white hover:bg-[#0E1C36] cursor-pointer text-xs"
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
            className="fixed inset-0 bg-[#030712]/80 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#081224] border-r border-[#1E3356] flex flex-col h-full z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#1E3356]">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center text-slate-950">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold font-display text-white">MediTemp Guardian</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#10203C]"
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
                    className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#122647] text-cyan-300 border border-cyan-500/30'
                        : 'text-slate-300 hover:bg-[#0E1C36] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'alerts' && unacknowledgedCount > 0 && (
                      <span className="font-mono text-xs font-bold text-red-400">{unacknowledgedCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#1E3356]">
              <button
                onClick={logout}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-[#1E3356] text-slate-300 hover:text-white text-xs"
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
        <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-[#1E3356] bg-[#060D1A]/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:bg-[#10203C] hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-5 w-5 text-cyan-400 shrink-0" />
              <span className="text-sm font-bold font-display text-white truncate">MediTemp Guardian</span>
            </div>
            <div className="hidden lg:flex items-center gap-3 text-xs">
              <span className="font-medium text-slate-200 whitespace-nowrap">
                {NAV_ITEMS.find((n) => n.id === activePage)?.label}
              </span>
              <span className="text-slate-600">·</span>
              <span className={`font-mono font-medium whitespace-nowrap ${statusTone}`}>{statusLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline-block font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
              {formattedDateTime}
            </span>

            <button
              onClick={() => onNavigate('alerts')}
              className="relative p-2 rounded-lg text-slate-300 hover:bg-[#10203C] hover:text-white transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="View alerts"
            >
              <Bell className="h-4 w-4" />
              {unacknowledgedCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />
              )}
            </button>

            <button
              onClick={() => onNavigate('settings')}
              className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-[#1E3356] bg-[#0B162B] hover:bg-[#122340] transition-colors cursor-pointer shrink-0"
            >
              <div className="h-6 w-6 rounded-md bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
                <User className="h-3.5 w-3.5" />
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-xs font-medium text-slate-100 whitespace-nowrap">
                  {currentUser?.name ?? 'Operator'}
                </p>
                <p className="text-[10px] text-slate-400 capitalize whitespace-nowrap">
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
