import { GrowthFocusBar } from './components/GrowthFocusBar'
import { PlateGrid } from './components/PlateGrid'
import { WellDetailPanel } from './components/WellDetailPanel'
import { usePlate, usePlates } from './hooks/usePlates'
import { useSelection } from './hooks/useSelection'
import { BAND_LABELS, type Band } from './lib/confluency'

const LEGEND: Band[] = ['very-low', 'growing', 'optimal', 'over', 'none']

export default function App() {
  const { plateId, wellId, focusSlow, select } = useSelection()
  const plates = usePlates()

  // Nothing chosen yet: fall back to the first plate the API lists, which is
  // the most recently seeded one.
  const activePlateId = plateId ?? plates.data?.[0]?.id ?? null
  const plate = usePlate(activePlateId)

  const selectedWell = plate.data?.wells.find((well) => well.id === wellId) ?? null

  // Focus is only real when there is something to focus on. Without this, a
  // pasted `?slow=1` link aimed at a plate that has since recovered would dim
  // every well on it and emphasise nothing.
  const hasSlowWells = plate.data?.wells.some((well) => well.growth.status === 'slow') ?? false
  const focusActive = focusSlow && hasSlowWells

  return (
    <div className="app">
      <header className="app__header">
        <h1>Confluency Tracker</h1>

        {plates.isSuccess && plates.data.length > 0 && (
          <label className="picker">
            <span className="field__label">Plate</span>
            <select
              value={activePlateId ?? ''}
              onChange={(event) => select({ plateId: Number(event.target.value), wellId: null })}
            >
              {plates.data.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name} · {option.format.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {plates.isPending && <p className="muted">Loading plates…</p>}
      {plates.isError && (
        <p className="error" role="alert">
          Could not reach the API: {plates.error.message}
        </p>
      )}
      {plates.isSuccess && plates.data.length === 0 && (
        <p className="muted">No plates exist yet. Migrations seed them.</p>
      )}

      {plate.isPending && activePlateId !== null && <p className="muted">Loading plate…</p>}
      {plate.isError && (
        <p className="error" role="alert">
          Could not load the plate: {plate.error.message}
        </p>
      )}

      {plate.isSuccess && (
        <main className="app__body">
          <section>
            <p className="muted">
              Seeded {new Date(plate.data.seeded_at).toLocaleDateString()} · select a well to record
              or correct a reading
            </p>

            <GrowthFocusBar
              wells={plate.data.wells}
              focusSlow={focusActive}
              onToggleFocus={(next) => select({ focusSlow: next })}
              onSelectWell={(id) => select({ plateId: plate.data.id, wellId: id })}
            />

            <PlateGrid
              plate={plate.data}
              selectedWellId={wellId}
              focusSlow={focusActive}
              onSelectWell={(id) => select({ plateId: plate.data.id, wellId: id })}
            />

            <ul className="legend">
              {LEGEND.map((band) => (
                <li key={band} className="legend__item">
                  <span className="legend__swatch" data-band={band} aria-hidden="true" />
                  {BAND_LABELS[band]}
                </li>
              ))}
              {/* Growth is a separate axis from confluency, so it gets its own
                  marker in the legend rather than a sixth band colour. */}
              <li className="legend__item">
                <span className="legend__swatch legend__swatch--slow" aria-hidden="true">
                  ▼
                </span>
                Slow growth: under 5 percentage points since the previous reading
              </li>
            </ul>
          </section>

          {selectedWell === null ? (
            <aside className="panel panel--empty">
              <p className="muted">Select a well to see its readings.</p>
            </aside>
          ) : (
            /* Keyed by well so selecting a different one remounts the panel.
               Without this the entry form keeps whatever was typed for the
               previous well, and a reading meant for A1 can be submitted
               against A2. */
            <WellDetailPanel key={selectedWell.id} plateId={plate.data.id} well={selectedWell} />
          )}
        </main>
      )}
    </div>
  )
}
