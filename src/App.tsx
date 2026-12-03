import React, { useMemo, useState } from 'react';
import { Toaster } from 'sonner';
import { KeyRound, ShieldAlert, LogOut } from 'lucide-react';
import { ThemeProvider, useTheme } from '@/src/context/ThemeContext';
import { MediTempProvider, useMediTemp } from '@/src/context/MediTempContext';
import { AppShell, NavPageId } from '@/src/components/AppShell';
import { LoginPortalPage } from '@/src/pages/LoginPortalPage';
import { DriverPortalPage } from '@/src/pages/DriverPortalPage';
import { AuthorityPortalPage } from '@/src/pages/AuthorityPortalPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { LiveMonitoringPage } from '@/src/pages/LiveMonitoringPage';
import { ShipmentsPage } from '@/src/pages/ShipmentsPage';
import { MedicineProfilesPage } from '@/src/pages/MedicineProfilesPage';
import { AlertsPage } from '@/src/pages/AlertsPage';
import { ReportsPage } from '@/src/pages/ReportsPage';
import { DevicesPage } from '@/src/pages/DevicesPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { NortheastMap } from '@/src/components/NortheastMap';
import { ShipmentDetailModal } from '@/src/components/ShipmentDetailModal';
import { EASTERN_INDIA_STATES, NortheastState } from '@/shared/northeast';
import { ShipmentRecord, evaluateTemperatureSafety, isAuthorityRole } from '@/shared/safety';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';

