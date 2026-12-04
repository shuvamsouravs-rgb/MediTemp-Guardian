import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  FileText,
  History,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Upload,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import {
  PassportDetailPayload,
  PassportDocumentType,
  PassportVerificationStatus,
  ShipmentRecord,
  formatDuration,
  isAuthorityRole,
} from '@/shared/safety';
import { formatISTDateTime, formatISTTime } from '@/shared/northeast';
import { TemperatureChart } from '@/src/components/TemperatureChart';
import { PassportQrPanel } from '@/src/components/PassportQrPanel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input, Textarea } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';

interface PassportDetailViewProps {
  passportId: string;
  onBack?: () => void;
  onInspectShipment?: (shipment: ShipmentRecord) => void;
  onOpenPublicVerify?: (verificationUrl: string) => void;
}

const DOCUMENT_TYPE_LABELS: Record<PassportDocumentType, string> = {
  TEMPERATURE_REPORT: 'Temperature Report',
  PACKAGING_VERIFICATION: 'Packaging Verification',
  DISPATCH_RECORD: 'Dispatch Record',
  DELIVERY_CONFIRMATION: 'Delivery Confirmation',
  INSPECTION_REPORT: 'Inspection Report',
};

export function verificationBadgeStyle(status: PassportVerificationStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'VERIFIED':
      return {
        label: 'Verified',
        classes: 'bg-[#E3F8EE] text-[#15803D] border-[#A7E8CB] dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/40',
      };
    case 'PARTIALLY_VERIFIED':
      return {
        label: 'Partially Verified',
        classes: 'bg-[#EAF4FF] text-[#274AB3] border-[#BBD9FF] dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/40',
      };
    case 'PENDING_REVIEW':
      return {
        label: 'Pending Review',
        classes: 'bg-[#FFF0E3] text-[#B45309] border-[#FCD4AF] dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40',
      };
    case 'INCOMPLETE_DATA':
      return {
        label: 'Incomplete Data',
        classes: 'bg-[#FEECEC] text-[#B91C1C] border-[#F8B8BA] dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/40',
      };
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PassportDetailView: React.FC<PassportDetailViewProps> = ({
  passportId,
  onBack,
  onInspectShipment,
  onOpenPublicVerify,
}) => {
  const {
    currentUser,
    fetchPassportDetail,
    recordPassportMilestone,
    recordManualTemperature,
    uploadPassportDocument,
    downloadPassportDocument,
    verifyPassport,
    generatePassportAiRisk,
  } = useMediTemp();

  const [detail, setDetail] = useState<PassportDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reading filter & pagination
  const [readingSourceFilter, setReadingSourceFilter] = useState<string>('ALL');
  const [readingPage, setReadingPage] = useState(1);

  // Manual reading form
  const [manualTemp, setManualTemp] = useState('4.5');
  const [manualNotes, setManualNotes] = useState('');
  const [submittingManual, setSubmittingManual] = useState(false);

  // Milestone form
  const [milestoneType, setMilestoneType] = useState<'PACKED' | 'DISPATCH_CONFIRMED' | 'ROUTE_CHANGE' | 'DELAY_EVENT'>('DISPATCH_CONFIRMED');
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDetail, setMilestoneDetail] = useState('');
  const [submittingMilestone, setSubmittingMilestone] = useState(false);

  // Human QA verification form
  const [verifyStatus, setVerifyStatus] = useState<PassportVerificationStatus>('VERIFIED');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [submittingVerify, setSubmittingVerify] = useState(false);

  // Document upload form
  const isAuthority = currentUser ? isAuthorityRole(currentUser.role) : false;
  const [docType, setDocType] = useState<PassportDocumentType>(
    isAuthority ? 'TEMPERATURE_REPORT' : 'DELIVERY_CONFIRMATION'
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docNotes, setDocNotes] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // AI risk generation
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setErrorMsg(null);
      const data = await fetchPassportDetail(passportId);
      if (data) {
        setDetail(data);
        setVerifyStatus(data.passport.verification_status);
      } else {
        setErrorMsg('Unable to load Digital Evidence Passport. You may lack permission or the ID was not found.');
      }
      setLoading(false);
    },
    [fetchPassportDetail, passportId]
  );

  useEffect(() => {
    setReadingPage(1);
    setAiError(null);
    void loadDetail(false);
  }, [loadDetail]);

  const filteredReadings = useMemo(() => {
    const all = [...(detail?.readings ?? [])].sort(
      (a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at)
    );
    if (readingSourceFilter === 'ALL') return all;
    if (readingSourceFilter === 'MISSING') {
      return all.filter((r) => !r.sensor_connected || r.temperature === null);
    }
    return all.filter((r) => {
      const src = r.source_type ?? (r.is_simulated ? 'SENSOR_SIMULATED' : 'SENSOR_LIVE');
      return src === readingSourceFilter;
    });
  }, [detail?.readings, readingSourceFilter]);

  const READING_PAGE_SIZE = 10;
  const readingTotalPages = Math.max(1, Math.ceil(filteredReadings.length / READING_PAGE_SIZE));
  const paginatedReadings = filteredReadings.slice(
    (readingPage - 1) * READING_PAGE_SIZE,
    readingPage * READING_PAGE_SIZE
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const parsed = Number(manualTemp);
    if (!Number.isFinite(parsed)) return;
    setSubmittingManual(true);
    const ok = await recordManualTemperature(detail.passport.id, {
      temperature: parsed,
      notes: manualNotes.trim() || undefined,
    });
    setSubmittingManual(false);
    if (ok) {
      setManualNotes('');
      await loadDetail(true);
    }
  };

  const handleMilestoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !milestoneTitle.trim()) return;
    setSubmittingMilestone(true);
    const ok = await recordPassportMilestone(detail.passport.id, {
      event_type: milestoneType,
      title: milestoneTitle.trim(),
      detail: milestoneDetail.trim(),
    });
    setSubmittingMilestone(false);
    if (ok) {
      setMilestoneTitle('');
      setMilestoneDetail('');
      await loadDetail(true);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || verifyNotes.trim().length < 5) return;
    setSubmittingVerify(true);
    const ok = await verifyPassport(detail.passport.id, {
      status: verifyStatus,
      notes: verifyNotes.trim(),
    });
    setSubmittingVerify(false);
    if (ok) {
      setVerifyNotes('');
      await loadDetail(true);
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !selectedFile) return;
    if (selectedFile.size > 5 * 1024 * 1024) {
      setErrorMsg('Selected file exceeds 5 MB upload limit.');
      return;
    }
    setUploadingDoc(true);
    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file'));
        reader.readAsDataURL(selectedFile);
      });
      const mimeType =
        selectedFile.type ||
        (selectedFile.name.endsWith('.csv')
          ? 'text/csv'
          : selectedFile.name.endsWith('.json')
          ? 'application/json'
          : selectedFile.name.endsWith('.txt')
          ? 'text/plain'
          : 'application/octet-stream');
      const uploaded = await uploadPassportDocument(detail.passport.id, {
        document_type: isAuthority ? docType : 'DELIVERY_CONFIRMATION',
        file_name: selectedFile.name,
        mime_type: mimeType,
        content_base64: contentBase64,
        notes: docNotes.trim() || undefined,
      });
      if (uploaded) {
        setSelectedFile(null);
        setDocNotes('');
        await loadDetail(true);
      }
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleRunAiRisk = async () => {
    if (!detail) return;
    setGeneratingAi(true);
    setAiError(null);
    const res = await generatePassportAiRisk(detail.passport.id);
    setGeneratingAi(false);
    if (res.ok) {
      await loadDetail(true);
    } else {
      setAiError(res.error);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-32 rounded-2xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
        <div className="h-72 rounded-2xl bg-[var(--mt-surface)] border border-[var(--mt-border)]" />
      </div>
    );
  }

  if (errorMsg || !detail) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-3">
          <ShieldAlert className="h-10 w-10 text-[#E5484D] dark:text-red-400 mx-auto" />
          <p className="text-sm font-semibold text-[var(--mt-text)]">{errorMsg || 'Passport not found'}</p>
          {onBack && (
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              Back to Passport Directory
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const { passport, shipment, medicine, evidence, journey, documents, audit_logs, verification_url } = detail;
  const badge = verificationBadgeStyle(passport.verification_status);

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <Button size="sm" variant="outline" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              All Passports
            </Button>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
                Digital Evidence Passport
              </h2>
              <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#EAF4FF] text-[#274AB3] border border-[#BBD9FF] dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)]">
                {passport.id}
              </span>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badge.classes}`}>
                {badge.label}
              </span>
            </div>
            <p className="text-xs text-[var(--mt-text-muted)] mt-0.5">
              Shipment {passport.shipment_code} · Batch <span className="font-mono">{passport.batch_number}</span> · {passport.product_name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onInspectShipment && (
            <Button size="sm" variant="secondary" onClick={() => onInspectShipment(shipment)}>
              Inspect Shipment Telemetry
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void loadDetail(true)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Identity & Product Storage Requirements + QR Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-7 bg-[#FFFFFF] dark:bg-[var(--mt-surface)]">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)]" />
              Linked Shipment &amp; Verified Storage Specification
            </CardTitle>
            <CardDescription>
              Unique cold-chain record bound to product-specific thermal limits (never a generic universal threshold).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF]/70 border border-[#BBD9FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Product &amp; Category</p>
              <p className="font-semibold text-[var(--mt-text)] mt-0.5">{passport.product_name}</p>
              <p className="text-[11px] text-[var(--mt-text-muted)] mt-0.5">{medicine?.category ?? 'Biologic Cargo'}</p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#E3F8EE]/80 border border-[#A7E8CB] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Verified Thermal Band</p>
              <p className="font-mono font-bold text-[#15803D] dark:text-emerald-300 mt-0.5">
                {evidence.product_range_label}
              </p>
              <p className="text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                Warning margin: ±{evidence.product_warning_margin.toFixed(1)}°C
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF]/75 border border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Batch &amp; Shipment ID</p>
              <p className="font-mono font-semibold text-[var(--mt-text)] mt-0.5">{passport.batch_number}</p>
              <p className="font-mono text-[11px] text-[var(--mt-accent-text)] mt-0.5">{passport.shipment_code}</p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] border border-[#F3E2C7] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Origin</p>
              <p className="font-medium text-[var(--mt-text)] mt-0.5">{passport.origin}</p>
              <p className="text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                {shipment.origin_state ?? 'India'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2]/80 border border-[#A8E6DF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Destination</p>
              <p className="font-medium text-[var(--mt-text)] mt-0.5">{passport.destination}</p>
              <p className="text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                {shipment.destination_state ?? 'India'} · Status: {shipment.status}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3]/80 border border-[#FCD4AF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Schedule (IST)</p>
              <p className="font-mono text-[11px] text-[var(--mt-text)] mt-0.5">
                Dispatch: {formatISTDateTime(passport.dispatch_date)}
              </p>
              <p className="font-mono text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                Expected: {formatISTDateTime(passport.expected_delivery_date)}
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="xl:col-span-5">
          <PassportQrPanel
            passportId={passport.id}
            verificationUrl={verification_url}
            onOpenPublicView={onOpenPublicVerify}
          />
        </div>
      </div>

      {/* Temperature Evidence Section */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Thermometer className="h-4 w-4 text-[#0D9488] dark:text-teal-400" />
                Temperature Evidence &amp; Sensor Provenance
              </CardTitle>
              <CardDescription>
                Evaluated against {passport.product_name} thresholds ({evidence.product_range_label}). Distinguishes live hardware sensors, simulated demo points, manual entries, and missing data.
              </CardDescription>
            </div>
            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#EAF4FF] text-[#172554] border border-[#BBD9FF] dark:bg-[var(--mt-surface-alt)] dark:text-[var(--mt-text)] dark:border-[var(--mt-border)]">
              Completeness: {evidence.data_completeness_percent}%
            </span>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Evidence KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
            <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] border border-[#BBD9FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Min Temp</p>
              <p className="font-mono text-base font-bold text-[#172554] dark:text-[var(--mt-text)] mt-0.5">
                {evidence.min_recorded_temp !== null ? `${evidence.min_recorded_temp.toFixed(1)}°C` : '—'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3] border border-[#FCD4AF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Max Temp</p>
              <p className="font-mono text-base font-bold text-[#B45309] dark:text-amber-300 mt-0.5">
                {evidence.max_recorded_temp !== null ? `${evidence.max_recorded_temp.toFixed(1)}°C` : '—'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2] border border-[#A8E6DF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Mean Temp</p>
              <p className="font-mono text-base font-bold text-[#0F766E] dark:text-teal-300 mt-0.5">
                {evidence.avg_recorded_temp !== null ? `${evidence.avg_recorded_temp.toFixed(1)}°C` : '—'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#E3F8EE] border border-[#A7E8CB] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Live Sensor</p>
              <p className="font-mono text-base font-bold text-[#15803D] dark:text-emerald-300 mt-0.5">
                {evidence.measured_live_count}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF] border border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Simulated</p>
              <p className="font-mono text-base font-bold text-[#5B21B6] dark:text-violet-300 mt-0.5">
                {evidence.simulated_count}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] border border-[#F3E2C7] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Manual Entry</p>
              <p className="font-mono text-base font-bold text-[#172554] dark:text-[var(--mt-text)] mt-0.5">
                {evidence.manual_entry_count}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FEECEC] border border-[#F8B8BA] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Missing / Error</p>
              <p className="font-mono text-base font-bold text-[#E5484D] dark:text-red-400 mt-0.5">
                {evidence.missing_or_error_count}
              </p>
            </div>
          </div>

          {/* Temperature Trend Chart */}
          <div className="rounded-2xl dark:rounded-xl border border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] p-3.5">
            <TemperatureChart readings={detail.readings} medicine={medicine} height={240} />
          </div>

          {/* Anomalies & Missing Data Gaps */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                  <AlertOctagon className="h-4 w-4 text-[#E5484D] dark:text-red-400" />
                  Detected Anomalies ({evidence.anomalies.length})
                </p>
              </div>
              {evidence.anomalies.length === 0 ? (
                <div className="rounded-lg border border-[#A7E8CB] bg-[#E3F8EE] dark:border-emerald-500/30 dark:bg-emerald-500/10 p-2.5 text-[#15803D] dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  No thermal excursions, probe faults, or threshold breaches detected.
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {evidence.anomalies.map((an) => (
                    <div
                      key={an.id}
                      className={`rounded-lg border p-2.5 ${
                        an.severity === 'CRITICAL'
                          ? 'bg-[#FEECEC] border-[#F8B8BA] dark:bg-red-500/10 dark:border-red-500/35'
                          : an.severity === 'WARNING'
                          ? 'bg-[#FFF0E3] border-[#FCD4AF] dark:bg-amber-500/10 dark:border-amber-500/35'
                          : 'bg-[#F0EBFF] border-[#D3C4FF] dark:bg-violet-500/10 dark:border-violet-500/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="text-[var(--mt-text)]">{an.title}</span>
                        <span className="font-mono text-[11px] text-[var(--mt-text-muted)]">
                          {formatISTDateTime(an.recorded_at)}
                        </span>
                      </div>
                      <p className="text-[var(--mt-text-muted)] mt-0.5">{an.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3.5 space-y-2.5">
              <p className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-[#D97706] dark:text-amber-400" />
                Missing Sensor Readings &amp; Telemetry Gaps ({evidence.data_gaps.length})
              </p>
              {evidence.data_gaps.length === 0 ? (
                <div className="rounded-lg border border-[#A7E8CB] bg-[#E3F8EE] dark:border-emerald-500/30 dark:bg-emerald-500/10 p-2.5 text-[#15803D] dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Continuous telemetry interval verified — zero unexpected sensor gaps.
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {evidence.data_gaps.map((gap, idx) => (
                    <div
                      key={`${gap.start_at}-${idx}`}
                      className="rounded-lg border border-[#FCD4AF] bg-[#FFF0E3] dark:border-amber-500/35 dark:bg-amber-500/10 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-[#9A3412] dark:text-amber-300">
                          Gap: {formatDuration(gap.gap_seconds)}
                        </span>
                        <span className="text-[var(--mt-text-muted)]">
                          {formatISTTime(gap.start_at)} → {formatISTTime(gap.end_at)}
                        </span>
                      </div>
                      <p className="text-[var(--mt-text-muted)] mt-0.5">{gap.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Reading Ledger + Manual Temperature Form */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--mt-text)]">
                Chronological Sensor Reading Ledger ({filteredReadings.length} records)
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'ALL', label: 'All Sources' },
                  { id: 'SENSOR_LIVE', label: 'Live Sensor' },
                  { id: 'SENSOR_SIMULATED', label: 'Simulated' },
                  { id: 'MANUAL_ENTRY', label: 'Manual Entry' },
                  { id: 'MISSING', label: 'Missing / Error' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setReadingSourceFilter(opt.id);
                      setReadingPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      readingSourceFilter === opt.id
                        ? 'bg-[#4169E1] text-white border-[#4169E1] dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-accent)]'
                        : 'bg-[var(--mt-surface-solid)] text-[var(--mt-text-muted)] border-[var(--mt-border)] hover:text-[var(--mt-text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--mt-border)] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)]">
                  <tr>
                    <th className="px-3 py-2">Timestamp (IST)</th>
                    <th className="px-3 py-2">Reading</th>
                    <th className="px-3 py-2">Safety Status</th>
                    <th className="px-3 py-2">Sensor ID</th>
                    <th className="px-3 py-2">Data Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mt-border)]">
                  {paginatedReadings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-[var(--mt-text-muted)]">
                        No readings match the selected source filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedReadings.map((r) => {
                      const src = r.source_type ?? (r.is_simulated ? 'SENSOR_SIMULATED' : 'SENSOR_LIVE');
                      return (
                        <tr key={r.id} className="hover:bg-[var(--mt-surface-alt)]/50">
                          <td className="px-3 py-2 font-mono text-[11px] text-[var(--mt-text-muted)] whitespace-nowrap">
                            {formatISTDateTime(r.recorded_at)}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-[var(--mt-text)]">
                            {r.sensor_connected && r.temperature !== null ? `${r.temperature.toFixed(2)} °C` : 'MISSING / ERR'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">
                            <span
                              className={
                                r.status === 'SAFE'
                                  ? 'text-[#15803D] dark:text-emerald-400'
                                  : r.status === 'WARNING'
                                  ? 'text-[#B45309] dark:text-amber-400'
                                  : r.status === 'CRITICAL'
                                  ? 'text-[#E5484D] dark:text-red-400'
                                  : 'text-[var(--mt-text-muted)]'
                              }
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[var(--mt-text-muted)]">{r.device_id}</td>
                          <td className="px-3 py-2 text-[11px]">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full border font-medium ${
                                src === 'SENSOR_LIVE'
                                  ? 'bg-[#E3F8EE] text-[#15803D] border-[#A7E8CB] dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/40'
                                  : src === 'MANUAL_ENTRY'
                                  ? 'bg-[#FFF0E3] text-[#B45309] border-[#FCD4AF] dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40'
                                  : 'bg-[#F0EBFF] text-[#5B21B6] border-[#D3C4FF] dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/40'
                              }`}
                            >
                              {src === 'SENSOR_LIVE'
                                ? 'Live Sensor'
                                : src === 'MANUAL_ENTRY'
                                ? 'Manual QA Entry'
                                : 'Simulated Demo'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {readingTotalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-[var(--mt-text-muted)]">
                <span>
                  Page {readingPage} of {readingTotalPages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={readingPage <= 1}
                    onClick={() => setReadingPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={readingPage >= readingTotalPages}
                    onClick={() => setReadingPage((p) => Math.min(readingTotalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}

            {isAuthority && (
              <form
                onSubmit={handleManualSubmit}
                className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
              >
                <div className="sm:col-span-3">
                  <label className="font-medium text-[var(--mt-text)] block mb-1">Manual Probe Temp (°C)</label>
                  <Input
                    type="number"
                    step="0.1"
                    min={-80}
                    max={60}
                    value={manualTemp}
                    onChange={(e) => setManualTemp(e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="font-medium text-[var(--mt-text)] block mb-1">QA Verification Notes</label>
                  <Input
                    value={manualNotes}
                    onChange={(e) => setManualNotes(e.target.value)}
                    placeholder="e.g. Calibrated reference thermometer handoff check"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" size="sm" className="w-full" disabled={submittingManual}>
                    <Plus className="h-3.5 w-3.5" />
                    {submittingManual ? 'Logging...' : 'Log Manual Reading'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Shipment Journey Timeline & AI Risk Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)]" />
              Shipment Journey Timeline ({journey.length})
            </CardTitle>
            <CardDescription>
              Chronological lifecycle, alerts, telemetry milestones, and human review actions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1 text-xs">
              {journey.length === 0 ? (
                <p className="text-[var(--mt-text-muted)]">No journey events recorded yet.</p>
              ) : (
                journey.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--mt-text)]">{ev.title}</span>
                      <span className="font-mono text-[10px] text-[var(--mt-text-muted)] shrink-0">
                        {formatISTDateTime(ev.timestamp)}
                      </span>
                    </div>
                    <p className="text-[var(--mt-text-muted)]">{ev.detail}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--mt-text-subtle)] pt-0.5">
                      <span className="font-mono">{ev.event_type}</span>
                      <span>·</span>
                      <span>Actor: {ev.actor}</span>
                      <span>·</span>
                      <span>Source: {ev.source}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {isAuthority && (
              <form
                onSubmit={handleMilestoneSubmit}
                className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 space-y-2.5 text-xs"
              >
                <p className="font-semibold text-[var(--mt-text)]">Record Journey Milestone</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Select
                    value={milestoneType}
                    onValueChange={(v) =>
                      setMilestoneType(v as 'PACKED' | 'DISPATCH_CONFIRMED' | 'ROUTE_CHANGE' | 'DELAY_EVENT')
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PACKED">Packaging Sealed (PACKED)</SelectItem>
                      <SelectItem value="DISPATCH_CONFIRMED">Dispatch Confirmed</SelectItem>
                      <SelectItem value="ROUTE_CHANGE">Route Change / Diversion</SelectItem>
                      <SelectItem value="DELAY_EVENT">Transit Delay Event</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={milestoneTitle}
                    onChange={(e) => setMilestoneTitle(e.target.value)}
                    placeholder="Milestone title"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Input
                    value={milestoneDetail}
                    onChange={(e) => setMilestoneDetail(e.target.value)}
                    placeholder="Details (seal ID, checkpoint, delay cause...)"
                  />
                  <Button type="submit" size="sm" disabled={submittingMilestone}>
                    {submittingMilestone ? 'Saving...' : 'Add'}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        {/* AI Risk Summary Panel */}
        <Card className="lg:col-span-6">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Bot className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  AI Risk Summary (Advisory Only)
                </CardTitle>
                <CardDescription>
                  Model-generated cold-chain risk assessment separated from observed telemetry &amp; human QA decisions.
                </CardDescription>
              </div>
              {isAuthority && (
                <Button size="sm" variant="secondary" onClick={handleRunAiRisk} disabled={generatingAi}>
                  <Sparkles className="h-3.5 w-3.5" />
                  {generatingAi ? 'Analyzing...' : passport.ai_summary ? 'Re-run AI Analysis' : 'Run Gemini Risk Summary'}
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-3 text-xs">
            <div className="rounded-xl border border-[#D3C4FF] bg-[#F0EBFF]/75 dark:border-violet-500/35 dark:bg-violet-500/10 p-3 text-[#4C1D95] dark:text-violet-200">
              <strong>Advisory Disclaimer:</strong> AI risk predictions and recommendations are statistical decision support only. They are never treated as confirmed facts and never automatically approve product safety.
            </div>

            {aiError && (
              <div className="rounded-xl border border-[#F8B8BA] bg-[#FEECEC] dark:border-red-500/40 dark:bg-red-500/10 p-3 text-[#B91C1C] dark:text-red-300">
                <p className="font-semibold">AI Risk Service Unavailable</p>
                <p className="mt-0.5">{aiError}</p>
              </div>
            )}

            {!passport.ai_summary ? (
              <div className="rounded-xl border border-dashed border-[var(--mt-border-strong)] p-6 text-center text-[var(--mt-text-muted)] space-y-2">
                <Bot className="h-8 w-8 mx-auto text-[var(--mt-text-subtle)]" />
                <p className="font-medium text-[var(--mt-text)]">No AI Risk Summary generated yet</p>
                <p>
                  Observed temperature evidence ({evidence.total_readings} readings, {evidence.data_completeness_percent}% complete) remains available independently.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">Predicted Risk</p>
                    <p
                      className={`font-mono text-base font-bold mt-0.5 ${
                        passport.ai_summary.predicted_risk_level === 'HIGH'
                          ? 'text-[#E5484D] dark:text-red-400'
                          : passport.ai_summary.predicted_risk_level === 'ELEVATED'
                          ? 'text-[#D97706] dark:text-amber-400'
                          : passport.ai_summary.predicted_risk_level === 'MODERATE'
                          ? 'text-[#274AB3] dark:text-sky-300'
                          : 'text-[#15803D] dark:text-emerald-400'
                      }`}
                    >
                      {passport.ai_summary.predicted_risk_level} ({passport.ai_summary.predicted_risk_score}/100)
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">Model Confidence</p>
                    <p className="font-mono text-base font-bold text-[var(--mt-text)] mt-0.5">
                      {passport.ai_summary.prediction_confidence}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-3">
                    <p className="text-[var(--mt-text-subtle)]">Data Completeness</p>
                    <p className="font-mono text-base font-bold text-[var(--mt-text)] mt-0.5">
                      {passport.ai_summary.data_completeness_percent}%
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 space-y-1.5">
                    <p className="font-semibold text-[var(--mt-text)]">Anomaly Detection &amp; Factors</p>
                    <ul className="list-disc pl-4 space-y-1 text-[var(--mt-text-muted)]">
                      {passport.ai_summary.anomaly_detection_results.map((item, i) => (
                        <li key={`an-${i}`}>{item}</li>
                      ))}
                      {passport.ai_summary.influencing_factors.map((item, i) => (
                        <li key={`fac-${i}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 space-y-1.5">
                    <p className="font-semibold text-[var(--mt-text)]">Model Recommendations</p>
                    <ul className="list-disc pl-4 space-y-1 text-[var(--mt-text-muted)]">
                      {passport.ai_summary.recommendations.map((rec, i) => (
                        <li key={`rec-${i}`}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--mt-text-subtle)]">
                  <span>Model: {passport.ai_summary.model_version}</span>
                  <span>Predicted: {formatISTDateTime(passport.ai_summary.generated_at)}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Verification Workflow & Document Evidence Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#15803D] dark:text-emerald-400" />
              Human QA Verification Status
            </CardTitle>
            <CardDescription>
              Only authorized cold-chain QA / Authority personnel may issue verification decisions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--mt-text-muted)]">Current Status</span>
                <span className={`font-semibold px-2.5 py-0.5 rounded-full border ${badge.classes}`}>{badge.label}</span>
              </div>
              {passport.verified_by_name && (
                <p className="text-[var(--mt-text)]">
                  Reviewed by <strong>{passport.verified_by_name}</strong> on {formatISTDateTime(passport.verified_at)}
                </p>
              )}
              {passport.verification_notes && (
                <p className="text-[var(--mt-text-muted)] italic">"{passport.verification_notes}"</p>
              )}
            </div>

            {isAuthority ? (
              <form onSubmit={handleVerifySubmit} className="space-y-3">
                <div>
                  <label className="font-medium text-[var(--mt-text)] block mb-1">Verification Decision</label>
                  <Select
                    value={verifyStatus}
                    onValueChange={(v) => setVerifyStatus(v as PassportVerificationStatus)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="VERIFIED">Verified (Complete Evidence Reviewed)</SelectItem>
                      <SelectItem value="PARTIALLY_VERIFIED">Partially Verified (Minor Gaps)</SelectItem>
                      <SelectItem value="PENDING_REVIEW">Pending Review</SelectItem>
                      <SelectItem value="INCOMPLETE_DATA">Incomplete Data</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="font-medium text-[var(--mt-text)] block mb-1">
                    QA Review Notes (Mandatory for Audit Log)
                  </label>
                  <Textarea
                    rows={3}
                    value={verifyNotes}
                    onChange={(e) => setVerifyNotes(e.target.value)}
                    placeholder="Document sensor review findings, excursion disposition, and seal verification..."
                    required
                    minLength={5}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={submittingVerify || verifyNotes.trim().length < 5}>
                  <ShieldCheck className="h-4 w-4" />
                  {submittingVerify ? 'Recording Decision...' : 'Submit Verification Decision'}
                </Button>
              </form>
            ) : (
              <p className="text-[var(--mt-text-muted)]">
                Verification sign-off is restricted to authorized Organization QA &amp; Authority roles.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)]" />
              Supporting Evidence Documents ({documents.length})
            </CardTitle>
            <CardDescription>
              SHA-256 checksummed records (PDF, PNG, JPEG, CSV, TXT, JSON up to 5 MB). Stored in isolated server storage.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <form
              onSubmit={handleFileUpload}
              className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-medium text-[var(--mt-text)] block mb-1">Document Category</label>
                  {isAuthority ? (
                    <Select value={docType} onValueChange={(v) => setDocType(v as PassportDocumentType)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="TEMPERATURE_REPORT">Temperature Report</SelectItem>
                        <SelectItem value="PACKAGING_VERIFICATION">Packaging Verification</SelectItem>
                        <SelectItem value="DISPATCH_RECORD">Dispatch Record</SelectItem>
                        <SelectItem value="DELIVERY_CONFIRMATION">Delivery Confirmation</SelectItem>
                        <SelectItem value="INSPECTION_REPORT">Inspection Report</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input value="Delivery Confirmation" readOnly />
                  )}
                </div>
                <div>
                  <label className="font-medium text-[var(--mt-text)] block mb-1">Select File (max 5 MB)</label>
                  <Input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.json"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="cursor-pointer"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  placeholder="Optional document notes (seal number, calibration ref...)"
                />
                <Button type="submit" size="sm" disabled={!selectedFile || uploadingDoc}>
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingDoc ? 'Uploading...' : 'Upload Evidence'}
                </Button>
              </div>
            </form>

            <div className="rounded-xl border border-[var(--mt-border)] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)]">
                  <tr>
                    <th className="px-3 py-2">Document</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Uploader &amp; Time</th>
                    <th className="px-3 py-2">SHA-256 / Size</th>
                    <th className="px-3 py-2 text-right">Download</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mt-border)]">
                  {documents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-5 text-center text-[var(--mt-text-muted)]">
                        No supporting documents uploaded yet.
                      </td>
                    </tr>
                  ) : (
                    documents.map((doc) => (
                      <tr key={doc.id}>
                        <td className="px-3 py-2">
                          <p className="font-medium text-[var(--mt-text)]">{doc.file_name}</p>
                          {doc.notes && <p className="text-[11px] text-[var(--mt-text-muted)]">{doc.notes}</p>}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-[var(--mt-text-muted)]">
                          {DOCUMENT_TYPE_LABELS[doc.document_type]}
                        </td>
                        <td className="px-3 py-2">
                          <p className="text-[var(--mt-text)]">{doc.uploaded_by_name}</p>
                          <p className="font-mono text-[10px] text-[var(--mt-text-muted)]">
                            {formatISTDateTime(doc.uploaded_at)}
                          </p>
                        </td>
                        <td className="px-3 py-2 font-mono text-[10px] text-[var(--mt-text-muted)]">
                          <p title={doc.sha256_checksum}>{doc.sha256_checksum.slice(0, 14)}…</p>
                          <p>{formatFileSize(doc.file_size_bytes)}</p>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void downloadPassportDocument(passport.id, doc.id, doc.file_name)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Append-Only Audit Log */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <History className="h-4 w-4 text-[#0D9488] dark:text-teal-400" />
                Append-Only Passport Audit Log ({audit_logs.length})
              </CardTitle>
              <CardDescription>
                Chronological accountability log recording creation, evidence uploads, verification actions, and reviews.
              </CardDescription>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#EAF4FF] text-[#274AB3] border border-[#BBD9FF] dark:bg-[var(--mt-surface-alt)] dark:text-[var(--mt-text-muted)] dark:border-[var(--mt-border)]">
              <Lock className="h-3 w-3" />
              Append-Only Database Trail (Non-Blockchain)
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border border-[var(--mt-border)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)]">
                <tr>
                  <th className="px-3 py-2">Timestamp (IST)</th>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Summary</th>
                  <th className="px-3 py-2">State Transition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mt-border)]">
                {audit_logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--mt-surface-alt)]/50">
                    <td className="px-3 py-2 font-mono text-[11px] text-[var(--mt-text-muted)] whitespace-nowrap">
                      {formatISTDateTime(log.created_at)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-[var(--mt-accent-text)]">
                      {log.event_type}
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium text-[var(--mt-text)]">{log.actor_name}</span>{' '}
                      <span className="text-[10px] font-mono text-[var(--mt-text-muted)]">({log.actor_role})</span>
                    </td>
                    <td className="px-3 py-2 text-[var(--mt-text)]">{log.summary}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-[var(--mt-text-muted)]">
                      {log.previous_value ? `${log.previous_value} → ` : ''}
                      {log.new_value ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
