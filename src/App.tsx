import { useMemo, useState } from 'react';
import { Toaster } from 'sonner';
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
import { NORTHEAST_STATES, NortheastState } from '@/shared/northeast';
import { ShipmentRecord, evaluateTemperatureSafety, isAuthorityRole } from '@/shared/safety';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';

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
        <h2 className="text-xl font-bold font-display text-white">Northeast India Live GPS Tracking Map</h2>
        <p className="text-sm text-slate-400">
          Real-time vehicle positions, regional hubs, and route corridors across all 12 East &amp; Northeast Indian states.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setSelectedState('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
            selectedState === 'ALL'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
              : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-white'
          }`}
        >
          All East & NE States
        </button>
        {NORTHEAST_STATES.map((st) => (
          <button
            key={st}
            onClick={() => setSelectedState(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              selectedState === st
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-white'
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
            Markers reflect live temperature safety & GPS connectivity. Click any marker for details.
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

function MainRouter() {
  const [activePage, setActivePage] = useState<NavPageId>('authority');
  const { authToken, currentUser, state, loading } = useMediTemp();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D1A] p-6">
        <div className="max-w-6xl mx-auto space-y-5 animate-pulse">
          <div className="h-24 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
          <div className="h-96 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
        </div>
      </div>
    );
  }

  // Gate 1: Role-Based Authentication Portal
  if (!authToken || !currentUser) {
    return <LoginPortalPage />;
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
          <div className="h-24 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 h-80 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
            <div className="xl:col-span-7 h-80 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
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

export default function App() {
  return (
    <MediTempProvider>
      <MainRouter />
      <Toaster
        theme="dark"
        position="top-right"
        toastOptions={{
          style: {
            background: '#0B162B',
            border: '1px solid #1E3356',
            color: '#F1F5F9',
          },
        }}
      />
    </MediTempProvider>
  );
}
