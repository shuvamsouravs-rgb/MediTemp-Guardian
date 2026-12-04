import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileWarning,
  QrCode,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { PassportSummaryItem, PassportVerificationStatus, ShipmentRecord } from '@/shared/safety';
import { formatISTDateTime } from '@/shared/northeast';
import { PassportDetailView, verificationBadgeStyle } from '@/src/components/PassportDetailView';
import { ShipmentDetailModal } from '@/src/components/ShipmentDetailModal';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';

interface PassportDashboardPageProps {
  initialPassportId?: string | null;
  onClearInitial?: () => void;
  onOpenPublicVerify?: (verificationUrl: string) => void;
}

type SortKey = 'newest' | 'oldest' | 'completeness_desc' | 'anomalies_desc' | 'status';

export const PassportDashboardPage: React.FC<PassportDashboardPageProps> = ({
  initialPassportId,
  onClearInitial,
  onOpenPublicVerify,
}) => {
  const { state, ensurePassport } = useMediTemp();

  const [selectedPassportId, setSelectedPassportId] = useState<string | null>(initialPassportId ?? null);
  const [quickOpenInput, setQuickOpenInput] = useState('');
  const [inspectShipment, setInspectShipment] = useState<ShipmentRecord | null>(null);

  // Filters, search, sorting, pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PassportVerificationStatus>('ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [batchFilter, setBatchFilter] = useState('');
  const [shipmentFilter, setShipmentFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (initialPassportId) {
      setSelectedPassportId(initialPassportId);
    }
  }, [initialPassportId]);

  const summaries: PassportSummaryItem[] = useMemo(
    () => state?.passport_summaries ?? [],
    [state?.passport_summaries]
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const total = summaries.length;
    const verified = summaries.filter((s) => s.passport.verification_status === 'VERIFIED').length;
    const pendingReview = summaries.filter(
      (s) => s.passport.verification_status === 'PENDING_REVIEW' || s.passport.verification_status === 'PARTIALLY_VERIFIED'
    ).length;
    const incomplete = summaries.filter((s) => s.passport.verification_status === 'INCOMPLETE_DATA').length;
    const withAnomalies = summaries.filter((s) => s.evidence.anomalies.length > 0).length;
    return { total, verified, pendingReview, incomplete, withAnomalies };
  }, [summaries]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const bq = batchFilter.trim().toLowerCase();
    const sq = shipmentFilter.trim().toLowerCase();

    const list = summaries.filter((item) => {
      const p = item.passport;
      if (statusFilter !== 'ALL' && p.verification_status !== statusFilter) return false;
      if (productFilter !== 'ALL' && p.product_id !== productFilter) return false;
      if (bq && !p.batch_number.toLowerCase().includes(bq)) return false;
      if (sq && !p.shipment_code.toLowerCase().includes(sq) && !p.shipment_id.toLowerCase().includes(sq)) return false;

      const refDate = (p.dispatch_date || p.created_at).slice(0, 10);
      if (dateFrom && refDate < dateFrom) return false;
      if (dateTo && refDate > dateTo) return false;

      if (q) {
        const hay = `${p.id} ${p.shipment_code} ${p.product_name} ${p.batch_number} ${p.origin} ${p.destination}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortKey) {
        case 'oldest':
          return Date.parse(a.passport.created_at) - Date.parse(b.passport.created_at);
        case 'completeness_desc':
          return b.evidence.data_completeness_percent - a.evidence.data_completeness_percent;
        case 'anomalies_desc':
          return b.evidence.anomalies.length - a.evidence.anomalies.length;
        case 'status':
          return a.passport.verification_status.localeCompare(b.passport.verification_status);
        case 'newest':
        default:
          return Date.parse(b.passport.updated_at) - Date.parse(a.passport.updated_at);
      }
    });

    return list;
  }, [batchFilter, dateFrom, dateTo, productFilter, searchQuery, shipmentFilter, sortKey, statusFilter, summaries]);

  const PAGE_SIZE = 8;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Shipments missing a passport (fallback sync button if needed)
  const shipmentsWithoutPassport = useMemo(() => {
    if (!state) return [];
    const existingIds = new Set(summaries.map((s) => s.passport.shipment_id));
    return state.shipments.filter((shp) => !existingIds.has(shp.id));
  }, [state, summaries]);

  const handleQuickOpen = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickOpenInput.trim();
    if (!trimmed) return;
    setSelectedPassportId(trimmed);
  };

  if (selectedPassportId) {
    return (
      <>
        <PassportDetailView
          passportId={selectedPassportId}
          onBack={() => {
            setSelectedPassportId(null);
            onClearInitial?.();
          }}
          onInspectShipment={(shp) => setInspectShipment(shp)}
          onOpenPublicVerify={onOpenPublicVerify}
        />
        <ShipmentDetailModal shipment={inspectShipment} onClose={() => setInspectShipment(null)} />
      </>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Quick Lookup by Passport ID */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
            Digital Evidence Passports
          </h2>
          <p className="text-sm text-[var(--mt-text-muted)]">
            Verifiable pharmaceutical cold-chain journey records, sensor provenance, QR codes, supporting documents, and QA audit logs.
          </p>
        </div>

        <form onSubmit={handleQuickOpen} className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-64">
            <QrCode className="h-4 w-4 text-[var(--mt-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={quickOpenInput}
              onChange={(e) => setQuickOpenInput(e.target.value)}
              placeholder="Open Passport ID or Shipment ID..."
              className="pl-9"
            />
          </div>
          <Button type="submit" size="sm">
            Open
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </form>
      </div>

      {/* Missing Passports Sync Banner (if any) */}
      {shipmentsWithoutPassport.length > 0 && (
        <div className="rounded-xl border border-[#FCD4AF] bg-[#FFF0E3] dark:border-amber-500/40 dark:bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-[#9A3412] dark:text-amber-200">
            {shipmentsWithoutPassport.length} shipment(s) do not yet have a Digital Evidence Passport initialized.
          </p>
          <Button
            size="sm"
            variant="warning"
            onClick={async () => {
              for (const shp of shipmentsWithoutPassport) {
                await ensurePassport(shp.id);
              }
            }}
          >
            Generate Missing Passports
          </Button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <Card className="bg-[#EAF4FF] border-[#BBD9FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#172554]/80 dark:text-[var(--mt-text-muted)]">Total Passports</span>
              <FileCheck2 className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)]" />
            </div>
            <p className="font-mono text-2xl font-bold text-[#172554] dark:text-[var(--mt-text)] mt-1.5">{kpis.total}</p>
          </CardContent>
        </Card>

        <Card className="bg-[#E3F8EE] border-[#A7E8CB] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#14532D] dark:text-[var(--mt-text-muted)]">Verified</span>
              <CheckCircle2 className="h-4 w-4 text-[#16A34A] dark:text-emerald-400" />
            </div>
            <p className="font-mono text-2xl font-bold text-[#15803D] dark:text-emerald-300 mt-1.5">{kpis.verified}</p>
          </CardContent>
        </Card>

        <Card className="bg-[#FFF0E3] border-[#FCD4AF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#9A3412] dark:text-[var(--mt-text-muted)]">Pending Review</span>
              <Clock className="h-4 w-4 text-[#D97706] dark:text-amber-400" />
            </div>
            <p className="font-mono text-2xl font-bold text-[#B45309] dark:text-amber-300 mt-1.5">{kpis.pendingReview}</p>
          </CardContent>
        </Card>

        <Card className="bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#4C1D95] dark:text-[var(--mt-text-muted)]">Incomplete Data</span>
              <FileWarning className="h-4 w-4 text-[#7C3AED] dark:text-violet-400" />
            </div>
            <p className="font-mono text-2xl font-bold text-[#5B21B6] dark:text-violet-300 mt-1.5">{kpis.incomplete}</p>
          </CardContent>
        </Card>

        <Card className="col-span-2 md:col-span-1 bg-[#FEECEC] border-[#F8B8BA] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#991B1B] dark:text-[var(--mt-text-muted)]">With Anomalies</span>
              <AlertTriangle className="h-4 w-4 text-[#E5484D] dark:text-red-400" />
            </div>
            <p className="font-mono text-2xl font-bold text-[#B91C1C] dark:text-red-400 mt-1.5">{kpis.withAnomalies}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters, Search, and Sort */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Filter &amp; Search Passports</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--mt-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, product, route..."
              className="pl-8"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v as 'ALL' | PassportVerificationStatus);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Verification Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Verification Statuses</SelectItem>
              <SelectItem value="VERIFIED">Verified</SelectItem>
              <SelectItem value="PARTIALLY_VERIFIED">Partially Verified</SelectItem>
              <SelectItem value="PENDING_REVIEW">Pending Review</SelectItem>
              <SelectItem value="INCOMPLETE_DATA">Incomplete Data</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={productFilter}
            onValueChange={(v) => {
              setProductFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Product" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Medicine Products</SelectItem>
              {(state?.medicines ?? []).map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.medicine_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)}>
            <SelectTrigger>
              <SelectValue placeholder="Sort By" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest Updated</SelectItem>
              <SelectItem value="oldest">Oldest First</SelectItem>
              <SelectItem value="completeness_desc">Highest Data Completeness</SelectItem>
              <SelectItem value="anomalies_desc">Most Anomalies First</SelectItem>
              <SelectItem value="status">Verification Status</SelectItem>
            </SelectContent>
          </Select>

          <Input
            value={shipmentFilter}
            onChange={(e) => {
              setShipmentFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by Shipment ID (e.g. SHP-2026...)"
          />
          <Input
            value={batchFilter}
            onChange={(e) => {
              setBatchFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by Batch Number..."
          />
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Dispatch Date From"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Dispatch Date To"
          />
        </CardContent>
      </Card>

      {/* Passport Directory Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Passport Directory ({filtered.length})</CardTitle>
              <CardDescription>Click any passport to review full cold-chain evidence, QR code, and QA verification.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-[var(--mt-border)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)]">
                <tr>
                  <th className="px-3.5 py-2.5">Passport ID</th>
                  <th className="px-3.5 py-2.5">Shipment &amp; Product</th>
                  <th className="px-3.5 py-2.5">Batch</th>
                  <th className="px-3.5 py-2.5">Route &amp; Dispatch</th>
                  <th className="px-3.5 py-2.5">Thermal Evidence</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mt-border)]">
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[var(--mt-text-muted)]">
                      No Digital Evidence Passports match your filters.
                    </td>
                  </tr>
                ) : (
                  paginated.map((item) => {
                    const p = item.passport;
                    const badge = verificationBadgeStyle(p.verification_status);
                    const matchedShipment = state?.shipments.find((s) => s.id === p.shipment_id) ?? null;

                    return (
                      <tr key={p.id} className="hover:bg-[var(--mt-surface-alt)]/50">
                        <td className="px-3.5 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedPassportId(p.id)}
                            className="font-mono font-bold text-[var(--mt-accent-text)] hover:underline cursor-pointer text-left"
                          >
                            {p.id}
                          </button>
                          <p className="text-[11px] text-[var(--mt-text-subtle)] mt-0.5">{item.shipment_status}</p>
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <p className="font-semibold text-[var(--mt-text)]">{p.product_name}</p>
                          <p className="font-mono text-[11px] text-[var(--mt-text-muted)]">{p.shipment_code}</p>
                        </td>
                        <td className="px-3.5 py-3 align-top font-mono text-[11px] text-[var(--mt-text)]">
                          {p.batch_number}
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <p className="text-[var(--mt-text)] max-w-[240px] truncate" title={`${p.origin} → ${p.destination}`}>
                            {p.origin} → {p.destination}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                            {formatISTDateTime(p.dispatch_date || p.created_at)}
                          </p>
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <p className="font-mono text-[var(--mt-text)]">
                            {item.evidence.min_recorded_temp !== null && item.evidence.max_recorded_temp !== null
                              ? `${item.evidence.min_recorded_temp.toFixed(1)}°C – ${item.evidence.max_recorded_temp.toFixed(1)}°C`
                              : 'No Readings'}
                          </p>
                          <p className="text-[11px] text-[var(--mt-text-muted)] mt-0.5">
                            {item.evidence.data_completeness_percent}% complete ·{' '}
                            <span
                              className={
                                item.evidence.anomalies.length > 0
                                  ? 'text-[#E5484D] dark:text-red-400 font-semibold'
                                  : ''
                              }
                            >
                              {item.evidence.anomalies.length} anomalies
                            </span>{' '}
                            · {item.documents_count} docs
                          </p>
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <span className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${badge.classes}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {matchedShipment && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setInspectShipment(matchedShipment)}
                                title="Inspect Live Shipment Telemetry"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button type="button" size="sm" variant="outline" onClick={() => setSelectedPassportId(p.id)}>
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Open
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[var(--mt-text-muted)]">
              <span>
                Showing page {page} of {totalPages} ({filtered.length} passports)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <ShipmentDetailModal shipment={inspectShipment} onClose={() => setInspectShipment(null)} />
    </div>
  );
};
