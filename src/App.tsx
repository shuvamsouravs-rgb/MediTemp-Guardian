import { useState } from 'react';
import { Toaster } from 'sonner';
import { MediTempProvider, useMediTemp } from '@/src/context/MediTempContext';
import { AppShell, NavPageId } from '@/src/components/AppShell';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { LiveMonitoringPage } from '@/src/pages/LiveMonitoringPage';
import { ShipmentsPage } from '@/src/pages/ShipmentsPage';
import { MedicineProfilesPage } from '@/src/pages/MedicineProfilesPage';
import { AlertsPage } from '@/src/pages/AlertsPage';
import { ReportsPage } from '@/src/pages/ReportsPage';
import { DevicesPage } from '@/src/pages/DevicesPage';
import { SettingsPage } from '@/src/pages/SettingsPage';

function MainRouter() {
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');
  const { loading } = useMediTemp();

  return (
    <AppShell activePage={activePage} onNavigate={setActivePage}>
      {loading ? (
        <div className="space-y-5 animate-pulse">
          <div className="h-24 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 h-80 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
            <div className="xl:col-span-7 h-80 rounded-xl bg-[#0B162B] border border-[#1E3356]" />
          </div>
        </div>
      ) : (
        <>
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
