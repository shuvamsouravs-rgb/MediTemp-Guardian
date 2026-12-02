import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Database, Radio, ShieldCheck, Sliders, User, UserPlus, Users } from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { isSupabaseConfigured } from '@/src/lib/supabase';
import { NORTHEAST_STATES } from '@/shared/northeast';
import { UserRole } from '@/shared/safety';
import { DemoControlPanel } from '@/src/components/DemoControlPanel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { Switch } from '@/src/components/ui/switch';

export const SettingsPage: React.FC = () => {
  const { state, currentUser, logout, updateSettings, createUser, setUserPassword } = useMediTemp();
  const [editingPwUserId, setEditingPwUserId] = useState<string | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [staleTimeout, setStaleTimeout] = useState(String(state?.settings.stale_timeout_seconds ?? 20));
  const [gpsInterval, setGpsInterval] = useState(String(state?.settings.gps_update_interval_seconds ?? 10));
  const [alarmRepeat, setAlarmRepeat] = useState(String(state?.settings.alarm_repeat_interval_seconds ?? 20));
  const [localUrl, setLocalUrl] = useState(state?.settings.local_network_url ?? 'http://192.168.1.100:3000');

  // Admin Create User form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+91 98640 00000');
  const [newRole, setNewRole] = useState<UserRole>('driver');
  const [newState, setNewState] = useState<string>('Assam');
  const [newPassword, setNewPassword] = useState('');

  const isAdmin = currentUser?.role === 'admin';
  const isDemo = state?.settings.operation_mode === 'DEMO';

  useEffect(() => {
    if (!state?.settings) return;
    setStaleTimeout(String(state.settings.stale_timeout_seconds ?? 20));
    setGpsInterval(String(state.settings.gps_update_interval_seconds ?? 10));
    setAlarmRepeat(String(state.settings.alarm_repeat_interval_seconds ?? 20));
    setLocalUrl(state.settings.local_network_url ?? 'http://192.168.1.100:3000');
  }, [
    state?.settings.stale_timeout_seconds,
    state?.settings.gps_update_interval_seconds,
    state?.settings.alarm_repeat_interval_seconds,
    state?.settings.local_network_url,
  ]);

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    const timeoutNum = Number(staleTimeout);
    const gpsNum = Number(gpsInterval);
    const alarmNum = Number(alarmRepeat);
    if (!Number.isFinite(timeoutNum) || timeoutNum < 5 || timeoutNum > 600) {
      toast.error('Stale timeout must be between 5 and 600 seconds');
      return;
    }
    if (!Number.isFinite(gpsNum) || gpsNum < 5 || gpsNum > 300) {
      toast.error('GPS update interval must be between 5 and 300 seconds');
      return;
    }
    if (!Number.isFinite(alarmNum) || alarmNum < 10 || alarmNum > 120) {
      toast.error('Alarm repeat interval must be between 10 and 120 seconds');
      return;
    }
    const ok = await updateSettings({
      stale_timeout_seconds: Math.round(timeoutNum),
      gps_update_interval_seconds: Math.round(gpsNum),
      alarm_repeat_interval_seconds: Math.round(alarmNum),
      local_network_url: localUrl,
    });
    if (ok) {
      toast.success('System watchdog, GPS, and alarm settings saved');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await createUser({
      name: newName,
      email: newEmail,
      role: newRole,
      phone: newPhone,
      assigned_state: newState,
      password: newPassword.trim() ? newPassword : undefined,
    });
    if (ok) {
      setNewName('');
      setNewEmail('');
      setNewPassword('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-display text-white">System Settings, GPS Intervals & Users</h2>
        <p className="text-sm text-slate-400">
          Switch between Mode A (Simulated Demo) and Mode B (Live ESP32 IoT), configure GPS/alarm intervals, and manage organization accounts.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Operation Mode & Safety Watchdog */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-cyan-400" />
              Telemetry & GPS Operation Mode
            </CardTitle>
            <CardDescription>
              Choose simulated demonstration telemetry or real ESP32 + GPS hardware ingestion.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={async () => {
                  if (await updateSettings({ operation_mode: 'DEMO' })) {
                    toast.success('Switched to Mode A: Demo Simulation');
                  }
                }}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  isDemo
                    ? 'border-amber-400/70 bg-amber-500/10'
                    : 'border-[#1E3356] bg-[#071021] hover:border-slate-500'
                }`}
              >
                <p className="text-xs font-mono text-amber-400">MODE A</p>
                <p className="text-sm font-semibold text-white mt-1">Demo Mode</p>
                <p className="text-xs text-slate-400 mt-1">
                  Simulated sensor & NE India GPS stream explicitly labeled SIMULATED DATA.
                </p>
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (await updateSettings({ operation_mode: 'LIVE_IOT' })) {
                    toast.success('Switched to Mode B: Live ESP32 IoT');
                  }
                }}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  !isDemo
                    ? 'border-cyan-400/70 bg-cyan-500/10'
                    : 'border-[#1E3356] bg-[#071021] hover:border-slate-500'
                }`}
              >
                <p className="text-xs font-mono text-cyan-400">MODE B</p>
                <p className="text-sm font-semibold text-white mt-1">Live IoT Mode</p>
                <p className="text-xs text-slate-400 mt-1">
                  Accepts authenticated HTTP JSON packets from physical ESP32 + NEO-6M GPS hardware.
                </p>
              </button>
            </div>

            <div className="space-y-3 pt-2 border-t border-[#1E3356]">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-slate-200">Auto-Trigger ESP32 Buzzer & Red LED on Critical</p>
                  <p className="text-slate-400">Repeats every {state?.settings.alarm_repeat_interval_seconds ?? 20}s until driver acknowledges.</p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.auto_alarm_on_critical)}
                  onCheckedChange={(checked) => updateSettings({ auto_alarm_on_critical: checked })}
                />
              </label>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-slate-200">Simulated Northeast GPS Route Progression</p>
                  <p className="text-slate-400">Advances demo vehicles along NE highway corridors (labeled SIMULATED GPS).</p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.gps_simulation_enabled)}
                  onCheckedChange={(checked) => updateSettings({ gps_simulation_enabled: checked })}
                />
              </label>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-slate-200">Browser Audible Alert Chime</p>
                  <p className="text-slate-400">Plays Web Audio alarm tone on initial alert & 20s repeats.</p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.sound_alerts_enabled)}
                  onCheckedChange={(checked) => updateSettings({ sound_alerts_enabled: checked })}
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Stale Timeout, GPS Interval, Alarm Repeat & Local Network */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-cyan-400" />
              Watchdog, GPS & Alarm Interval Configuration
            </CardTitle>
            <CardDescription>
              Configure sensor staleness timeout, GPS fix cadence, 20s repeating alarm interval, and LAN endpoint.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveThresholds} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Stale Timeout (s)</label>
                  <Input
                    type="number"
                    min={5}
                    max={600}
                    value={staleTimeout}
                    onChange={(e) => setStaleTimeout(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">GPS Interval (s)</label>
                  <Input
                    type="number"
                    min={5}
                    max={300}
                    value={gpsInterval}
                    onChange={(e) => setGpsInterval(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Alarm Repeat (s)</label>
                  <Input
                    type="number"
                    min={10}
                    max={120}
                    value={alarmRepeat}
                    onChange={(e) => setAlarmRepeat(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Local Network Base URL (Offline LAN Mode)</label>
                <Input value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} />
              </div>

              <Button type="submit">Save Watchdog & Alarm Settings</Button>
            </form>
          </CardContent>
        </Card>

        {/* Active Operator Session */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-cyan-400" />
              Active Operator Session
            </CardTitle>
            <CardDescription>
              Authenticated session details. Switching accounts requires signing out and authenticating again.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3">
              <p className="font-semibold text-white">{currentUser?.name ?? 'Operator'}</p>
              <p className="text-slate-400 mt-0.5">
                {currentUser?.email} · Role: <span className="uppercase text-cyan-300">{currentUser?.role}</span>
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={logout}>
              Sign Out & Switch Account
            </Button>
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
              Authoritative storage, IST timezone audit, and real-time synchronization status.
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
                    : 'Running with persistent server state, role-scoped WebSockets, and SQL migration schema 002 ready for Supabase.'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Organization User & Driver Management (Admin Only) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-cyan-400" />
            Organization Users & Regional Drivers {isAdmin ? '' : '(Admin View)'}
          </CardTitle>
          <CardDescription>
            {isAdmin
              ? 'Manage Northeast India drivers, logistics authorities, and administrators.'
              : 'Organization Admin privileges are required to register new drivers or authority accounts.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {state?.users.map((u) => (
              <div
                key={u.id}
                className="rounded-lg border border-[#1E3356] bg-[#071021] p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white truncate">{u.name}</span>
                    <span className="font-mono text-[10px] uppercase text-cyan-300">{u.role}</span>
                  </div>
                  <p className="text-slate-400 truncate mt-0.5">{u.email}</p>
                  <p className="font-mono text-slate-400 text-[11px] mt-0.5">
                    {u.phone ?? '+91 —'} · {u.assigned_state ?? 'NE India'}
                  </p>
                </div>

                {isAdmin && (
                  <div className="pt-2 border-t border-[#1E3356]/70">
                    {editingPwUserId === u.id ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (resetPasswordVal.length < 6) {
                            toast.error('Password must be at least 6 characters');
                            return;
                          }
                          const ok = await setUserPassword(u.id, resetPasswordVal);
                          if (ok) {
                            setEditingPwUserId(null);
                            setResetPasswordVal('');
                          }
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <Input
                          type="password"
                          minLength={6}
                          placeholder="New password"
                          value={resetPasswordVal}
                          onChange={(e) => setResetPasswordVal(e.target.value)}
                          className="h-8 text-xs"
                          required
                        />
                        <Button type="submit" size="sm" className="h-8 px-2.5 text-[11px]">
                          Save
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-[11px]"
                          onClick={() => {
                            setEditingPwUserId(null);
                            setResetPasswordVal('');
                          }}
                        >
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between">
                        <span className={u.has_password ? 'text-emerald-400' : 'text-amber-400'}>
                          {u.has_password ? 'Password Active' : 'No Password Set'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPwUserId(u.id);
                            setResetPasswordVal('');
                          }}
                          className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          {u.has_password ? 'Reset Password' : 'Set Password'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {isAdmin && (
            <form
              onSubmit={handleCreateUser}
              className="rounded-xl border border-[#1E3356] bg-[#071021] p-4 space-y-3 text-xs"
            >
              <p className="font-semibold text-slate-200 flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5 text-cyan-400" />
                Register Driver / Authority Account
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <Input
                  placeholder="Full Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
                <Input
                  type="email"
                  placeholder="Email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
                <Input
                  placeholder="+91 Mobile"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  required
                />
                <Select value={newRole} onValueChange={(v) => setNewRole(v as UserRole)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="driver">Driver</SelectItem>
                    <SelectItem value="authority">Authority</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={newState} onValueChange={setNewState}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NORTHEAST_STATES.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="password"
                  placeholder="Password (min 6 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm">
                <UserPlus className="h-3.5 w-3.5" />
                Add User Account
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <DemoControlPanel />
    </div>
  );
};
