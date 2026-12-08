import { useState } from 'react';
import type { DashboardSnapshotResponse, ShelterStatus } from '@reliefmesh/shared';
import { ShelterStatusBadge, SimulatedBadge } from '../components/StatusBadges';

interface InventorySheltersPageProps {
  dashboard: DashboardSnapshotResponse;
  busyAction: string | null;
  onAllocateSupplies: (payload: {
    depotId: string;
    targetShelterId: string;
    foodUnits: number;
    waterUnits: number;
    medicalKits: number;
    generatorUnits: number;
  }) => Promise<void>;
  onUpdateShelter: (
    shelterId: string,
    payload: { occupancyCurrent?: number; waterPct?: number; powerPct?: number; status?: ShelterStatus }
  ) => Promise<void>;
}

export function InventorySheltersPage({
  dashboard,
  busyAction,
  onAllocateSupplies,
  onUpdateShelter,
}: InventorySheltersPageProps) {
  const [depotId, setDepotId] = useState(dashboard.depots[0]?.id ?? '');
  const [targetShelterId, setTargetShelterId] = useState(dashboard.shelters[0]?.id ?? '');
  const [foodUnits, setFoodUnits] = useState(80);
  const [waterUnits, setWaterUnits] = useState(150);
  const [medicalKits, setMedicalKits] = useState(10);
  const [generatorUnits, setGeneratorUnits] = useState(1);

  const sectorMap = new Map(dashboard.sectors.map((s) => [s.id, s]));

  // Compute supplies currently allocated via approved/pending proposals from actual records
  const allocatedTotals = dashboard.proposals
    .filter((p) => p.supplyAllocation && (p.status === 'approved' || p.status === 'pending_approval'))
    .reduce(
      (acc, p) => {
        const s = p.supplyAllocation!;
        acc.food += s.foodUnits;
        acc.water += s.waterUnits;
        acc.medical += s.medicalKits;
        acc.generators += s.generatorUnits;
        return acc;
      },
      { food: 0, water: 0, medical: 0, generators: 0 }
    );

  // Recommend best low-occupancy open alternative shelter
  const bestAlternative = [...dashboard.shelters]
    .filter((s) => s.status === 'open')
    .sort((a, b) => a.occupancyCurrent / a.capacityTotal - b.occupancyCurrent / b.capacityTotal)[0] ?? null;

  const effectiveDepotId = depotId || dashboard.depots[0]?.id || '';
  const effectiveShelterId = targetShelterId || dashboard.shelters[0]?.id || '';
  const canAllocate =
    effectiveDepotId !== '' &&
    effectiveShelterId !== '' &&
    foodUnits + waterUnits + medicalKits + generatorUnits > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Inventory &amp; Shelters
            <SimulatedBadge />
          </h1>
          <p className="page-subtitle">
            Monitor depot reserves, allocated relief packages, shelter capacity, medical beds, and utility reserves.
          </p>
        </div>
      </div>

      {/* Supply Depot Inventory */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Supply Depot Inventory ({dashboard.depots.length})</h2>
          <span className="badge badge-cyan">
            Staged/Allocated: Food {allocatedTotals.food} · Water {allocatedTotals.water} · Med {allocatedTotals.medical} · Gen {allocatedTotals.generators}
          </span>
        </div>

        <div className="grid-2">
          {dashboard.depots.map((d) => {
            const lowStock = d.waterUnits < 300 || d.medicalKits < 25 || d.generatorUnits < 3;
            return (
              <div
                key={d.id}
                style={{
                  background: 'var(--bg-panel)',
                  border: `1px solid ${lowStock ? 'rgba(251,191,36,0.45)' : 'var(--border-subtle)'}`,
                  borderRadius: '8px',
                  padding: '0.85rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{d.name}</strong>
                  <span className="badge badge-muted">Sector {sectorMap.get(d.sectorId)?.code ?? d.sectorId}</span>
                </div>
                <div className="kpi-grid" style={{ marginTop: '0.6rem', gridTemplateColumns: 'repeat(4, 1fr)' }}>
                  <div><div className="kpi-label">Food</div><strong>{d.foodUnits}</strong></div>
                  <div><div className="kpi-label">Water</div><strong>{d.waterUnits}</strong></div>
                  <div><div className="kpi-label">Med Kits</div><strong>{d.medicalKits}</strong></div>
                  <div><div className="kpi-label">Generators</div><strong>{d.generatorUnits}</strong></div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Supply Allocation Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!canAllocate) return;
            void onAllocateSupplies({
              depotId: effectiveDepotId,
              targetShelterId: effectiveShelterId,
              foodUnits,
              waterUnits,
              medicalKits,
              generatorUnits,
            });
          }}
          style={{
            marginTop: '0.5rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <strong style={{ fontSize: '0.85rem' }}>Allocate Supplies from Depot to Shelter</strong>
          <div className="grid-3">
            <label className="field">
              <span className="field-label">Source Depot</span>
              <select className="select" value={effectiveDepotId} onChange={(e) => setDepotId(e.target.value)}>
                {dashboard.depots.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Target Shelter</span>
              <select className="select" value={effectiveShelterId} onChange={(e) => setTargetShelterId(e.target.value)}>
                {dashboard.shelters.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Food</span>
                <input type="number" min={0} className="input" value={foodUnits} onChange={(e) => setFoodUnits(Number(e.target.value))} />
              </label>
              <label className="field">
                <span className="field-label">Water</span>
                <input type="number" min={0} className="input" value={waterUnits} onChange={(e) => setWaterUnits(Number(e.target.value))} />
              </label>
            </div>
          </div>
          <div className="grid-3">
            <label className="field">
              <span className="field-label">Medical Kits</span>
              <input type="number" min={0} className="input" value={medicalKits} onChange={(e) => setMedicalKits(Number(e.target.value))} />
            </label>
            <label className="field">
              <span className="field-label">Generators</span>
              <input type="number" min={0} className="input" value={generatorUnits} onChange={(e) => setGeneratorUnits(Number(e.target.value))} />
            </label>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={busyAction !== null || !canAllocate}>
                Allocate Supplies
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Shelters */}
      <section className="grid-3">
        {dashboard.shelters.map((sh) => {
          const occPct = Math.round((sh.occupancyCurrent / sh.capacityTotal) * 100);
          const freeBeds = Math.max(0, sh.medicalBedsTotal - sh.medicalBedsUsed);
          const overcrowded = occPct >= 85 || sh.status === 'full';
          const lowUtilities = sh.waterPct < 55 || sh.powerPct < 55;

          return (
            <div
              key={sh.id}
              className="card"
              style={{
                borderColor: overcrowded || lowUtilities ? 'rgba(251,191,36,0.5)' : undefined,
              }}
            >
              <div className="card-header">
                <strong>{sh.name}</strong>
                <ShelterStatusBadge status={sh.status} />
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Sector {sectorMap.get(sh.sectorId)?.code ?? sh.sectorId} · Free Medical Beds:{' '}
                <strong>{freeBeds} / {sh.medicalBedsTotal}</strong>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                  <span>Occupancy</span>
                  <strong>{sh.occupancyCurrent} / {sh.capacityTotal} ({occPct}%)</strong>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, occPct)}%`,
                      background: occPct >= 85 ? 'var(--red)' : occPct >= 65 ? 'var(--amber)' : 'var(--green)',
                    }}
                  />
                </div>
              </div>

              <div className="grid-2">
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                    <span>Water</span>
                    <strong>{sh.waterPct}%</strong>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${sh.waterPct}%`,
                        background: sh.waterPct < 55 ? 'var(--amber)' : 'var(--cyan)',
                      }}
                    />
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                    <span>Power</span>
                    <strong>{sh.powerPct}%</strong>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${sh.powerPct}%`,
                        background: sh.powerPct < 55 ? 'var(--amber)' : 'var(--green)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {(overcrowded || lowUtilities) && (
                <div
                  style={{
                    fontSize: '0.76rem',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '6px',
                    background: 'var(--amber-dim)',
                    color: 'var(--amber)',
                  }}
                >
                  {overcrowded && (
                    <div>
                      Warning: Near/at capacity.
                      {bestAlternative && bestAlternative.id !== sh.id
                        ? ` Recommend diverting evacuees to ${bestAlternative.name}.`
                        : ''}
                    </div>
                  )}
                  {lowUtilities && <div>Warning: Low water/power reserves — allocate depot supplies.</div>}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyAction !== null || sh.occupancyCurrent + 25 > sh.capacityTotal}
                  onClick={() =>
                    void onUpdateShelter(sh.id, {
                      occupancyCurrent: Math.min(sh.capacityTotal, sh.occupancyCurrent + 25),
                    })
                  }
                >
                  +25 Evacuees
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyAction !== null || sh.occupancyCurrent === 0}
                  onClick={() =>
                    void onUpdateShelter(sh.id, {
                      occupancyCurrent: Math.max(0, sh.occupancyCurrent - 25),
                    })
                  }
                >
                  -25 Evacuees
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyAction !== null}
                  onClick={() =>
                    void onUpdateShelter(sh.id, {
                      status: sh.status === 'offline' ? 'open' : 'offline',
                    })
                  }
                >
                  {sh.status === 'offline' ? 'Bring Online' : 'Set Offline'}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
