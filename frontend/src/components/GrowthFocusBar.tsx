import type { GrowthStatus, Well } from '../api/types'
import { formatDelta } from '../lib/growth'

/** Statuses that mean "we cannot tell", as opposed to "it is growing fine". */
const UNASSESSABLE: GrowthStatus[] = ['no_data', 'stale', 'insufficient']

interface Props {
  wells: Well[]
  focusSlow: boolean
  onToggleFocus: (focusSlow: boolean) => void
  onSelectWell: (wellId: number) => void
}

/**
 * The slow-growth review strip above the grid.
 *
 * Flagged wells are always marked in the grid itself -- a scientist should
 * never miss a stalled well for want of turning something on -- so this adds
 * the two things marking alone cannot: a count, and a way to isolate.
 */
export function GrowthFocusBar({ wells, focusSlow, onToggleFocus, onSelectWell }: Props) {
  const slow = wells.filter((well) => well.growth.status === 'slow')
  const unassessable = wells.filter((well) => UNASSESSABLE.includes(well.growth.status))

  return (
    <div className="growth-bar">
      <button
        type="button"
        className="button button--quiet"
        // The label stays the same in both states: a screen reader announces
        // the state from aria-pressed, and a label that changes under it is
        // announced twice and understood once.
        aria-pressed={focusSlow}
        disabled={slow.length === 0}
        onClick={() => onToggleFocus(!focusSlow)}
      >
        Focus slow growth
      </button>

      {/* Polite, not assertive: toggling changes what is emphasised without
          moving focus, so this is the only thing that tells a screen reader
          user anything happened. */}
      <p className="growth-bar__status" role="status">
        {slow.length === 0 && 'No wells grew under 5% between their last two readings.'}
        {slow.length === 1 && '1 well grew under 5% between its last two readings.'}
        {slow.length > 1 && `${slow.length} wells grew under 5% between their last two readings.`}
        {unassessable.length > 0 && (
          // "0 slow" means something quite different when half the plate has
          // not been measured, so the count that qualifies it is not optional.
          <span className="muted">
            {' '}
            {unassessable.length} not assessable (no reading in the last 2 days, or only one
            reading).
          </span>
        )}
      </p>

      {slow.length > 0 && (
        // On a 96-well plate "4 wells are slow" is useless if finding them
        // means scanning 96 cells, so the count names them and each name is
        // the way to get there.
        <ul className="chips" aria-label="Wells growing slowly">
          {slow.map((well) => (
            <li key={well.id}>
              <button type="button" className="chip" onClick={() => onSelectWell(well.id)}>
                {well.label}{' '}
                <span className="chip__delta">{formatDelta(well.growth.delta ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
