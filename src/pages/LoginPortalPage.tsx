import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  MapPin,
  Moon,
  ShieldCheck,
  Snowflake,
  Sun,
  Truck,
  UserCheck,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { useTheme } from '@/src/context/ThemeContext';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';

type AuthPanelMode = 'login' | 'claim_admin' | 'setup_token';

export const LoginPortalPage: React.FC = () => {
  const {
    authCatalog,
    loginWithPassword,
    claimAdminPassword,
    setupWithToken,
    saveThemePreference,
  } = useMediTemp();
  const { resolvedTheme } = useTheme();

  const [mode, setMode] = useState<AuthPanelMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [setupNewPassword, setSetupNewPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tokenParam = params.get('setupToken');
      if (tokenParam && tokenParam.trim()) {
        setSetupToken(tokenParam.trim());
        setMode('setup_token');
      }
    } catch {
      // Ignore query parse failures
    }
  }, []);

  const handleToggleTheme = () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    void saveThemePreference(next);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await loginWithPassword(email, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Invalid credentials');
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await claimAdminPassword(claimPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Failed to claim admin access');
    }
  };

  const handleSetupTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupNewPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (setupNewPassword !== setupConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await setupWithToken(setupToken.trim(), setupNewPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Invalid or expired setup token');
      return;
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('setupToken');
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch {
      // Ignore history errors
    }
  };

  return (
    <div className="min-h-screen cold-chain-lattice text-[var(--mt-text)] flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-6xl w-full mx-auto space-y-8 my-auto py-4">
        {/* Top Brand & Regional Context */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--mt-border)] pb-6">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#172554] via-[#4169E1] to-[#6366F1] dark:from-violet-600 dark:to-purple-500 flex items-center justify-center text-white shadow-[0_8px_22px_-6px_rgba(65,105,225,0.45)] dark:shadow-[0_0_22px_rgba(139,92,246,0.45)] shrink-0">
              <ShieldCheck className="h-6 w-6 stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold font-display text-[var(--mt-text)] tracking-tight">
                  MediTemp Guardian
                </h1>
                <Snowflake className="h-4 w-4 text-[#4169E1] dark:text-violet-400 shrink-0" />
              </div>
              <p className="text-xs sm:text-sm text-[var(--mt-text-muted)]">
                Eastern India Pharmaceutical Cold-Chain Telemetry &amp; GPS Tracking Platform
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 text-xs text-[var(--mt-text-muted)] font-mono">
              <MapPin className="h-4 w-4 text-[#4169E1] dark:text-violet-400 shrink-0" />
              <span>Eastern India (4 States) · IST (DD/MM/YYYY) · Auth Required</span>
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle Light and Dark Theme"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mt-border)] bg-[#EAF4FF] dark:bg-[var(--mt-surface)] px-3 py-1.5 text-xs font-medium text-[var(--mt-text)] hover:bg-[#DCEBFF] dark:hover:bg-[var(--mt-surface-hover)] cursor-pointer transition-colors"
            >
              {resolvedTheme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#4169E1]" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#F8B8BA] bg-[#FEECEC] dark:border-red-500/50 dark:bg-red-950/45 p-3.5 text-xs text-[#E5484D] dark:text-red-200"
          >
            {error}
          </div>
        )}

        {/* Two Portal Overview Cards + Mandatory Sign-In */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Portal A: Driver Portal */}
            <Card className="flex flex-col justify-between bg-[#EAF4FF] border-[#BBD9FF] dark:bg-[var(--mt-surface)] dark:border-violet-500/35">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2 text-xs font-mono text-[#4169E1] dark:text-violet-300">
                  <Truck className="h-4 w-4" />
                  <span>PORTAL A · MOBILE-FIRST</span>
                </div>
                <CardTitle className="text-lg mt-1">Driver Portal</CardTitle>
                <CardDescription>
                  Dedicated cab-side interface restricted strictly to your assigned cold-chain shipment.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-[var(--mt-text-muted)]">
                <div className="space-y-2 rounded-xl border border-[#CBE1FF] bg-[#FFFFFF]/90 dark:border-[var(--mt-border)] dark:bg-[var(--mt-surface-alt)] p-3.5">
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#4169E1] dark:text-violet-400 shrink-0 mt-0.5" />
                    <span>Large live °C gauge with Green / Orange / Red / Gray safety states</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#4169E1] dark:text-violet-400 shrink-0 mt-0.5" />
                    <span>20-second repeating excursion alarm &amp; one-tap ESP32 acknowledgment</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#4169E1] dark:text-violet-400 shrink-0 mt-0.5" />
                    <span>Offline weak-network queue, OpenStreetMap + OSRM route GPS, authority hotline &amp; issue reporting</span>
                  </p>
                </div>
                <p className="text-[11px] text-[var(--mt-text-subtle)]">
                  Sign in with your assigned driver email and password on the right to enter Portal A.
                </p>
              </CardContent>
            </Card>

            {/* Portal B: Organization Authority Portal */}
            <Card className="flex flex-col justify-between bg-[#DDF5F2] border-[#A8E6DF] dark:bg-[var(--mt-surface)] dark:border-purple-500/35">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2 text-xs font-mono text-[#0D9488] dark:text-purple-300">
                  <Building2 className="h-4 w-4" />
                  <span>PORTAL B · COMMAND CENTER</span>
                </div>
                <CardTitle className="text-lg mt-1">Organization Authority Portal</CardTitle>
                <CardDescription>
                  Multi-shipment fleet monitoring across Odisha, West Bengal, Bihar &amp; Jharkhand.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-[var(--mt-text-muted)]">
                <div className="space-y-2 rounded-xl border border-[#BCEBE5] bg-[#FFFFFF]/90 dark:border-[var(--mt-border)] dark:bg-[var(--mt-surface-alt)] p-3.5">
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#0D9488] dark:text-purple-400 shrink-0 mt-0.5" />
                    <span>OpenStreetMap + OSRM GPS tracking with Green / Orange / Red / Gray markers &amp; trails</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#0D9488] dark:text-purple-400 shrink-0 mt-0.5" />
                    <span>Live alert queue, driver acknowledgments, excursion timers &amp; CSV/print audits</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#0D9488] dark:text-purple-400 shrink-0 mt-0.5" />
                    <span>ESP32 + OLED device tokens, 11 vaccine storage profiles &amp; user provisioning</span>
                  </p>
                </div>
                <p className="text-[11px] text-[var(--mt-text-subtle)]">
                  Sign in with your authority or admin credentials on the right to enter Portal B.
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Mandatory Credential Sign-In */}
          <Card className="lg:col-span-5 flex flex-col justify-between bg-[#FFFFFF] dark:bg-[var(--mt-surface)] border-[var(--mt-border-strong)]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {mode === 'setup_token' ? (
                  <KeyRound className="h-4 w-4 text-[#4169E1] dark:text-violet-400" />
                ) : (
                  <Lock className="h-4 w-4 text-[#4169E1] dark:text-violet-400" />
                )}
                {mode === 'setup_token'
                  ? 'One-Time Account Setup / Password Reset'
                  : mode === 'claim_admin'
                  ? 'Initialize Organization Admin'
                  : 'Driver & Authority Sign-In'}
              </CardTitle>
              <CardDescription>
                {authCatalog?.organization?.name ?? 'Eastern India Pharma Cold-Chain Logistics'} · Sign in required
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {mode === 'login' && (
                <form onSubmit={handlePasswordSubmit} className="space-y-3.5 text-xs">
                  <div>
                    <label className="text-[var(--mt-text)] font-medium block mb-1">Registered Email</label>
                    <Input
                      type="email"
                      placeholder="Enter your driver, authority, or admin email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[var(--mt-text)] font-medium block mb-1">Password</label>
                    <Input
                      type="password"
                      placeholder="Enter your account password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full min-h-[44px]" disabled={submitting}>
                    <UserCheck className="h-4 w-4" />
                    Sign In to Assigned Portal
                  </Button>
                </form>
              )}

              {mode === 'setup_token' && (
                <form onSubmit={handleSetupTokenSubmit} className="space-y-3.5 text-xs">
                  <p className="text-[var(--mt-text-muted)] leading-relaxed">
                    Enter your one-time setup token from your Organization Administrator and choose a new password (minimum 8 characters).
                  </p>
                  <div>
                    <label className="text-[var(--mt-text)] font-medium block mb-1">One-Time Setup / Reset Token</label>
                    <Input
                      placeholder="Paste setup token"
                      value={setupToken}
                      onChange={(e) => setSetupToken(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[var(--mt-text)] font-medium block mb-1">New Password (min 8 chars)</label>
                    <Input
                      type="password"
                      minLength={8}
                      placeholder="Enter new password"
                      value={setupNewPassword}
                      onChange={(e) => setSetupNewPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[var(--mt-text)] font-medium block mb-1">Confirm New Password</label>
                    <Input
                      type="password"
                      minLength={8}
                      placeholder="Re-enter new password"
                      value={setupConfirmPassword}
                      onChange={(e) => setSetupConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex-1"
                      onClick={() => {
                        setError(null);
                        setMode('login');
                      }}
                    >
                      Back to Login
                    </Button>
                    <Button type="submit" className="flex-1" disabled={submitting}>
                      Activate Account
                    </Button>
                  </div>
                </form>
              )}

              {mode === 'claim_admin' && (
                <form onSubmit={handleClaimAdmin} className="space-y-3.5 text-xs">
                  <p className="text-[var(--mt-text-muted)] leading-relaxed">
                    Configure the initial Organization Administrator passcode.
                  </p>
                  <div>
                    <label className="text-[var(--mt-text)] font-medium block mb-1">New Admin Passcode (min 8 chars)</label>
                    <Input
                      type="password"
                      minLength={8}
                      placeholder="Enter secure passcode"
                      value={claimPassword}
                      onChange={(e) => setClaimPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex-1"
                      onClick={() => {
                        setError(null);
                        setMode('login');
                      }}
                    >
                      Back
                    </Button>
                    <Button type="submit" className="flex-1" disabled={submitting}>
                      Set &amp; Sign In
                    </Button>
                  </div>
                </form>
              )}

              <div className="pt-3 border-t border-[var(--mt-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode(mode === 'setup_token' ? 'login' : 'setup_token');
                  }}
                  className="text-[var(--mt-accent-text)] hover:underline font-medium cursor-pointer"
                >
                  {mode === 'setup_token' ? 'Sign in with email & password' : 'Have a one-time setup / reset link?'}
                </button>

                {!authCatalog?.admin_claimed && mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('claim_admin');
                    }}
                    className="text-[var(--mt-accent-text)] hover:underline font-medium cursor-pointer"
                  >
                    Claim Admin Passcode
                  </button>
                )}
              </div>

              <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3 text-[11px] text-[#172554]/80 dark:text-[var(--mt-text-muted)] leading-relaxed">
                System access, API telemetry, and real-time WebSocket feeds remain disabled until authentication succeeds. Provisioned accounts are prompted to set a personal password on first sign-in.
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <footer className="max-w-6xl w-full mx-auto pt-4 border-t border-[var(--mt-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mt-text-subtle)]">
        <span>MediTemp Guardian · Eastern India Cold-Chain Logistics</span>
        <span>Odisha · West Bengal · Bihar · Jharkhand</span>
      </footer>
    </div>
  );
};
