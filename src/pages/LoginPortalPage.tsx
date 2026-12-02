import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Lock,
  MapPin,
  ShieldCheck,
  Truck,
  UserCheck,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';

export const LoginPortalPage: React.FC = () => {
  const { authCatalog, loginWithPassword, claimAdminPassword } = useMediTemp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [showAdminClaim, setShowAdminClaim] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-6xl w-full mx-auto space-y-8 my-auto py-4">
        {/* Top Brand & Regional Context */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#1E3356] pb-6">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.28)] shrink-0">
              <ShieldCheck className="h-6 w-6 stroke-[2.2]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold font-display text-white tracking-tight">
                MediTemp Guardian
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                East & Northeast India Pharmaceutical Cold-Chain Telemetry & GPS Tracking Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-300 font-mono">
            <MapPin className="h-4 w-4 text-teal-400 shrink-0" />
            <span>East & NE India (12 States) · IST (DD/MM/YYYY) · Auth Required</span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/50 bg-red-950/40 p-3.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {/* Two Portal Overview Cards + Mandatory Sign-In */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Portal A: Driver Portal */}
            <Card className="flex flex-col justify-between border-teal-500/30 bg-[#0B162B]">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2 text-xs font-mono text-teal-400">
                  <Truck className="h-4 w-4" />
                  <span>PORTAL A · MOBILE-FIRST</span>
                </div>
                <CardTitle className="text-lg mt-1">Driver Portal</CardTitle>
                <CardDescription>
                  Dedicated cab-side interface restricted strictly to your assigned cold-chain shipment.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-slate-300">
                <div className="space-y-2 rounded-xl border border-[#1E3356] bg-[#071021] p-3.5">
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-teal-400 shrink-0 mt-0.5" />
                    <span>Large live °C gauge with Green / Orange / Red / Gray safety states</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-teal-400 shrink-0 mt-0.5" />
                    <span>20-second repeating excursion alarm & one-tap ESP32 acknowledgment</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-teal-400 shrink-0 mt-0.5" />
                    <span>Offline weak-network queue, route GPS, authority hotline & issue reporting</span>
                  </p>
                </div>
                <p className="text-[11px] text-slate-400">
                  Sign in with your assigned driver email and password on the right to enter Portal A.
                </p>
              </CardContent>
            </Card>

            {/* Portal B: Organization Authority Portal */}
            <Card className="flex flex-col justify-between border-cyan-500/30 bg-[#0B162B]">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2 text-xs font-mono text-cyan-400">
                  <Building2 className="h-4 w-4" />
                  <span>PORTAL B · COMMAND CENTER</span>
                </div>
                <CardTitle className="text-lg mt-1">Organization Authority Portal</CardTitle>
                <CardDescription>
                  Multi-shipment fleet monitoring across all 12 East & Northeast Indian states.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-slate-300">
                <div className="space-y-2 rounded-xl border border-[#1E3356] bg-[#071021] p-3.5">
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    <span>Interactive regional GPS map with color-coded corridor markers & trails</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    <span>Live alert queue, driver acknowledgments, excursion timers & CSV/print audits</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    <span>ESP32 device tokens, medicine threshold profiles & user management</span>
                  </p>
                </div>
                <p className="text-[11px] text-slate-400">
                  Sign in with your authority or admin credentials on the right to enter Portal B.
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Mandatory Credential Sign-In */}
          <Card className="lg:col-span-5 flex flex-col justify-between bg-[#0B162B] border-cyan-500/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-cyan-400" />
                Driver & Authority Sign-In
              </CardTitle>
              <CardDescription>
                {authCatalog?.organization?.name ?? 'Northeast Pharma Cold-Chain Logistics'} · Sign in required
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!showAdminClaim ? (
                <form onSubmit={handlePasswordSubmit} className="space-y-3.5 text-xs">
                  <div>
                    <label className="text-slate-300 block mb-1">Registered Email</label>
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
                    <label className="text-slate-300 block mb-1">Password</label>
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
              ) : (
                <form onSubmit={handleClaimAdmin} className="space-y-3.5 text-xs">
                  <p className="text-slate-300 leading-relaxed">
                    Configure the initial Organization Administrator passcode.
                  </p>
                  <div>
                    <label className="text-slate-300 block mb-1">New Admin Passcode (min 6 chars)</label>
                    <Input
                      type="password"
                      minLength={6}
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
                      onClick={() => setShowAdminClaim(false)}
                    >
                      Back
                    </Button>
                    <Button type="submit" className="flex-1" disabled={submitting}>
                      Set & Sign In
                    </Button>
                  </div>
                </form>
              )}

              {!authCatalog?.admin_claimed && !showAdminClaim && (
                <div className="pt-3 border-t border-[#1E3356] flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">First-run deployment?</span>
                  <button
                    type="button"
                    onClick={() => setShowAdminClaim(true)}
                    className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                  >
                    Claim Admin Passcode
                  </button>
                </div>
              )}

              <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3 text-[11px] text-slate-400 leading-relaxed">
                System access, API telemetry, and real-time WebSocket feeds are disabled until you authenticate. Your account role automatically routes you to Portal A (Driver) or Portal B (Authority/Admin).
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <footer className="max-w-6xl w-full mx-auto pt-4 border-t border-[#1E3356]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>MediTemp Guardian · East & Northeast India Cold-Chain Logistics</span>
        <span>Assam · Arunachal Pradesh · Manipur · Meghalaya · Mizoram · Nagaland · Tripura · Sikkim · West Bengal · Bihar · Jharkhand · Odisha</span>
      </footer>
    </div>
  );
};
