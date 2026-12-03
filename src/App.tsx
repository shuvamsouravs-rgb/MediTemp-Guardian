import React, { useEffect, useMemo, useState } from 'react';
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
          Eastern India Live Logistics &amp; GPS Map
        </h2>
        <p className="text-sm text-[var(--mt-text-muted)]">
          Real-time vehicle positions, regional hubs, and route corridors across Odisha, West Bengal, Bihar &amp; Jharkhand.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setSelectedState('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
            selectedState === 'ALL'
              ? 'bg-[var(--mt-accent-soft)] text-[var(--mt-accent-text)] border border-[var(--mt-accent)]'
              : 'bg-[var(--mt-surface-solid)] text-[var(--mt-text-muted)] border border-[var(--mt-border)] hover:text-[var(--mt-text)]'
          }`}
        >
          All Eastern States
        </button>
        {EASTERN_INDIA_STATES.map((st) => (
          <button
            key={st}
            onClick={() => setSelectedState(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              selectedState === st
                ? 'bg-[var(--mt-accent-soft)] text-[var(--mt-accent-text)] border border-[var(--mt-accent)]'
                : 'bg-[var(--mt-surface-solid)] text-[var(--mt-text-muted)] border border-[var(--mt-border)] hover:text-[var(--mt-text)]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <Card>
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
      <Card className="w-full max-w-md border-amber-500/40 shadow-2xl">
        <CardHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-300">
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

function MainRouter() {
  const [activePage, setActivePage] = useState<NavPageId>('authority');
  const { authToken, currentUser, state, loading } = useMediTemp();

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

  // Gate 1: Role-Based Authentication Portal
  if (!authToken || !currentUser) {
    return <LoginPortalPage />;
  }

  // Gate 1.5: Enforce Password Change on First Login for Provisioned Accounts
  if (currentUser.must_change_password) {
    return <ForcePasswordChangeGate />;
  }

  // Gate 2: Portal A — Driver Portal (Strict isolation from Authority/Admin functions)
  if (!isAuthorityRole(currentUser.role)) {
    return <DriverPortalPage />;
  }

  // Gate 3: Portal B — Organization Authority & Admin Portal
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
        position="top-right"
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
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ThemeProvider>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <ThemedAppShell />
    </ThemeProvider>
  );
}
