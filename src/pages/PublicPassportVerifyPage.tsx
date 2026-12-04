import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Sun,
} from 'lucide-react';
import { PublicSafePassportView } from '@/shared/safety';
import { formatISTDateTime } from '@/shared/northeast';
import { useTheme } from '@/src/context/ThemeContext';
import { verificationBadgeStyle } from '@/src/components/PassportDetailView';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';

interface PublicPassportVerifyPageProps {
  passportId: string;
  token: string;
  isAuthenticated: boolean;
  onRequestSignIn: (passportId: string) => void;
  onOpenFullPassport: (passportId: string) => void;
}

export const PublicPassportVerifyPage: React.FC<PublicPassportVerifyPageProps> = ({
  passportId,
  token,
  isAuthenticated,
  onRequestSignIn,
  onOpenFullPassport,
}) => {
  const { resolvedTheme, setThemePreference } = useTheme();
  const [view, setView] = useState<PublicSafePassportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const fetchPublic = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/public/passports/${encodeURIComponent(passportId)}?t=${encodeURIComponent(token)}`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Invalid or unauthorized QR verification link');
        }
        if (active) setView(data as PublicSafePassportView);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to verify passport QR code');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchPublic();
    return () => {
      active = false;
    };
  }, [passportId, token]);

  const badge = view ? verificationBadgeStyle(view.verification_status) : null;

  return (
    <div className="min-h-screen cold-chain-lattice text-[var(--mt-text)] flex flex-col">
      <header className="h-14 border-b border-[var(--mt-border)] bg-[#FFFFFF]/95 dark:bg-[var(--mt-surface-solid)]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl dark:rounded-lg bg-gradient-to-br from-[#172554] via-[#4169E1] to-[#6366F1] dark:from-violet-500 dark:to-purple-600 flex items-center justify-center text-white">
            <Snowflake className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold font-display text-[var(--mt-text)]">MediTemp Guardian</p>
            <p className="text-[11px] text-[var(--mt-text-muted)]">Public QR Verification View</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle Theme"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-[#4169E1]" />
            )}
          </Button>
          {isAuthenticated ? (
            <Button size="sm" onClick={() => onOpenFullPassport(passportId)}>
              Open Full Passport
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button size="sm" onClick={() => onRequestSignIn(passportId)}>
              Authorized Sign In
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <Card className="w-full max-w-2xl shadow-xl">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardDescription className="font-mono text-xs text-[var(--mt-accent-text)]">
                  PUBLIC COLD-CHAIN VERIFICATION SUMMARY
                </CardDescription>
                <CardTitle className="text-xl mt-0.5 font-mono">{passportId}</CardTitle>
              </div>
              {badge && (
                <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${badge.classes}`}>
                  {badge.label}
                </span>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4 text-xs">
            {loading ? (
              <div className="h-44 rounded-xl bg-[var(--mt-surface-alt)] animate-pulse" />
            ) : error || !view ? (
              <div className="rounded-xl border border-[#F8B8BA] bg-[#FEECEC] dark:border-red-500/40 dark:bg-red-500/10 p-5 text-center space-y-2">
                <ShieldAlert className="h-9 w-9 text-[#E5484D] dark:text-red-400 mx-auto" />
                <p className="text-sm font-semibold text-[#991B1B] dark:text-red-200">
                  {error || 'Passport verification failed'}
                </p>
                <p className="text-[#991B1B]/85 dark:text-red-300">
                  Ensure you scanned a complete, valid QR code generated by MediTemp Guardian.
                </p>
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3.5 flex items-start gap-3">
                  {view.verification_status === 'VERIFIED' ? (
                    <CheckCircle2 className="h-5 w-5 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : view.verification_status === 'INCOMPLETE_DATA' ? (
                    <AlertTriangle className="h-5 w-5 text-[#E5484D] dark:text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldCheck className="h-5 w-5 text-[#4169E1] dark:text-[var(--mt-accent)] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold text-[var(--mt-text)]">{view.status_label}</p>
                    <p className="text-[var(--mt-text-muted)] mt-0.5">{view.status_description}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--mt-border)] bg-[#EAF4FF]/65 dark:bg-[var(--mt-surface-alt)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">Regional Corridor</p>
                    <p className="font-semibold text-[var(--mt-text)] mt-0.5">
                      {view.origin_region} → {view.destination_region}
                    </p>
                    <p className="text-[var(--mt-text-muted)] mt-0.5">Transit Status: {view.transit_status}</p>
                  </div>

                  <div className="rounded-xl border border-[var(--mt-border)] bg-[#E3F8EE]/75 dark:bg-[var(--mt-surface-alt)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">Temperature Evidence Summary</p>
                    <p className="font-semibold text-[var(--mt-text)] mt-0.5">
                      {view.temperature_evidence_status.replaceAll('_', ' ')}
                    </p>
                    <p className="text-[var(--mt-text-muted)] mt-0.5">
                      Completeness: {view.data_completeness_percent}% · Readings: {view.total_readings_logged} · Anomalies: {view.anomalies_detected_count}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--mt-border)] bg-[#FFF9F0] dark:bg-[var(--mt-surface-alt)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">Dispatch &amp; Expected Delivery (IST)</p>
                    <p className="font-mono text-[11px] text-[var(--mt-text)] mt-0.5">
                      Dispatch: {formatISTDateTime(view.dispatch_date)}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                      Expected: {formatISTDateTime(view.expected_delivery_date)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--mt-border)] bg-[#F0EBFF]/70 dark:bg-[var(--mt-surface-alt)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">QA Review &amp; Attachments</p>
                    <p className="text-[var(--mt-text)] mt-0.5">
                      Attached Evidence Files: <strong className="font-mono">{view.documents_attached_count}</strong>
                    </p>
                    <p className="font-mono text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                      {view.verified_at ? `Verified: ${formatISTDateTime(view.verified_at)}` : 'Awaiting QA Sign-off'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#BBD9FF] bg-[#EAF4FF] dark:border-[var(--mt-border)] dark:bg-[var(--mt-surface-alt)] p-3 flex items-start gap-2.5 text-[#172554] dark:text-[var(--mt-text-muted)]">
                  <Lock className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)] shrink-0 mt-0.5" />
                  <p>{view.public_notice}</p>
                </div>

                <div className="flex justify-end pt-1">
                  {isAuthenticated ? (
                    <Button onClick={() => onOpenFullPassport(passportId)}>
                      Open Full Evidence Passport
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button onClick={() => onRequestSignIn(passportId)}>
                      Sign in for Full Evidence Passport
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};
