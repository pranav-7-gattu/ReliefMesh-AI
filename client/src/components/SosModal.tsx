import { useState } from 'react';
import type { IncidentCategory, IncidentSeverity, SectorRecord } from '@reliefmesh/shared';

interface SosModalProps {
  open: boolean;
  sectors: SectorRecord[];
  busy?: boolean;
  onSubmit: (payload: {
    sectorId: string;
    title: string;
    description: string;
    category: IncidentCategory;
    severity: IncidentSeverity;
    peopleAffected: number;
    vulnerableAffected: number;
    casualtiesEst: number;
  }) => Promise<void>;
  onClose: () => void;
}

export function SosModal({ open, sectors, busy = false, onSubmit, onClose }: SosModalProps) {
  const [sectorId, setSectorId] = useState(sectors[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('medical');
  const [severity, setSeverity] = useState<IncidentSeverity>('P1');
  const [peopleAffected, setPeopleAffected] = useState(25);
  const [vulnerableAffected, setVulnerableAffected] = useState(8);
  const [casualtiesEst, setCasualtiesEst] = useState(0);

  if (!open) return null;

  const effectiveSector = sectorId || sectors[0]?.id || '';
  const valid =
    effectiveSector !== '' &&
    title.trim().length >= 3 &&
    description.trim().length >= 3 &&
    peopleAffected >= 1 &&
    vulnerableAffected <= peopleAffected;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    await onSubmit({
      sectorId: effectiveSector,
      title: title.trim(),
      description: description.trim(),
      category,
      severity,
      peopleAffected,
      vulnerableAffected,
      casualtiesEst,
    });
    setTitle('');
    setDescription('');
    onClose();
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sos-modal-title">
      <form className="modal-card" onSubmit={(e) => void handleSubmit(e)}>
        <div className="card-header">
          <h2 id="sos-modal-title" style={{ margin: 0, fontSize: '1.1rem' }}>
            Report Simulated SOS Incident
          </h2>
          <span className="badge badge-sim">SIMULATED</span>
        </div>

        <div className="grid-2">
          <label className="field">
            <span className="field-label">Sector</span>
            <select
              className="select"
              value={effectiveSector}
              onChange={(e) => setSectorId(e.target.value)}
            >
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Severity</span>
            <select
              className="select"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
            >
              <option value="P1">P1 — Critical Life Safety</option>
              <option value="P2">P2 — High Urgency</option>
              <option value="P3">P3 — Moderate</option>
              <option value="P4">P4 — Low</option>
            </select>
          </label>
        </div>

        <div className="grid-2">
          <label className="field">
            <span className="field-label">Category</span>
            <select
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value as IncidentCategory)}
            >
              <option value="medical">Medical</option>
              <option value="rescue">Rescue</option>
              <option value="fire">Fire</option>
              <option value="flood">Flood</option>
              <option value="utility">Utility</option>
              <option value="supply">Supply</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">People Affected</span>
            <input
              type="number"
              min={1}
              max={50000}
              className="input"
              value={peopleAffected}
              onChange={(e) => setPeopleAffected(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="grid-2">
          <label className="field">
            <span className="field-label">Vulnerable Population</span>
            <input
              type="number"
              min={0}
              max={peopleAffected}
              className="input"
              value={vulnerableAffected}
              onChange={(e) => setVulnerableAffected(Number(e.target.value))}
            />
          </label>
          <label className="field">
            <span className="field-label">Estimated Casualties</span>
            <input
              type="number"
              min={0}
              max={10000}
              className="input"
              value={casualtiesEst}
              onChange={(e) => setCasualtiesEst(Number(e.target.value))}
            />
          </label>
        </div>

        <label className="field">
          <span className="field-label">Incident Title</span>
          <input
            type="text"
            className="input"
            placeholder="e.g., Flooded Clinic Generator Failure"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </label>

        <label className="field">
          <span className="field-label">Situation Description</span>
          <textarea
            className="textarea"
            rows={2}
            placeholder="Describe urgent constraints, access hazards, or patient needs..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </label>

        {vulnerableAffected > peopleAffected && (
          <div style={{ color: 'var(--red)', fontSize: '0.78rem' }}>
            Vulnerable population cannot exceed total people affected.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-danger" disabled={busy || !valid}>
            {busy ? 'Submitting...' : 'Submit SOS & Trigger 6 Agents'}
          </button>
        </div>
      </form>
    </div>
  );
}
