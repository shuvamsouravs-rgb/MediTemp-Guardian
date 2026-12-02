import React, { useState } from 'react';
import { AlertCircle, Check, Edit3, Plus, Thermometer, Trash2 } from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { MedicineProfile } from '@/shared/safety';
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

export const MedicineProfilesPage: React.FC = () => {
  const { state, currentUser, activeShipment, activeMedicine, createMedicine, updateMedicine, deleteMedicine, updateShipment } =
    useMediTemp();
  const isAdmin = currentUser?.role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MedicineProfile | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [minTemp, setMinTemp] = useState('2.0');
  const [maxTemp, setMaxTemp] = useState('8.0');
  const [warningMargin, setWarningMargin] = useState('0.5');
  const [storageNotes, setStorageNotes] = useState('');
  const [referenceInfo, setReferenceInfo] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategory('Custom Pharmaceutical');
    setMinTemp('2.0');
    setMaxTemp('8.0');
    setWarningMargin('0.5');
    setStorageNotes('');
    setReferenceInfo('Verify exact storage thresholds against manufacturer product label and QA release documentation.');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (med: MedicineProfile) => {
    setEditing(med);
    setName(med.medicine_name);
    setCategory(med.category);
    setMinTemp(String(med.min_temperature));
    setMaxTemp(String(med.max_temperature));
    setWarningMargin(String(med.warning_margin));
    setStorageNotes(med.storage_notes);
    setReferenceInfo(med.reference_info);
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
      medicine_name: name,
      category,
      min_temperature: minT,
      max_temperature: maxT,
      warning_margin: margin,
      storage_notes: storageNotes,
      reference_info: referenceInfo,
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
          <h2 className="text-xl font-bold font-display text-white">Medicine Storage Profiles</h2>
          <p className="text-sm text-slate-400">
            Configure permitted temperature bands and warning margins. Selecting a profile updates thresholds everywhere.
          </p>
        </div>

        {isAdmin ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Custom Medicine
          </Button>
        ) : (
          <span className="text-xs text-slate-400">
            Organization Admin manages profiles · Authority can assign to active shipments
          </span>
        )}
      </div>

      {/* Mandatory Product-Label Disclaimer */}
      <div className="rounded-xl border border-cyan-500/30 bg-[#0A172E] p-4 flex items-start gap-3 text-xs text-slate-300">
        <AlertCircle className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-white">Configurable Demonstration Profiles</p>
          <p className="mt-0.5 text-slate-300">
            Not all insulin, vaccines, or biologics share identical storage requirements. Profiles below are fully editable demonstration presets — always verify actual permitted limits against the manufacturer label before transport.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {state?.medicines.map((med) => {
          const isSelected = activeMedicine?.id === med.id;
          const lowWarn = (med.min_temperature + med.warning_margin).toFixed(1);
          const highWarn = (med.max_temperature - med.warning_margin).toFixed(1);

          return (
            <Card key={med.id} className={isSelected ? 'border-cyan-400/60 bg-[#0D1C38]' : ''}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-slate-400 truncate">
                      {med.category}
                      {med.is_demo_profile ? ' · Demo Preset' : ' · Custom Profile'}
                    </p>
                    <CardTitle className="mt-1 flex items-center gap-2">
                      <Thermometer className="h-4 w-4 text-teal-400 shrink-0" />
                      <span className="truncate">{med.medicine_name}</span>
                    </CardTitle>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="icon" variant="ghost" onClick={() => openEdit(med)} title="Edit profile">
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => deleteMedicine(med.id)} title="Delete profile">
                        <Trash2 className="h-4 w-4 text-red-400" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Min Limit</p>
                    <p className="font-mono text-base font-bold text-cyan-300 tabular-nums mt-0.5">
                      {med.min_temperature.toFixed(1)} °C
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Max Limit</p>
                    <p className="font-mono text-base font-bold text-cyan-300 tabular-nums mt-0.5">
                      {med.max_temperature.toFixed(1)} °C
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Warn Margin</p>
                    <p className="font-mono text-base font-bold text-amber-300 tabular-nums mt-0.5">
                      ±{med.warning_margin.toFixed(1)} °C
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 text-slate-300">
                  <p>
                    <span className="text-slate-400">Alert Band:</span>{' '}
                    <span className="font-mono text-amber-300 tabular-nums">
                      ≤ {lowWarn}°C or ≥ {highWarn}°C
                    </span>
                  </p>
                  {med.storage_notes && <p className="text-slate-300 leading-relaxed">{med.storage_notes}</p>}
                  <CardDescription className="pt-1 border-t border-[#1E3356] text-[11px]">
                    {med.reference_info}
                  </CardDescription>
                </div>

                <div className="flex justify-end pt-1">
                  {isSelected ? (
                    <Button size="sm" variant="secondary" disabled>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Medicine Profile' : 'Add Custom Medicine Profile'}</DialogTitle>
            <DialogDescription>
              Define permitted temperature thresholds and warning margin. All active monitors update immediately.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            {formError && (
              <div className="rounded-lg border border-red-500/50 bg-red-950/40 p-3 text-xs text-red-200">
                {formError}
              </div>
            )}

            <div>
              <label className="text-xs text-slate-300 block mb-1">Medicine Name</label>
              <Input
                placeholder="e.g. Pediatric Insulin Vial"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="text-xs text-slate-300 block mb-1">Category</label>
              <Input
                placeholder="e.g. Endocrinology / Biologic"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Min Temp (°C)</label>
                <Input type="number" step="0.1" value={minTemp} onChange={(e) => setMinTemp(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Max Temp (°C)</label>
                <Input type="number" step="0.1" value={maxTemp} onChange={(e) => setMaxTemp(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Warn Margin (°C)</label>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={warningMargin}
                  onChange={(e) => setWarningMargin(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-300 block mb-1">Storage Notes</label>
              <Textarea
                placeholder="Handling precautions for the driver..."
                value={storageNotes}
                onChange={(e) => setStorageNotes(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs text-slate-300 block mb-1">Product Reference Information</label>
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
