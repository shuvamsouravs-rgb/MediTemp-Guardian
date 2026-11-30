import React, { useState } from 'react';
import { toast } from 'sonner';
import { Database, Radio, ShieldCheck, Sliders, User } from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { isSupabaseConfigured } from '@/src/lib/supabase';
import { DemoControlPanel } from '@/src/components/DemoControlPanel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { Switch } from '@/src/components/ui/switch';

export const SettingsPage: React.FC = () => {
  const { state, currentUser, setCurrentUserRole, updateSettings } = useMediTemp();
  const [staleTimeout, setStaleTimeout] = useState(String(state?.settings.stale_timeout_seconds ?? 20));
  const [localUrl, setLocalUrl] = useState(state?.settings.local_network_url ?? 'http://192.168.1.100:3000');

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    const timeoutNum = Number(staleTimeout);
    if (!Number.isFinite(timeoutNum) || timeoutNum < 5 || timeoutNum > 600) {
      toast.error('Stale timeout must be between 5 and 600 seconds');
      return;
    }
    await updateSettings({
      stale_timeout_seconds: Math.round(timeoutNum),
      local_network_url: localUrl,
    });
    toast.success('System settings saved');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-display text-white">System Settings & Telemetry Mode</h2>
        <p className="text-sm text-slate-400">
          Switch between Mode A (Simulated Demo) and Mode B (Live ESP32 IoT), configure stale-data watchdogs, and manage operator access.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Operation Mode & Safety Watchdog */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-cyan-400" />
              Telemetry Operation Mode
            </CardTitle>
            <CardDescription>
              Choose simulated demonstration telemetry or real ESP32 hardware ingestion.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  updateSettings({ operation_mode: 'DEMO' });
                  toast.success('Switched to Mode A: Demo Simulation');
                }}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  state?.settings.operation_mode === 'DEMO'
                    ? 'border-amber-400/70 bg-amber-500/10'
                    : 'border-[#1E3356] bg-[#071021] hover:border-slate-500'
                }`}
              >
                <p className="text-xs font-mono text-amber-400">MODE A</p>
                <p className="text-sm font-semibold text-white mt-1">Demo Mode</p>
                <p className="text-xs text-slate-400 mt-1">
                  Simulated sensor stream labeled SIMULATED DATA for judge testing.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  updateSettings({ operation_mode: 'LIVE_IOT' });
                  toast.success('Switched to Mode B: Live ESP32 IoT');
                }}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  state?.settings.operation_mode === 'LIVE_IOT'
                    ? 'border-cyan-400/70 bg-cyan-500/10'
                    : 'border-[#1E3356] bg-[#071021] hover:border-slate-500'
                }`}
              >
                <p className="text-xs font-mono text-cyan-400">MODE B</p>
                <p className="text-sm font-semibold text-white mt-1">Live IoT Mode</p>
                <p className="text-xs text-slate-400 mt-1">
                  Accepts authenticated HTTP JSON packets from physical ESP32 hardware.
                </p>
              </button>
            </div>

            <div className="space-y-3 pt-2 border-t border-[#1E3356]">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-slate-200">Auto-Trigger ESP32 Buzzer & Red LED on Critical</p>
                  <p className="text-slate-400">Sends alarm flags in the HTTP telemetry response.</p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.auto_alarm_on_critical)}
                  onCheckedChange={(checked) => updateSettings({ auto_alarm_on_critical: checked })}
                />
              </label>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-slate-200">Browser Audible Alert Chime</p>
                  <p className="text-slate-400">Plays Web Audio warning tone on incoming new alerts.</p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.sound_alerts_enabled)}
                  onCheckedChange={(checked) => updateSettings({ sound_alerts_enabled: checked })}
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Stale Timeout & Local Network */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-cyan-400" />
              Watchdog & Network Configuration
            </CardTitle>
            <CardDescription>
              Configure sensor staleness threshold and local-network ESP32 endpoint URL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveThresholds} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-300 block mb-1">Stale-Data Timeout (seconds)</label>
                <Input
                  type="number"
                  min={5}
                  max={600}
                  value={staleTimeout}
                  onChange={(e) => setStaleTimeout(e.target.value)}
                />
                <p className="text-slate-400 mt-1">
                  Devices failing to report within this interval transition automatically to SENSOR ERROR / DATA STALE.
                </p>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Local Network Base URL (Offline LAN Mode)</label>
                <Input value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} />
              </div>

              <Button type="submit">Save Watchdog Settings</Button>
            </form>
          </CardContent>
        </Card>

        {/* Operator Profile Switcher */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-cyan-400" />
              Active Operator Session
            </CardTitle>
            <CardDescription>
              Switch between Driver and Admin perspectives for acknowledgment attribution.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <Select value={currentUser.id} onValueChange={setCurrentUserRole}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {state?.users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name} ({u.role.toUpperCase()}) — {u.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {/* Persistence & Supabase Status */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-cyan-400" />
              Database & Realtime Backend
            </CardTitle>
            <CardDescription>
              Authoritative storage and real-time synchronization status.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-100">
                  {isSupabaseConfigured
                    ? 'Supabase Cloud Connected + Local Express Fallback Active'
                    : 'Local Express + WebSocket Persistent Engine Active'}
                </p>
                <p className="text-slate-400 mt-1">
                  {isSupabaseConfigured
                    ? 'Connected to configured Supabase project via environment variables.'
                    : 'Running seamlessly with persistent local server state and WebSockets. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect Supabase Auth & Realtime.'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <DemoControlPanel />
    </div>
  );
};