function FullMapPage() {
  const { state, nowMs } = useMediTemp();
  const [selectedState, setSelectedState] = useState<NortheastState | 'ALL'>('ALL');
  const [selectedShipment, setSelectedShipment] = useState<ShipmentRecord | null>(null);

  const entries = useMemo(() => {
    if (!state) return [];
    const staleTimeout = state.settings.stale_timeout_seconds ?? 20;
    return state.shipments
      .filter((s) => s.status !== 'Completed')
      .filter((s) => selectedState === 'ALL' || s.origin_state === selectedState || s.destination_state === selectedState)
      .map((shipment) => {
        const device = state.devices.find((d) => d.id === shipment.device_id);
        const medicine = state.medicines.find((m) => m.id === shipment.medicine_id);
        const evalRes = evaluateTemperatureSafety({
          temperature: device?.current_temperature ?? null,
          sensorConnected: device?.sensor_connected ?? false,
          lastTimestamp: device?.last_seen ?? null,
          staleTimeoutSeconds: staleTimeout,
          profile: medicine,
          deviceConnectionStatus: device?.connection_status,
          nowMs,
        });
        return {
          shipment,
          device,
          medicine,
          status: evalRes.status,
          gpsTrail: (state.gps_trails || []).filter((g) => g.shipment_id === shipment.id),
        };
      });
  }, [state, selectedState, nowMs]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
          Eastern India Live GPS Tracking Map
        </h2>
        <p className="text-sm text-[var(--mt-text-muted)]">
          Real-time pharmaceutical vehicle positions, regional medical hubs and shipment routes across Odisha, West Bengal, Bihar and Jharkhand.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setSelectedState('ALL')}
          className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer transition-colors ${
            selectedState === 'ALL'
              ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-accent)] dark:shadow-none'
              : 'bg-[#FFFFFF] text-[#172554]/80 border border-[var(--mt-border)] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface-solid)] dark:text-[var(--mt-text-muted)] dark:hover:text-[var(--mt-text)]'
          }`}
        >
          All Eastern States
        </button>
        {EASTERN_INDIA_STATES.map((st) => (
          <button
            key={st}
            onClick={() => setSelectedState(st)}
            className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              selectedState === st
                ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-accent)] dark:shadow-none'
                : 'bg-[#FFFFFF] text-[#172554]/80 border border-[var(--mt-border)] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface-solid)] dark:text-[var(--mt-text-muted)] dark:hover:text-[var(--mt-text)]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <Card className="bg-[#FFFFFF] dark:bg-[var(--mt-surface)]">
        <CardHeader className="pb-2">
          <CardTitle>Active Regional Fleet Map</CardTitle>
          <CardDescription>
            Markers reflect live temperature safety &amp; GPS connectivity. Click any marker for details.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NortheastMap
            entries={entries}
            selectedState={selectedState}
            height={580}
            nowMs={nowMs}
            staleTimeoutSeconds={state?.settings.stale_timeout_seconds ?? 20}
            onSelectShipment={(shipmentId) => {
              const found = state?.shipments.find((s) => s.id === shipmentId) ?? null;
              setSelectedShipment(found);
            }}
          />
        </CardContent>
      </Card>

      <ShipmentDetailModal shipment={selectedShipment} onClose={() => setSelectedShipment(null)} />
    </div>
  );
}

function ForcePasswordChangeGate() {
  const { currentUser, changeOwnPassword, logout } = useMediTemp();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await changeOwnPassword(null, newPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Failed to update password.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 cold-chain-lattice">
      <Card className="w-full max-w-md border-[#F59E0B]/45 dark:border-amber-500/40 shadow-2xl">
        <CardHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="h-10 w-10 rounded-xl bg-[#FFF0E3] border border-[#FCD4AF] text-[#D97706] dark:bg-amber-500/15 dark:border-amber-500/40 flex items-center justify-center dark:text-amber-300">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Password Change Required</CardTitle>
              <CardDescription>First-login security enforcement</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-[var(--mt-text-muted)] mb-4">
            Welcome <span className="font-semibold text-[var(--mt-text)]">{currentUser?.name}</span> ({currentUser?.email}). Your provisioned account requires setting a private permanent password (minimum 8 characters) before accessing live cold-chain telemetry.
          </p>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="text-xs font-medium text-[var(--mt-text-muted)] mb-1 block">New Password</label>
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--mt-text-muted)] mb-1 block">Confirm New Password</label>
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
            </div>
            {error && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-600 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="flex items-center gap-2 pt-2">
              <Button type="submit" className="flex-1" disabled={submitting}>
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Updating...' : 'Set Password & Continue'}
              </Button>
              <Button type="button" variant="outline" onClick={logout}>
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function getInitialLoginPortalFromPath(): 'admin' | 'driver' {
  if (typeof window === 'undefined') return 'admin';
  const path = window.location.pathname.toLowerCase();
  return path.startsWith('/driver') ? 'driver' : 'admin';
}

function MainRouter() {
  const [activePage, setActivePage] = useState<NavPageId>('authority');
  const { authToken, currentUser, state, loading } = useMediTemp();
  const prevUserIdRef = React.useRef<string | null>(null);

  // Enforce URL isolation & default landing routes strictly from server-verified role
  React.useEffect(() => {
    if (loading) return;
    if (!authToken || !currentUser) {
      prevUserIdRef.current = null;
      return;
    }

    const isNewSessionUser = prevUserIdRef.current !== currentUser.id;
    prevUserIdRef.current = currentUser.id;

    const enforceRoleLockedPath = () => {
      const targetPath = isAuthorityRole(currentUser.role) ? '/authority' : '/driver';
      const currentPath = window.location.pathname.toLowerCase();
      if (isAuthorityRole(currentUser.role)) {
        if (currentPath === '/' || currentPath === '/login' || currentPath.startsWith('/driver') || currentPath === '/admin') {
          window.history.replaceState({}, '', targetPath);
        }
      } else if (currentPath !== '/driver') {
        window.history.replaceState({}, '', targetPath);
      }
    };

    if (isNewSessionUser && isAuthorityRole(currentUser.role)) {
      setActivePage('authority');
    }
    enforceRoleLockedPath();

    window.addEventListener('popstate', enforceRoleLockedPath);
    return () => window.removeEventListener('popstate', enforceRoleLockedPath);
  }, [authToken, currentUser, loading]);

  if (loading) {
    return (
      <div className="min-h-screen p-6">
        <div className="max-w-6xl mx-auto space-y-5 animate-pulse">
          <div className="h-24 rounded-xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
          <div className="h-96 rounded-xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
        </div>
      </div>
    );
  }

  // Gate 1: Separate Role-Based Authentication Portal
  if (!authToken || !currentUser) {
    return <LoginPortalPage initialPortal={getInitialLoginPortalFromPath()} />;
  }

  // Gate 1.5: Enforce Password Change on First Login for Provisioned Accounts
  if (currentUser.must_change_password) {
    return <ForcePasswordChangeGate />;
  }

  // Gate 2: Portal A — Driver Portal (Strict isolation from Authority/Admin functions)
  if (!isAuthorityRole(currentUser.role)) {
    return <DriverPortalPage />;
  }

  // Gate 3: Portal B — Organization Authority & Admin Portal (lands on Authority Command Dashboard)
  return (
    <AppShell activePage={activePage} onNavigate={setActivePage}>
      {!state ? (
        <div className="space-y-5 animate-pulse">
          <div className="h-24 rounded-xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 h-80 rounded-xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
            <div className="xl:col-span-7 h-80 rounded-xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
          </div>
        </div>
      ) : (
        <>
          {activePage === 'authority' && <AuthorityPortalPage onNavigate={(p) => setActivePage(p as NavPageId)} />}
          {activePage === 'map' && <FullMapPage />}
          {activePage === 'dashboard' && <DashboardPage onNavigate={(p) => setActivePage(p as NavPageId)} />}
          {activePage === 'live' && <LiveMonitoringPage />}
          {activePage === 'shipments' && <ShipmentsPage />}
          {activePage === 'medicines' && <MedicineProfilesPage />}
          {activePage === 'alerts' && <AlertsPage />}
          {activePage === 'reports' && <ReportsPage />}
          {activePage === 'devices' && <DevicesPage />}
          {activePage === 'settings' && <SettingsPage />}
        </>
      )}
    </AppShell>
  );
}

function ThemedAppShell() {
  const { resolvedTheme } = useTheme();
  return (
    <MediTempProvider>
      <MainRouter />
      <Toaster
        theme={resolvedTheme}
        position="bottom-right"
        expand
        gap={10}
        visibleToasts={4}
        offset={{ bottom: 20, right: 20 }}
        mobileOffset={{ bottom: 76, right: 16, left: 16 }}
        className="no-print"
        toastOptions={{
          style: {
            background: 'var(--mt-surface-solid)',
            border: '1px solid var(--mt-border)',
            color: 'var(--mt-text)',
          },
        }}
      />
    </MediTempProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ThemedAppShell />
    </ThemeProvider>
  );
}
