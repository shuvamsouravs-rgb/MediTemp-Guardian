import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Check,
  Copy,
  Database,
  KeyRound,
  Link2,
  Monitor,
  Moon,
  Palette,
  Radio,
  ShieldCheck,
  Sliders,
  Sun,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { useTheme } from '@/src/context/ThemeContext';
import { isSupabaseConfigured } from '@/src/lib/supabase';
import { NORTHEAST_STATES, formatIndianMobile, isValidIndianMobile } from '@/shared/northeast';
import { ThemePreference, UserRole } from '@/shared/safety';
import { DemoControlPanel } from '@/src/components/DemoControlPanel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { Slider } from '@/src/components/ui/slider';
import { Switch } from '@/src/components/ui/switch';

function formatSecondsCompact(sec: number): string {
  if (!Number.isFinite(sec)) return '20s';
  const clamped = Math.max(20, Math.min(120, Math.round(sec)));
  if (clamped < 60) return `${clamped}s`;
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return rem === 0 ? `${mins} min (${clamped}s)` : `${mins}m ${rem}s (${clamped}s)`;
}

export const SettingsPage: React.FC = () => {
  const {
    state,
    currentUser,
    logout,
    updateSettings,
    createUser,
    setUserPassword,
    issueUserSetupToken,
    changeOwnPassword,
    saveThemePreference,
  } = useMediTemp();
  const { themePreference } = useTheme();

  const [editingPwUserId, setEditingPwUserId] = useState<string | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetRequireChange, setResetRequireChange] = useState(true);
  const [setupLinkModal, setSetupLinkModal] = useState<{
    email: string;
    token: string;
    url: string;
    expires_at?: string;
  } | null>(null);
  const [copiedSetupUrl, setCopiedSetupUrl] = useState(false);

  // Own password update
  const [ownCurrentPw, setOwnCurrentPw] = useState('');
  const [ownNewPw, setOwnNewPw] = useState('');
  const [ownConfirmPw, setOwnConfirmPw] = useState('');
  const [changingOwnPw, setChangingOwnPw] = useState(false);

  const [staleTimeout, setStaleTimeout] = useState(String(state?.settings.stale_timeout_seconds ?? 20));
  const [gpsInterval, setGpsInterval] = useState(String(state?.settings.gps_update_interval_seconds ?? 10));
  const [alarmRepeat, setAlarmRepeat] = useState(String(state?.settings.alarm_repeat_interval_seconds ?? 20));
  const [localUrl, setLocalUrl] = useState(state?.settings.local_network_url ?? 'http://192.168.1.100:3000');

  // Admin Create User form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+91 98640 00000');
  const [newRole, setNewRole] = useState<UserRole>('driver');
  const [newState, setNewState] = useState<string>('Odisha');
  const [newPassword, setNewPassword] = useState('');
  const [newRequireChange, setNewRequireChange] = useState(true);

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
    if (!Number.isFinite(alarmNum) || alarmNum < 20 || alarmNum > 120) {
      toast.error('Warning / alarm time must be between 20 seconds and 2 minutes (120 seconds)');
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
    if (!isValidIndianMobile(newPhone)) {
      toast.error('Please enter a valid 10-digit Indian mobile number (+91 XXXXX XXXXX)');
      return;
    }
    if (newPassword.trim() && newPassword.trim().length < 8) {
      toast.error('Initial password must be at least 8 characters');
      return;
    }
    const ok = await createUser({
      name: newName,
      email: newEmail,
      role: newRole,
      phone: formatIndianMobile(newPhone),
      assigned_state: newState,
      password: newPassword.trim() ? newPassword : undefined,
      require_change: newPassword.trim() ? newRequireChange : undefined,
    });
    if (ok) {
      setNewName('');
      setNewEmail('');
      setNewPassword('');
    }
  };

  const handleOwnPasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ownNewPw.length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    if (ownNewPw !== ownConfirmPw) {
      toast.error('New passwords do not match');
      return;
    }
    setChangingOwnPw(true);
    const res = await changeOwnPassword(ownCurrentPw || null, ownNewPw);
    setChangingOwnPw(false);
    if (res.ok) {
      toast.success('Password updated');
      setOwnCurrentPw('');
      setOwnNewPw('');
      setOwnConfirmPw('');
    } else {
      toast.error(res.error || 'Failed to update password');
    }
  };

  const handleIssueSetupLink = async (userId: string) => {
    const res = await issueUserSetupToken(userId);
    if (!res.ok || !res.token) {
      toast.error(res.error || 'Failed to issue setup link');
      return;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/?setupToken=${encodeURIComponent(res.token)}`;
    setSetupLinkModal({
      email: res.email || '',
      token: res.token,
      url,
      expires_at: res.expires_at,
    });
    setCopiedSetupUrl(false);
  };

  const themeOptions: Array<{
    id: ThemePreference;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'light',
      label: 'Light Mode',
      subtitle: 'Multi-colour healthcare daylight theme',
      icon: <Sun className="h-4 w-4 text-[#F59E0B]" />,
    },
    {
      id: 'dark',
      label: 'Dark Mode',
      subtitle: 'Deep navy & neon-violet night command theme',
      icon: <Moon className="h-4 w-4 text-violet-400" />,
    },
    {
      id: 'system',
      label: 'System Preference',
      subtitle: 'Automatically matches your OS color scheme',
      icon: <Monitor className="h-4 w-4 text-[var(--mt-accent-text)]" />,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
          System Settings, Themes, GPS Intervals &amp; Users
        </h2>
        <p className="text-sm text-[var(--mt-text-muted)]">
          Configure Light/Dark/System themes, switch between Mode A (Demo) and Mode B (Live ESP32 IoT), and manage organization accounts.
        </p>
      </div>

      {/* Appearance & Theme Selector */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[var(--mt-accent-text)]" />
            Appearance &amp; Theme Preference
          </CardTitle>
          <CardDescription>
            Applies instantly across every dashboard, chart, interactive Leaflet map, modal, and login screen without reloading.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const active = themePreference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  void saveThemePreference(opt.id);
                  toast.success(`Theme set to ${opt.label}`);
                }}
                className={`rounded-2xl dark:rounded-xl border p-4 text-left transition-all cursor-pointer flex items-start gap-3 ${
                  active
                    ? 'border-[#4169E1] bg-[#F0EBFF] shadow-sm dark:border-[var(--mt-border-strong)] dark:bg-[var(--mt-accent-soft)]'
                    : 'border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] hover:border-[#4169E1]/50 dark:hover:border-[var(--mt-border-strong)]'
                }`}
              >
                <div className="h-9 w-9 rounded-lg bg-[var(--mt-surface-solid)] border border-[var(--mt-border)] flex items-center justify-center shrink-0">
                  {opt.icon}
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--mt-text)]">{opt.label}</p>
                  <p className="text-xs text-[var(--mt-text-muted)] mt-0.5">{opt.subtitle}</p>
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Operation Mode & Safety Watchdog */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[var(--mt-accent-text)]" />
              Telemetry &amp; GPS Operation Mode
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
                className={`rounded-2xl dark:rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  isDemo
                    ? 'border-[#F59E0B]/70 bg-[#FFF0E3] dark:border-amber-500/70 dark:bg-amber-500/10'
                    : 'border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] hover:border-[var(--mt-border-strong)]'
                }`}
              >
                <p className="text-xs font-mono text-[#D97706] dark:text-amber-400">MODE A</p>
                <p className="text-sm font-semibold text-[var(--mt-text)] mt-1">Demo Mode</p>
                <p className="text-xs text-[var(--mt-text-muted)] mt-1">
                  Simulated sensor &amp; regional GPS stream explicitly labeled SIMULATED DATA.
                </p>
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (await updateSettings({ operation_mode: 'LIVE_IOT' })) {
                    toast.success('Switched to Mode B: Live ESP32 IoT');
                  }
                }}
                className={`rounded-2xl dark:rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  !isDemo
                    ? 'border-[#4169E1]/70 bg-[#EAF4FF] dark:border-[var(--mt-border-strong)] dark:bg-[var(--mt-accent-soft)]'
                    : 'border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] hover:border-[var(--mt-border-strong)]'
                }`}
              >
                <p className="text-xs font-mono text-[#4169E1] dark:text-[var(--mt-accent-text)]">MODE B</p>
                <p className="text-sm font-semibold text-[var(--mt-text)] mt-1">Live IoT Mode</p>
                <p className="text-xs text-[var(--mt-text-muted)] mt-1">
                  Accepts authenticated HTTP JSON packets from physical ESP32 + NEO-6M GPS hardware.
                </p>
              </button>
            </div>

            <div className="space-y-3 pt-2 border-t border-[var(--mt-border)]">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-[var(--mt-text)]">Auto-Trigger ESP32 Buzzer &amp; Red LED on Critical</p>
                  <p className="text-[var(--mt-text-subtle)]">
                    Repeats every {state?.settings.alarm_repeat_interval_seconds ?? 20}s until driver acknowledges.
                  </p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.auto_alarm_on_critical)}
                  onCheckedChange={(checked) => updateSettings({ auto_alarm_on_critical: checked })}
                />
              </label>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-[var(--mt-text)]">Simulated Regional GPS Route Progression</p>
                  <p className="text-[var(--mt-text-subtle)]">
                    Advances demo vehicles along Eastern India corridors (labeled SIMULATED GPS).
                  </p>
                </div>
                <Switch
                  checked={Boolean(state?.settings.gps_simulation_enabled)}
                  onCheckedChange={(checked) => updateSettings({ gps_simulation_enabled: checked })}
                />
              </label>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-[var(--mt-text)]">Browser Audible Alert Chime</p>
                  <p className="text-[var(--mt-text-subtle)]">
                    Plays Web Audio alarm tone on initial alert &amp; {state?.settings.alarm_repeat_interval_seconds ?? 20}s repeats.
                  </p>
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
              <Sliders className="h-4 w-4 text-[var(--mt-accent-text)]" />
              Watchdog, GPS &amp; Warning Time Configuration
            </CardTitle>
            <CardDescription>
              Configure sensor staleness timeout, GPS fix cadence, warning / alarm repeat time (20s – 2 min), and LAN endpoint.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveThresholds} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[var(--mt-text)] font-medium block mb-1">Stale Timeout (s)</label>
                  <Input
                    type="number"
                    min={5}
                    max={600}
                    value={staleTimeout}
                    onChange={(e) => setStaleTimeout(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[var(--mt-text)] font-medium block mb-1">GPS Interval (s)</label>
                  <Input
                    type="number"
                    min={5}
                    max={300}
                    value={gpsInterval}
                    onChange={(e) => setGpsInterval(e.target.value)}
                  />
                </div>
              </div>

              <div className="rounded-2xl dark:rounded-xl border border-[#BBD9FF] dark:border-[var(--mt-border)] bg-[#EAF4FF]/65 dark:bg-[var(--mt-surface-alt)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[var(--mt-text)] font-medium">
                    Warning / Alarm Time (20s – 2 min)
                  </label>
                  <span className="font-mono font-semibold text-[var(--mt-accent-text)]">
                    {formatSecondsCompact(Number(alarmRepeat) || 20)}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <Slider
                      min={20}
                      max={120}
                      step={5}
                      value={[Math.max(20, Math.min(120, Math.round(Number(alarmRepeat) || 20)))]}
                      onValueChange={([val]) => setAlarmRepeat(String(val))}
                      aria-label="Warning and alarm repeat interval in seconds"
                    />
                  </div>
                  <Input
                    type="number"
                    min={20}
                    max={120}
                    className="w-24 font-mono"
                    value={alarmRepeat}
                    onChange={(e) => setAlarmRepeat(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--mt-text-muted)]">
                    Controls warning repeat cooldown &amp; unacknowledged alarm interval (20s to 120s).
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[
                      { label: '20s', val: 20 },
                      { label: '45s', val: 45 },
                      { label: '1 min', val: 60 },
                      { label: '2 min', val: 120 },
                    ].map((preset) => {
                      const active = Number(alarmRepeat) === preset.val;
                      return (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => setAlarmRepeat(String(preset.val))}
                          className={`px-2 py-1 rounded-lg dark:rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#4169E1] bg-[#4169E1] text-white font-semibold dark:border-[var(--mt-border-strong)] dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)]'
                              : 'border-[var(--mt-border)] bg-[var(--mt-surface-solid)] text-[var(--mt-text-muted)] hover:text-[var(--mt-text)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[var(--mt-text)] font-medium block mb-1">
                  Local Network Base URL (Offline LAN Mode)
                </label>
                <Input value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} />
              </div>

              <Button type="submit">Save Watchdog &amp; Warning Settings</Button>
            </form>
          </CardContent>
        </Card>

        {/* Active Operator Session & Password Update */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-[var(--mt-accent-text)]" />
              Active Operator Session &amp; Password
            </CardTitle>
            <CardDescription>
              Update your account password or sign out to switch accounts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-lg bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-3 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[var(--mt-text)]">{currentUser?.name ?? 'Operator'}</p>
                <p className="text-[var(--mt-text-muted)] mt-0.5">
                  {currentUser?.email} · Role:{' '}
                  <span className="uppercase font-mono text-[var(--mt-accent-text)]">{currentUser?.role}</span>
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={logout}>
                Sign Out
              </Button>
            </div>

            <form onSubmit={handleOwnPasswordUpdate} className="space-y-2.5 pt-2 border-t border-[var(--mt-border)]">
              <p className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                Change Your Password
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  type="password"
                  placeholder="Current password"
                  value={ownCurrentPw}
                  onChange={(e) => setOwnCurrentPw(e.target.value)}
                  required
                />
                <Input
                  type="password"
                  minLength={8}
                  placeholder="New password (min 8)"
                  value={ownNewPw}
                  onChange={(e) => setOwnNewPw(e.target.value)}
                  required
                />
                <Input
                  type="password"
                  minLength={8}
                  placeholder="Confirm new password"
                  value={ownConfirmPw}
                  onChange={(e) => setOwnConfirmPw(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="sm" variant="secondary" disabled={changingOwnPw}>
                Update My Password
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Persistence & Backend Status */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[var(--mt-accent-text)]" />
              Database &amp; Realtime Backend
            </CardTitle>
            <CardDescription>
              Authoritative storage, IST timezone audit, and real-time synchronization status.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-xl dark:rounded-lg bg-[#E3F8EE] dark:bg-[var(--mt-surface-alt)] border border-[#A7E8CB] dark:border-[var(--mt-border)] p-3 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#16A34A] dark:text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[var(--mt-text)]">
                  {isSupabaseConfigured
                    ? 'Supabase Cloud Connected + Local Express Fallback Active'
                    : 'Express + Scrypt Auth + WebSocket Engine Active'}
                </p>
                <p className="text-[var(--mt-text-muted)] mt-1">
                  {isSupabaseConfigured
                    ? 'Connected to configured Supabase project via environment variables.'
                    : 'Running with persistent server state, role-scoped WebSockets, one-time setup tokens, and license-free OpenStreetMap + Leaflet + OSRM + Nominatim mapping.'}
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
            <Users className="h-4 w-4 text-[var(--mt-accent-text)]" />
            Organization Users &amp; Regional Drivers {isAdmin ? '' : '(Admin Only)'}
          </CardTitle>
          <CardDescription>
            {isAdmin
              ? 'Manage Eastern India drivers and authority accounts, issue one-time setup links, and reset passwords.'
              : 'Organization Admin privileges are required to provision users, reset passwords, or issue one-time setup links.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {state?.users.map((u) => (
              <div
                key={u.id}
                className="rounded-xl dark:rounded-lg border border-[#DCE6F5] dark:border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--mt-text)] truncate">{u.name}</span>
                    <span className="font-mono text-[10px] uppercase text-[var(--mt-accent-text)]">{u.role}</span>
                  </div>
                  <p className="text-[var(--mt-text-muted)] truncate mt-0.5">{u.email}</p>
                  <p className="font-mono text-[10px] text-[var(--mt-text-subtle)] truncate mt-0.5">
                    ID: {u.id}
                  </p>
                  <p className="font-mono text-[var(--mt-text-subtle)] text-[11px] mt-0.5">
                    {u.phone ?? '+91 —'} · {u.assigned_state ?? 'India'}
                  </p>
                </div>

                {isAdmin && (
                  <div className="pt-2 border-t border-[var(--mt-border)] space-y-2">
                    {editingPwUserId === u.id ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (resetPasswordVal.length < 8) {
                            toast.error('Password must be at least 8 characters');
                            return;
                          }
                          const ok = await setUserPassword(u.id, resetPasswordVal, resetRequireChange);
                          if (ok) {
                            setEditingPwUserId(null);
                            setResetPasswordVal('');
                          }
                        }}
                        className="space-y-2"
                      >
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="password"
                            minLength={8}
                            placeholder="Password (min 8 chars)"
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
                        </div>
                        <label className="flex items-center gap-1.5 text-[11px] text-[var(--mt-text-muted)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={resetRequireChange}
                            onChange={(e) => setResetRequireChange(e.target.checked)}
                            className="rounded border-[var(--mt-border)] accent-[#4169E1]"
                          />
                          Require password change on next sign-in
                        </label>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={
                            u.must_change_password
                              ? 'text-amber-600 dark:text-amber-300 font-medium'
                              : u.has_password
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {u.must_change_password
                            ? 'Must Change on Login'
                            : u.has_password
                            ? 'Password Active'
                            : 'No Password Set'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleIssueSetupLink(u.id)}
                            className="text-[var(--mt-accent-text)] hover:underline cursor-pointer inline-flex items-center gap-1"
                          >
                            <Link2 className="h-3 w-3" />
                            Setup Link
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPwUserId(u.id);
                              setResetPasswordVal('');
                              setResetRequireChange(true);
                            }}
                            className="text-[var(--mt-accent-text)] hover:underline cursor-pointer"
                          >
                            {u.has_password ? 'Reset PW' : 'Set PW'}
                          </button>
                        </div>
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
              className="rounded-2xl dark:rounded-xl border border-[#D3C4FF] dark:border-[var(--mt-border)] bg-[#F0EBFF]/55 dark:bg-[var(--mt-surface-alt)] p-4 space-y-3 text-xs"
            >
              <p className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                Provision Driver / Authority Account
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
                  placeholder="Initial Password (min 8)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--mt-text-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newRequireChange}
                    onChange={(e) => setNewRequireChange(e.target.checked)}
                    className="rounded border-[var(--mt-border)] accent-[#4169E1]"
                  />
                  Require password change on first login
                </label>
                <Button type="submit" size="sm">
                  <UserPlus className="h-3.5 w-3.5" />
                  Provision User Account
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <DemoControlPanel />

      {/* One-Time Account Setup / Reset Link Modal */}
      <Dialog open={Boolean(setupLinkModal)} onOpenChange={(open) => !open && setSetupLinkModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>One-Time Account Setup Link Generated</DialogTitle>
            <DialogDescription>
              Share this single-use 24-hour link securely with {setupLinkModal?.email}. It is hashed on the server and will not be displayed again.
            </DialogDescription>
          </DialogHeader>
          {setupLinkModal && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg bg-[var(--mt-surface-alt)] border border-[var(--mt-border-strong)] p-3 font-mono text-[11px] text-[var(--mt-text)] break-all">
                {setupLinkModal.url}
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(setupLinkModal.url);
                    setCopiedSetupUrl(true);
                    toast.success('Setup link copied');
                  }}
                >
                  {copiedSetupUrl ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                  {copiedSetupUrl ? 'Copied' : 'Copy Setup URL'}
                </Button>
                <Button onClick={() => setSetupLinkModal(null)}>Done</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
