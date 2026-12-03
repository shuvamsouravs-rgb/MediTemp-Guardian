import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  Flame,
  Plus,
  ShieldAlert,
  Snowflake,
  Sun,
  Thermometer,
  Trash2,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { MedicineProfile, isAuthorityRole } from '@/shared/safety';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input, Textarea } from '@/src/components/ui/input';
import { Switch } from '@/src/components/ui/switch';

export const MedicineProfilesPage: React.FC = () => {
  const {
    state,
    currentUser,
    activeShipment,
    activeMedicine,
    createMedicine,
    updateMedicine,
    deleteMedicine,
    updateShipment,
  } = useMediTemp();

  const canManageMedicines = isAuthorityRole(currentUser?.role);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MedicineProfile | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [recommendedRange, setRecommendedRange] = useState('+2.0°C to +8.0°C');
  const [minTemp, setMinTemp] = useState('2.0');
  const [maxTemp, setMaxTemp] = useState('8.0');
  const [warningMargin, setWarningMargin] = useState('0.5');
  const [freezeSensitivity, setFreezeSensitivity] = useState(true);
  const [heatSensitivity, setHeatSensitivity] = useState(true);
  const [lightSensitivity, setLightSensitivity] = useState(false);
  const [storageNotes, setStorageNotes] = useState('');
  const [transportNotes, setTransportNotes] = useState('');
  const [precautions, setPrecautions] = useState('');
  const [excursionNotes, setExcursionNotes] = useState('');
  const [bulkNotes, setBulkNotes] = useState('');
  const [referenceInfo, setReferenceInfo] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategory('Cold-Chain Vaccine / Biologic');
    setRecommendedRange('+2.0°C to +8.0°C');
    setMinTemp('2.0');
    setMaxTemp('8.0');
    setWarningMargin('0.5');
    setFreezeSensitivity(true);
    setHeatSensitivity(true);
    setLightSensitivity(false);
    setStorageNotes('');
    setTransportNotes('Maintain +2.0°C to +8.0°C using pre-conditioned coolant packs with insulating buffer.');
    setPrecautions('Inspect probe calibration and avoid direct ice-pack contact.');
    setExcursionNotes('Log duration outside range and quarantine batch pending QA stability check.');
    setBulkNotes('');
    setReferenceInfo('Verify exact storage thresholds against manufacturer product insert and MoHFW/WHO guidelines.');
    setNeedsVerification(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (med: MedicineProfile) => {
    setEditing(med);
    setName(med.medicine_name);
    setCategory(med.category);
    setRecommendedRange(
      med.recommended_range ?? `${med.min_temperature.toFixed(1)}°C to ${med.max_temperature.toFixed(1)}°C`
    );
    setMinTemp(String(med.min_temperature));
    setMaxTemp(String(med.max_temperature));
    setWarningMargin(String(med.warning_margin));
    setFreezeSensitivity(Boolean(med.freeze_sensitivity));
    setHeatSensitivity(Boolean(med.heat_sensitivity));
    setLightSensitivity(Boolean(med.light_sensitivity));
    setStorageNotes(med.storage_notes || '');
    setTransportNotes(med.transportation_instructions || '');
    setPrecautions(med.precautions || '');
    setExcursionNotes(med.excursion_allowance_notes || '');
    setBulkNotes(med.bulk_storage_notes || '');
    setReferenceInfo(med.reference_info || '');
    setNeedsVerification(Boolean(med.needs_verification_warning));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const minT = Number(minTemp);
    const maxT = Number(maxTemp);
    const margin = Number(warningMargin);

    if (!Number.isFinite(minT) || !Number.isFinite(maxT) || minT >= maxT) {
      setFormError('Minimum temperature must be strictly less than maximum temperature.');
      return;
    }
    if (!Number.isFinite(margin) || margin < 0 || margin >= (maxT - minT) / 2) {
      setFormError('Warning margin must be >= 0 and less than half the permitted temperature span.');
      return;
    }

    const payload = {
      medicine_name: name.trim(),
      category: category.trim(),
      recommended_range: recommendedRange.trim() || `${minT.toFixed(1)}°C to ${maxT.toFixed(1)}°C`,
      min_temperature: minT,
      max_temperature: maxT,
      warning_margin: margin,
      freeze_sensitivity: freezeSensitivity,
      heat_sensitivity: heatSensitivity,
      light_sensitivity: lightSensitivity,
      storage_notes: storageNotes.trim(),
      transportation_instructions: transportNotes.trim(),
      precautions: precautions.trim(),
      excursion_allowance_notes: excursionNotes.trim(),
      bulk_storage_notes: bulkNotes.trim(),
      reference_info: referenceInfo.trim(),
      needs_verification_warning: needsVerification,
    };

    const ok = editing ? await updateMedicine(editing.id, payload) : await createMedicine(payload);
    if (ok) {
      setModalOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
            Vaccine &amp; Biologic Storage Profiles
          </h2>
          <p className="text-sm text-[var(--mt-text-muted)]">
            Configure permitted temperature bands, freeze/heat/light sensitivity, diluent rules, and excursion guidance. Selecting a profile updates active ESP32 &amp; UI thresholds immediately.
          </p>
        </div>

        {canManageMedicines ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Medicine Profile
          </Button>
        ) : (
          <span className="text-xs text-[var(--mt-text-muted)]">
            Authority or Admin role required to add/edit profiles
          </span>
        )}
      </div>

      {/* Reference Verification & Product-Label Notice */}
      <div className="rounded-2xl dark:rounded-xl border border-[#BBD9FF] dark:border-violet-500/35 bg-[#EAF4FF] dark:bg-[var(--mt-surface)] p-4 flex items-start gap-3 text-xs text-[var(--mt-text-muted)] shadow-sm">
        <AlertCircle className="h-5 w-5 text-[#4169E1] dark:text-violet-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-[var(--mt-text)]">
            Cold-Chain Reference Profiles — Verify Against Manufacturer Insert &amp; National Cold-Chain Guidelines
          </p>
          <p className="mt-0.5 leading-relaxed">
            Profiles below include WHO/MoHFW reference defaults (Hepatitis B, OPV, Insulin, DPT/Pentavalent, Japanese Encephalitis, Influenza, Rotavirus, Measles/MR, BCG, Novavax/Nuvaxovid COVID-19, HPV). Always verify lot-specific manufacturer label limits before transport, and update any profile flagged for verification.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {state?.medicines.map((med) => {
          const isSelected = activeMedicine?.id === med.id;
          const lowWarn = (med.min_temperature + med.warning_margin).toFixed(1);
          const highWarn = (med.max_temperature - med.warning_margin).toFixed(1);

          return (
            <Card
              key={med.id}
              className={
                isSelected
                  ? 'border-[#4169E1]/70 dark:border-violet-400/75 ring-1 ring-[#4169E1]/20 dark:ring-violet-500/25'
                  : ''
              }
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-[var(--mt-text-subtle)] truncate">
                      {med.category}
                      {med.recommended_range ? ` · ${med.recommended_range}` : ''}
                    </p>
                    <CardTitle className="mt-1 flex items-center gap-2">
                      <Thermometer className="h-4 w-4 text-[#4169E1] dark:text-violet-400 shrink-0" />
                      <span className="truncate">{med.medicine_name}</span>
                    </CardTitle>
                  </div>

                  {canManageMedicines && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="icon" variant="ghost" onClick={() => openEdit(med)} title="Edit profile">
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => deleteMedicine(med.id)} title="Delete profile">
                        <Trash2 className="h-4 w-4 text-red-500 dark:text-red-400" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Sensitivity & Verification Flags */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2">
                  {med.freeze_sensitivity && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#BBD9FF] dark:border-sky-500/35 bg-[#EAF4FF] dark:bg-sky-950/40 px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8] dark:text-sky-300">
                      <Snowflake className="h-3 w-3" />
                      Freeze Sensitive
                    </span>
                  )}
                  {med.heat_sensitivity && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#FCD4AF] dark:border-amber-500/35 bg-[#FFF0E3] dark:bg-amber-950/40 px-2 py-0.5 text-[11px] font-medium text-[#B45309] dark:text-amber-300">
                      <Flame className="h-3 w-3" />
                      Heat Sensitive
                    </span>
                  )}
                  {med.light_sensitivity && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#D3C4FF] dark:border-violet-500/35 bg-[#F0EBFF] dark:bg-violet-950/40 px-2 py-0.5 text-[11px] font-medium text-[#5B21B6] dark:text-violet-300">
                      <Sun className="h-3 w-3" />
                      Light Sensitive
                    </span>
                  )}
                  {med.needs_verification_warning && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#F8B8BA] dark:border-orange-500/40 bg-[#FEECEC] dark:bg-orange-950/40 px-2 py-0.5 text-[11px] font-medium text-[#B91C1C] dark:text-orange-300">
                      <ShieldAlert className="h-3 w-3" />
                      Verify Product Insert
                    </span>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-3.5 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2] dark:bg-[var(--mt-surface-alt)] border border-[#A8E6DF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Min Limit</p>
                    <p className="font-mono text-base font-bold text-[#0F766E] dark:text-violet-300 tabular-nums mt-0.5">
                      {med.min_temperature.toFixed(1)} °C
                    </p>
                  </div>
                  <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Max Limit</p>
                    <p className="font-mono text-base font-bold text-[#4169E1] dark:text-violet-300 tabular-nums mt-0.5">
                      {med.max_temperature.toFixed(1)} °C
                    </p>
                  </div>
                  <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3] dark:bg-[var(--mt-surface-alt)] border border-[#FCD4AF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Warn Margin</p>
                    <p className="font-mono text-base font-bold text-[#D97706] dark:text-amber-300 tabular-nums mt-0.5">
                      ±{med.warning_margin.toFixed(1)} °C
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 text-[var(--mt-text-muted)]">
                  <p>
                    <span className="font-medium text-[var(--mt-text)]">Alert Band:</span>{' '}
                    <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                      ≤ {lowWarn}°C or ≥ {highWarn}°C
                    </span>
                  </p>
                  {med.storage_notes && (
                    <p className="leading-relaxed">
                      <span className="font-medium text-[var(--mt-text)]">Storage:</span> {med.storage_notes}
                    </p>
                  )}
                  {med.transportation_instructions && (
                    <p className="leading-relaxed">
                      <span className="font-medium text-[var(--mt-text)]">Transport:</span> {med.transportation_instructions}
                    </p>
                  )}
                  {med.precautions && (
                    <p className="leading-relaxed">
                      <span className="font-medium text-[var(--mt-text)]">Precautions:</span> {med.precautions}
                    </p>
                  )}
                  {med.bulk_storage_notes && (
                    <p className="leading-relaxed text-[#4169E1] dark:text-violet-300">
                      <span className="font-medium">Bulk Storage Note:</span> {med.bulk_storage_notes}
                    </p>
                  )}
                  {med.excursion_allowance_notes && (
                    <p className="leading-relaxed">
                      <span className="font-medium text-[var(--mt-text)]">Excursion Handling:</span>{' '}
                      {med.excursion_allowance_notes}
                    </p>
                  )}
                  <CardDescription className="pt-1.5 border-t border-[var(--mt-border)] text-[11px]">
                    {med.reference_info}
                  </CardDescription>
                </div>

                <div className="flex justify-end pt-1">
                  {isSelected ? (
                    <Button size="sm" variant="secondary" disabled>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Active on {activeShipment?.shipment_code ?? 'Shipment'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={!activeShipment}
                      onClick={() => activeShipment && updateShipment(activeShipment.id, { medicine_id: med.id })}
                    >
                      Select for Active Shipment
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add / Edit Medicine Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Medicine Profile' : 'Add Medicine Profile'}</DialogTitle>
            <DialogDescription>
              Configure permitted temperature bounds, warning margins, sensitivity flags, and cold-chain handling instructions.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            {formError && (
              <div className="rounded-lg border border-red-500/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-200">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Medicine / Vaccine Name</label>
                <Input
                  placeholder="e.g. Hepatitis B vaccine"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Category</label>
                <Input
                  placeholder="e.g. Subunit Vaccine (Freeze-Sensitive)"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Min Temp (°C)</label>
                <Input type="number" step="0.1" value={minTemp} onChange={(e) => setMinTemp(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Max Temp (°C)</label>
                <Input type="number" step="0.1" value={maxTemp} onChange={(e) => setMaxTemp(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Warn Margin (°C)</label>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={warningMargin}
                  onChange={(e) => setWarningMargin(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Recommended Label</label>
                <Input
                  placeholder="+2.0°C to +8.0°C"
                  value={recommendedRange}
                  onChange={(e) => setRecommendedRange(e.target.value)}
                />
              </div>
            </div>

            {/* Sensitivity Switches */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Freeze Sensitive</span>
                <Switch checked={freezeSensitivity} onCheckedChange={setFreezeSensitivity} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Heat Sensitive</span>
                <Switch checked={heatSensitivity} onCheckedChange={setHeatSensitivity} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Light Sensitive</span>
                <Switch checked={lightSensitivity} onCheckedChange={setLightSensitivity} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Verify Label Flag</span>
                <Switch checked={needsVerification} onCheckedChange={setNeedsVerification} />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Storage Notes</label>
                <Textarea
                  rows={2}
                  placeholder="Standard refrigerated storage guidance..."
                  value={storageNotes}
                  onChange={(e) => setStorageNotes(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Transportation Instructions</label>
                <Textarea
                  rows={2}
                  placeholder="Coolant pack conditioning & vaccine carrier guidance..."
                  value={transportNotes}
                  onChange={(e) => setTransportNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Diluent / Shake / Light Precautions</label>
                <Textarea
                  rows={2}
                  placeholder="Specific handling precautions..."
                  value={precautions}
                  onChange={(e) => setPrecautions(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Excursion Handling Notes</label>
                <Textarea
                  rows={2}
                  placeholder="VVM check, quarantine, or time-limit notes..."
                  value={excursionNotes}
                  onChange={(e) => setExcursionNotes(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">
                Bulk / Freezer Storage Notes (Optional — e.g. OPV -25°C to -15°C bulk vs +2°C to +8°C transit)
              </label>
              <Input value={bulkNotes} onChange={(e) => setBulkNotes(e.target.value)} />
            </div>

            <div>
              <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Product Reference Source</label>
              <Input value={referenceInfo} onChange={(e) => setReferenceInfo(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editing ? 'Save Changes' : 'Create Profile'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
